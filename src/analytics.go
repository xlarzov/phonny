package main

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"
)

// RamInfo возвращает total/used/free ОЗУ в МБ по /proc/meminfo.
// Ключи: ram_total_mb, ram_used_mb, ram_free_mb (строки-числа).
func (a *App) RamInfo(serial string) map[string]string {
	defer guard("RamInfo")()
	res := map[string]string{
		"ram_total_mb": "0",
		"ram_used_mb":  "0",
		"ram_free_mb":  "0",
	}
	if serial == "" {
		return res
	}
	out, err := adbShell(serial, 15*time.Second, "cat /proc/meminfo | head -3")
	if err != nil {
		return res
	}
	var totalKb, availKb, freeKb int64
	for _, raw := range strings.Split(out, "\n") {
		line := strings.TrimSpace(strings.ReplaceAll(raw, "\r", ""))
		kb := parseKbField(line)
		if kb < 0 {
			continue
		}
		switch {
		case strings.HasPrefix(line, "MemTotal:"):
			totalKb = kb
		case strings.HasPrefix(line, "MemAvailable:"):
			availKb = kb
		case strings.HasPrefix(line, "MemFree:"):
			freeKb = kb
		}
	}
	if totalKb <= 0 {
		return res
	}
	free := freeKb
	if availKb > 0 {
		free = availKb
	}
	used := totalKb - free
	if used < 0 {
		used = 0
	}
	res["ram_total_mb"] = strconv.FormatInt(totalKb/1024, 10)
	res["ram_used_mb"] = strconv.FormatInt(used/1024, 10)
	res["ram_free_mb"] = strconv.FormatInt(free/1024, 10)
	return res
}

// parseKbField достаёт число КБ из строки вида "MemTotal:  3841024 kB".
// Возвращает -1, если числа нет.
func parseKbField(line string) int64 {
	i := strings.LastIndex(line, " kB")
	if i < 0 {
		i = strings.LastIndex(line, "kB")
	}
	if i <= 0 {
		return -1
	}
	num := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, line[:i])
	if num == "" {
		return -1
	}
	v, err := strconv.ParseInt(num, 10, 64)
	if err != nil {
		return -1
	}
	return v
}

// RamProcesses возвращает топ-50 процессов по PSS из dumpsys meminfo:
// [{"name","pss_kb","pid"}] по убыванию PSS.
// Формат строк как в RamWindow.cs: "  123456 kB: com.example.app (pid 1234)".
func (a *App) RamProcesses(serial string) []map[string]string {
	defer guard("RamProcesses")()
	result := []map[string]string{}
	if serial == "" {
		return result
	}
	out, err := adbShell(serial, 90*time.Second, "dumpsys meminfo")
	if err != nil {
		return result
	}
	type proc struct {
		name string
		pss  int64
		pid  string
	}
	var items []proc
	inPss := false
	for _, raw := range strings.Split(out, "\n") {
		t := strings.TrimSpace(strings.ReplaceAll(raw, "\r", ""))
		if t == "" {
			inPss = false
			continue
		}
		if t == "Total PSS by process:" {
			inPss = true
			continue
		}
		if !inPss {
			continue
		}
		name, pss, pid, ok := parsePssLine(t)
		if !ok {
			inPss = false
			continue
		}
		items = append(items, proc{name: name, pss: pss, pid: pid})
	}
	sort.Slice(items, func(i, j int) bool { return items[i].pss > items[j].pss })
	for i, p := range items {
		if i >= 50 {
			break
		}
		result = append(result, map[string]string{
			"name":   p.name,
			"pss_kb": strconv.FormatInt(p.pss, 10),
			"pid":    p.pid,
		})
	}
	return result
}

