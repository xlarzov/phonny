package main

import (
	"strconv"
	"strings"
	"time"
)

// fetchExtStatic собирает статичные поля расширенной информации
// (экран, ядро, патч, sdk, версия Android, локаль, таймзона, CPU, ядра).
// nil означает, что устройство недоступно.
func fetchExtStatic(serial string) map[string]string {
	f := map[string]string{}

	// Экран: разрешение + плотность
	size, density := "", ""
	out, err := adbShell(serial, 10*time.Second, "wm size; wm density")
	if err != nil {
		return nil
	}
	for _, raw := range splitLines(out) {
		t := strings.TrimSpace(raw)
		switch {
		case strings.HasPrefix(t, "Physical size:"):
			size = strings.TrimSpace(strings.TrimPrefix(t, "Physical size:"))
		case strings.HasPrefix(t, "Physical density:"):
			density = strings.TrimSpace(strings.TrimPrefix(t, "Physical density:"))
		}
	}
	if size != "" && density != "" {
		f["screen"] = size + " / " + density + " dpi"
	} else if size != "" {
		f["screen"] = size
	}

	// Ядро
	out, err = adbShell(serial, 10*time.Second, "uname -r")
	if err != nil {
		return nil
	}
	if t := strings.TrimSpace(out); t != "" {
		f["kernel"] = t
	}

	// Пропсы: патч, sdk, локаль, часовой пояс, плата/железо
	out, err = adbShell(serial, 10*time.Second,
		"getprop ro.build.version.security_patch; getprop ro.build.version.sdk; "+
			"getprop ro.build.version.release; "+
			"getprop persist.sys.locale; getprop persist.sys.timezone; "+
			"getprop ro.product.board; getprop ro.hardware")
	if err != nil {
		return nil
	}
	lines := splitLines(out)
	get := func(i int) string {
		if i < len(lines) {
			return lines[i]
		}
		return ""
	}
	if v := get(0); v != "" {
		f["patch"] = v
	}
	if v := get(1); v != "" {
		f["sdk"] = v
	}
	if v := get(2); v != "" {
		f["android"] = v
	}
	if v := get(3); v != "" {
		f["locale"] = v
	}
	if v := get(4); v != "" {
		f["timezone"] = v
	}
	board, hw := get(5), get(6)
	if board != "" && board != "unknown" {
		f["cpu"] = board
	} else if hw != "" && hw != "unknown" {
		f["cpu"] = hw
	}

	// Модель процессора из /proc/cpuinfo (перекрывает board/hardware)
	out, err = adbShell(serial, 10*time.Second, "grep -m1 'Processor' /proc/cpuinfo")
	if err != nil {
		return nil
	}
	if t := strings.TrimSpace(propValue(strings.TrimSpace(out))); t != "" {
		f["cpu"] = t
	}

	// Число ядер
	out, err = adbShell(serial, 10*time.Second,
		"ls -1 /sys/devices/system/cpu | grep -c '^cpu[0-9]'")
	if err != nil {
		return nil
	}
	if t := strings.TrimSpace(out); t != "" && t != "0" {
		f["cores"] = t
	}

	if len(f) == 0 {
		return nil
	}
	return f
}

