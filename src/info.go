package main

import (
	"strconv"
	"strings"
	"sync"
	"time"
)

// staticInfoTTL — срок жизни кэша статичных свойств устройства.
const staticInfoTTL = 60 * time.Second

type staticInfoEntry struct {
	fetchedAt time.Time
	fields    map[string]string
}

// staticInfoCache: "info:<serial>" / "ext:<serial>" -> *staticInfoEntry
var staticInfoCache sync.Map

// cachedStatic возвращает кэшированные статичные поля устройства или
// заполняет кэш через fetch. Пустой результат fetch означает, что
// устройство недоступно: запись кэша удаляется.
func cachedStatic(key string, fetch func() map[string]string) map[string]string {
	if v, ok := staticInfoCache.Load(key); ok {
		if e, ok := v.(*staticInfoEntry); ok && time.Since(e.fetchedAt) < staticInfoTTL {
			return e.fields
		}
	}
	fields := fetch()
	if len(fields) == 0 {
		staticInfoCache.Delete(key)
		return nil
	}
	staticInfoCache.Store(key, &staticInfoEntry{fetchedAt: time.Now(), fields: fields})
	return fields
}

// invalidateStatic сбрасывает кэш статики устройства при его недоступности.
func invalidateStatic(serial string) {
	staticInfoCache.Delete("info:" + serial)
	staticInfoCache.Delete("ext:" + serial)
}

// GetDeviceInfo собирает информацию об устройстве через adb
func (a *App) GetDeviceInfo(serial string) map[string]string {
	defer guard("GetDeviceInfo")()
	info := map[string]string{
		"model": "—", "brand": "—", "android": "—", "battery": "—",
		"temp": "—", "health": "—", "charging": "—", "uptime": "—", "ip": "—",
	}

	// Модель, бренд, версия Android — статика, из кэша (TTL 60с), без adb
	static := cachedStatic("info:"+serial, func() map[string]string {
		out, err := adbShell(serial, 10*time.Second,
			"getprop ro.product.model; getprop ro.product.brand; getprop ro.build.version.release")
		if err != nil {
			return nil
		}
		lines := splitLines(out)
		f := map[string]string{}
		if len(lines) > 0 && lines[0] != "" {
			f["model"] = lines[0]
		}
		if len(lines) > 1 && lines[1] != "" {
			f["brand"] = lines[1]
		}
		if len(lines) > 2 && lines[2] != "" {
			f["android"] = lines[2]
		}
		if len(f) == 0 {
			return nil
		}
		return f
	})
	for k, v := range static {
		info[k] = v
	}

	// Батарея — динамика, всегда свежая
	out, err := adbShell(serial, 15*time.Second, "dumpsys battery")
	if err != nil {
		// устройство недоступно — сбрасываем кэш статики
		invalidateStatic(serial)
	} else {
		ac, usb, wireless := false, false, false
		status, health, level, temp := 0, 0, -1, -1
		for _, raw := range splitLines(out) {
			t := strings.TrimSpace(raw)
			v := propValue(t)
			switch {
			case strings.HasPrefix(t, "AC powered:"):
				ac = strings.EqualFold(v, "true")
			case strings.HasPrefix(t, "USB powered:"):
				usb = strings.EqualFold(v, "true")
			case strings.HasPrefix(t, "Wireless powered:"):
				wireless = strings.EqualFold(v, "true")
			case strings.HasPrefix(t, "status:"):
				status, _ = strconv.Atoi(v)
			case strings.HasPrefix(t, "health:"):
				health, _ = strconv.Atoi(v)
			case strings.HasPrefix(t, "level:"):
				level, _ = strconv.Atoi(v)
			case strings.HasPrefix(t, "temperature:"):
				temp, _ = strconv.Atoi(v)
			}
		}
		if level >= 0 {
			info["battery"] = strconv.Itoa(level)
		}
		if temp >= 0 {
			info["temp"] = strconv.FormatFloat(float64(temp)/10.0, 'f', 1, 64) + " °C"
		}
		info["health"] = healthText(health)
		if status == 2 {
			switch {
			case ac:
				info["charging"] = "Заряжается (AC)"
			case wireless:
				info["charging"] = "Заряжается (Wi-Fi)"
			case usb:
				info["charging"] = "Заряжается (USB)"
			default:
				info["charging"] = "Заряжается"
			}
		} else {
			info["charging"] = "Разряжается"
		}
	}

	// Uptime
	if out, err := adbShell(serial, 10*time.Second, "cat /proc/uptime"); err == nil {
		parts := strings.Fields(strings.TrimSpace(out))
		if len(parts) > 0 {
			if secs, err := strconv.ParseFloat(parts[0], 64); err == nil {
				info["uptime"] = formatUptime(int64(secs))
			}
		}
	}

	// IP по Wi-Fi
	ip := ""
	if out, err := adbShell(serial, 10*time.Second, "ip -f inet addr show wlan0"); err == nil {
		ip = parseInetIp(out)
	}
	if ip == "" {
		if out, err := adbShell(serial, 15*time.Second, "dumpsys wifi | grep mWifiInfo"); err == nil {
			ip = parseWifiInfoIp(out)
		}
	}
	if ip != "" {
		info["ip"] = ip
	}

	return info
}