// parsePssLine разбирает строку секции "Total PSS by process:"
// (повторяет RamWindow.cs ParsePss). Возвращает имя, PSS в КБ и pid.
func parsePssLine(t string) (string, int64, string, bool) {
	k := strings.Index(t, "K:")
	if k <= 0 {
		return "", 0, "", false
	}
	num := strings.ReplaceAll(t[:k], ",", "")
	num = strings.ReplaceAll(num, " ", "")
	pss, err := strconv.ParseInt(num, 10, 64)
	if err != nil || pss <= 0 {
		return "", 0, "", false
	}
	rest := strings.TrimSpace(t[k+2:])
	if rest == "" {
		return "", 0, "", false
	}
	pid := ""
	name := rest
	if p := strings.Index(rest, " (pid "); p >= 0 {
		name = strings.TrimSpace(rest[:p])
		digits := rest[p+6:]
		var sb strings.Builder
		for _, c := range digits {
			if c >= '0' && c <= '9' {
				sb.WriteRune(c)
			} else {
				break
			}
		}
		pid = sb.String()
	}
	if name == "" {
		return "", 0, "", false
	}
	return name, pss, pid, true
}

// RamKill принудительно останавливает приложение (am force-stop).
func (a *App) RamKill(serial, pkg string) string {
	defer guard("RamKill")()
	if serial == "" || pkg == "" {
		return "Не выбран процесс"
	}
	if _, err := adbRun(20*time.Second, "-s", serial, "shell", "am", "force-stop", pkg); err != nil {
		return err.Error()
	}
	return ""
}

// BatteryStats собирает статистику батареи из dumpsys batterystats --charged
// и dumpsys battery. Отсутствующие значения — "—".
func (a *App) BatteryStats(serial string) map[string]string {
	defer guard("BatteryStats")()
	res := map[string]string{
		"level":        "—",
		"temp":         "—",
		"capacity_mah": "—",
		"screen":       "—",
		"wifi":         "—",
		"idle":         "—",
	}
	if serial == "" {
		return res
	}

	if out, err := adbShell(serial, 30*time.Second, "dumpsys batterystats --charged | head -80"); err == nil {
		for _, raw := range strings.Split(out, "\n") {
			line := strings.TrimSpace(strings.ReplaceAll(raw, "\r", ""))
			lower := strings.ToLower(line)
			switch {
			case strings.HasPrefix(lower, "estimated battery capacity:"):
				if res["capacity_mah"] == "—" {
					res["capacity_mah"] = extractAfterColon(line)
				}
			case strings.HasPrefix(lower, "battery time remaining:"):
				if res["idle"] == "—" {
					res["idle"] = extractAfterColon(line)
				}
			case strings.HasPrefix(lower, "screen:"):
				if res["screen"] == "—" {
					res["screen"] = extractAfterColon(line)
				}
			case strings.HasPrefix(lower, "wifi:"):
				if res["wifi"] == "—" {
					res["wifi"] = extractAfterColon(line)
				}
			case strings.HasPrefix(lower, "idle:"):
				if res["idle"] == "—" {
					res["idle"] = extractAfterColon(line)
				}
			}
		}
	}

	if out, err := adbShell(serial, 15*time.Second, "dumpsys battery"); err == nil {
		for _, raw := range strings.Split(out, "\n") {
			line := strings.TrimSpace(strings.ReplaceAll(raw, "\r", ""))
			lower := strings.ToLower(line)
			switch {
			case strings.HasPrefix(lower, "level:"):
				if res["level"] == "—" {
					res["level"] = extractAfterColon(line)
				}
			case strings.HasPrefix(lower, "temperature:"):
				if res["temp"] == "—" {
					if v, err := strconv.Atoi(strings.TrimSpace(extractAfterColon(line))); err == nil {
						res["temp"] = fmt.Sprintf("%.1f °C", float64(v)/10.0)
					} else {
						res["temp"] = extractAfterColon(line)
					}
				}
			}
		}
	}
	return res
}

// extractAfterColon возвращает текст после двоеточия, обрезанный.
func extractAfterColon(line string) string {
	i := strings.Index(line, ":")
	if i < 0 {
		return line
	}
	return strings.TrimSpace(line[i+1:])
}