// GetExtendedInfo собирает расширенную информацию об устройстве через adb.
// Все значения по умолчанию "—": при любой ошибке парсинга оставляем прочерк.
func (a *App) GetExtendedInfo(serial string) map[string]string {
	defer guard("GetExtendedInfo")()
	info := map[string]string{
		"screen": "—", "refresh": "—",
		"battery_current": "—", "battery_voltage": "—",
		"android": "—", "kernel": "—", "patch": "—", "sdk": "—",
		"cpu": "—", "cores": "—",
		"ram_total": "—", "ram_free": "—", "storage_internal": "—",
		"wifi_state": "—", "bt_state": "—",
		"locale": "—", "timezone": "—", "phone_type": "—",
	}

	// Статика — из кэша (TTL 60с), без adb при тёплом кэше
	static := cachedStatic("ext:"+serial, func() map[string]string {
		return fetchExtStatic(serial)
	})
	for k, v := range static {
		info[k] = v
	}

	// Частота обновления: dumpsys display, fallback на SurfaceFlinger — динамика
	refresh := 0.0
	if out, err := adbShell(serial, 15*time.Second, "dumpsys display | grep -m1 refreshRate"); err == nil {
		if v, ok := firstFloat(out); ok {
			refresh = v
		}
	}
	if refresh == 0 {
		if out, err := adbShell(serial, 15*time.Second, "dumpsys SurfaceFlinger | grep -m1 fps"); err == nil {
			if v, ok := firstFloat(out); ok {
				refresh = v
			}
		}
	}
	if refresh > 0 {
		info["refresh"] = formatHz(refresh) + " Hz"
	}

	// Батарея: ток (заряд) и напряжение из dumpsys battery — динамика
	out, err := adbShell(serial, 15*time.Second, "dumpsys battery")
	if err != nil {
		// устройство недоступно — сбрасываем кэш статики
		invalidateStatic(serial)
	} else {
		counter, current, voltage := -1, 0, -1
		hasCurrent := false
		for _, raw := range splitLines(out) {
			t := strings.TrimSpace(raw)
			v := propValue(t)
			switch {
			case strings.HasPrefix(t, "Charge counter:"):
				if n, err := strconv.Atoi(v); err == nil {
					counter = n
				}
			case strings.HasPrefix(t, "current now:"):
				if n, err := strconv.Atoi(v); err == nil {
					current, hasCurrent = n, true
				}
			case strings.HasPrefix(t, "Voltage:"), strings.HasPrefix(t, "voltage:"):
				if n, err := strconv.Atoi(v); err == nil {
					voltage = n
				}
			}
		}
		if counter >= 0 {
			// Charge counter обычно в мкАч
			info["battery_current"] = strconv.Itoa(counter/1000) + " мАч"
			if hasCurrent {
				info["battery_current"] += " / " + formatCurrent(current)
			}
		} else if hasCurrent {
			info["battery_current"] = formatCurrent(current)
		}
		if voltage > 0 {
			// Напряжение обычно в мВ
			volts := float64(voltage)
			if volts > 100 {
				volts /= 1000
			}
			info["battery_voltage"] = strconv.FormatFloat(volts, 'f', 2, 64) + " В"
		}
	}

	// Память: MemTotal / MemAvailable из /proc/meminfo
	if out, err := adbShell(serial, 10*time.Second, "cat /proc/meminfo | head -3"); err == nil {
		for _, raw := range splitLines(out) {
			t := strings.TrimSpace(raw)
			v := strings.TrimSuffix(propValue(t), " kB")
			n, err := strconv.ParseFloat(strings.TrimSpace(v), 64)
			if err != nil {
				continue
			}
			switch {
			case strings.HasPrefix(t, "MemTotal:"):
				info["ram_total"] = formatGb(n)
			case strings.HasPrefix(t, "MemAvailable:"):
				info["ram_free"] = formatGb(n)
			}
		}
	}

	// Встроенная память: размер и занято из df /data
	if out, err := adbShell(serial, 15*time.Second, "df -h /data | tail -1"); err == nil {
		fields := strings.Fields(strings.TrimSpace(out))
		if len(fields) >= 3 {
			size, used := humanSize(fields[1]), humanSize(fields[2])
			if size != "" && used != "" {
				info["storage_internal"] = size + " / " + used
			} else if size != "" {
				info["storage_internal"] = size
			}
		}
	}

	// Состояние Wi-Fi и Bluetooth
	if out, err := adbShell(serial, 10*time.Second,
		"settings get global wifi_on; settings get global bluetooth_on"); err == nil {
		lines := splitLines(out)
		if len(lines) > 0 {
			switch lines[0] {
			case "1":
				info["wifi_state"] = "Вкл"
			case "0":
				info["wifi_state"] = "Выкл"
			}
		}
		if len(lines) > 1 {
			switch lines[1] {
			case "1":
				info["bt_state"] = "Вкл"
			case "0":
				info["bt_state"] = "Выкл"
			}
		}
	}

	return info
}

// firstFloat извлекает первое число с плавающей точкой из строки
func firstFloat(s string) (float64, bool) {
	start, hasDot := -1, false
	for i := 0; i <= len(s); i++ {
		isNum := i < len(s) && (s[i] >= '0' && s[i] <= '9' || s[i] == '.')
		if isNum {
			if start < 0 {
				start, hasDot = i, false
			}
			if s[i] == '.' {
				hasDot = true
			}
		} else if start >= 0 {
			frag := s[start:i]
			if hasDot && frag != "." {
				if v, err := strconv.ParseFloat(frag, 64); err == nil {
					return v, true
				}
			}
			start = -1
			hasDot = false
		}
	}
	return 0, false
}

// formatHz выводит частоту без лишних знаков: 120 или 59.9
func formatHz(v float64) string {
	if v == float64(int64(v)) {
		return strconv.FormatInt(int64(v), 10)
	}
	return strconv.FormatFloat(v, 'f', 1, 64)
}

// formatCurrent выводит ток: большие значения считаем мкА, иначе мА
func formatCurrent(v int) string {
	if v > 1000000 || v < -1000000 {
		return strconv.Itoa(v/1000) + " мА"
	}
	return strconv.Itoa(v) + " мА"
}

// formatGb переводит кибибайты в гигабайты с одним знаком
func formatGb(kb float64) string {
	return strconv.FormatFloat(kb/1024/1024, 'f', 1, 64) + " ГБ"
}

// humanSize переводит вывод df -h ("112G", "45G") в читаемый вид
func humanSize(s string) string {
	if s == "" {
		return ""
	}
	unit := ""
	switch last := s[len(s)-1]; last {
	case 'K', 'k':
		unit = " КБ"
	case 'M':
		unit = " МБ"
	case 'G':
		unit = " ГБ"
	case 'T':
		unit = " ТБ"
	default:
		if last < '0' || last > '9' {
			return s
		}
	}
	if unit == "" {
		return s + " Б"
	}
	return strings.TrimSuffix(s, s[len(s)-1:]) + unit
}