// splitLines разбивает вывод на непустые строки
func splitLines(text string) []string {
	text = strings.ReplaceAll(text, "\r", "")
	var res []string
	for _, l := range strings.Split(text, "\n") {
		l = strings.TrimSpace(l)
		if l != "" {
			res = append(res, l)
		}
	}
	return res
}

// propValue извлекает значение после ": "
func propValue(line string) string {
	i := strings.Index(line, ":")
	if i < 0 {
		return ""
	}
	return strings.TrimSpace(line[i+1:])
}

// healthText переводит код здоровья батареи в текст
func healthText(health int) string {
	switch health {
	case 2:
		return "Хорошее"
	case 3:
		return "Перегрев"
	case 4:
		return "Мёртвая"
	case 5:
		return "Неизвестно"
	}
	return "N"
}

// formatUptime форматирует секунды в "2 д 3 ч 15 м"
func formatUptime(totalSecs int64) string {
	if totalSecs < 0 {
		totalSecs = 0
	}
	days := totalSecs / 86400
	hours := (totalSecs % 86400) / 3600
	mins := (totalSecs % 3600) / 60
	if days > 0 {
		return strconv.FormatInt(days, 10) + " д " + strconv.FormatInt(hours, 10) + " ч " + strconv.FormatInt(mins, 10) + " м"
	}
	if hours > 0 {
		return strconv.FormatInt(hours, 10) + " ч " + strconv.FormatInt(mins, 10) + " м"
	}
	return strconv.FormatInt(mins, 10) + " м"
}

// parseInetIp ищет inet-адрес в выводе ip addr
func parseInetIp(text string) string {
	for _, raw := range splitLines(text) {
		if !strings.HasPrefix(raw, "inet ") {
			continue
		}
		parts := strings.Fields(raw)
		if len(parts) < 2 {
			continue
		}
		ip := parts[1]
		if i := strings.Index(ip, "/"); i > 0 {
			ip = ip[:i]
		}
		if strings.Contains(ip, ".") {
			return ip
		}
	}
	return ""
}

// parseWifiInfoIp ищет IP в строке mWifiInfo
func parseWifiInfoIp(text string) string {
	for _, raw := range splitLines(text) {
		i := strings.Index(raw, "IP: ")
		if i < 0 {
			continue
		}
		rest := strings.TrimSpace(raw[i+4:])
		rest = strings.TrimPrefix(rest, "/")
		if j := strings.Index(rest, ","); j >= 0 {
			rest = strings.TrimSpace(rest[:j])
		}
		if rest == "" || rest == "null" {
			continue
		}
		if j := strings.Index(rest, "/"); j > 0 {
			rest = rest[:j]
		}
		if strings.Contains(rest, ".") {
			return rest
		}
	}
	return ""
}
