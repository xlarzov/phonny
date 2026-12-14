package main

import (
	"strconv"
	"strings"
)

// settingsGet читает значение настройки через `settings get`, "" при ошибке
func settingsGet(serial, namespace, key string) string {
	out, err := adbShell(serial, actionTimeout, "settings get "+namespace+" "+key)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(strings.ReplaceAll(out, "\r", ""))
}

// SetNfc включает/выключает NFC. Каскад попыток (svc nfc → service call nfc →
// settings nfc_on); успех подтверждается чтением settings get global nfc_on
func (a *App) SetNfc(serial string, on bool) string {
	defer guard("SetNfc")()
	state := "disable"
	if on {
		state = "enable"
	}
	val := "0"
	if on {
		val = "1"
	}
	attempts := []string{"svc nfc " + state}
	// Обход: прямой вызов сервиса NFC (номер метода различается на прошивках)
	if on {
		attempts = append(attempts, "service call nfc 4")
	} else {
		attempts = append(attempts, "service call nfc 3")
	}
	attempts = append(attempts, "settings put global nfc_on "+val)
	for _, cmd := range attempts {
		if err := shellFail(serial, cmd); err != "" {
			continue
		}
		if got := settingsGet(serial, "global", "nfc_on"); got == val {
			return ""
		}
	}
	got := settingsGet(serial, "global", "nfc_on")
	return "NFC: устройство не изменило состояние (nfc_on=" + got + ")"
}

// SetLocation включает/выключает геолокацию (3 = высокая точность, 0 = выкл)
func (a *App) SetLocation(serial string, on bool) string {
	defer guard("SetLocation")()
	val := "0"
	if on {
		val = "3"
	}
	return shellFail(serial, "settings put secure location_mode "+val)
}

// SetDataRoaming включает/выключает роуминг данных (settings → cmd phone);
// успех подтверждается чтением settings get global data_roaming
func (a *App) SetDataRoaming(serial string, on bool) string {
	defer guard("SetDataRoaming")()
	val := "0"
	if on {
		val = "1"
	}
	if err := shellFail(serial, "settings put global data_roaming "+val); err == "" {
		if got := settingsGet(serial, "global", "data_roaming"); got == val {
			return ""
		}
	}
	sub := "disable"
	if on {
		sub = "enable"
	}
	if err := shellFail(serial, "cmd phone data-roaming "+sub); err == "" {
		if got := settingsGet(serial, "global", "data_roaming"); got == val {
			return ""
		}
	}
	got := settingsGet(serial, "global", "data_roaming")
	return "Роуминг: data_roaming=" + got
}

// SetBatterySaver включает/выключает энергосбережение (low_power →
// low_power_sticky); успех подтверждается чтением settings get global low_power
func (a *App) SetBatterySaver(serial string, on bool) string {
	defer guard("SetBatterySaver")()
	val := "0"
	if on {
		val = "1"
	}
	if err := shellFail(serial, "settings put global low_power "+val); err != "" {
		return err
	}
	// оповещаем систему: не критично, на части прошивок permission denied
	_ = shellFail(serial, "am broadcast -a android.os.action.POWER_SAVE_MODE_CHANGED")
	if got := settingsGet(serial, "global", "low_power"); got == val {
		return ""
	}
	if err := shellFail(serial, "settings put global low_power_sticky "+val); err == "" {
		if got := settingsGet(serial, "global", "low_power"); got == val {
			return ""
		}
	}
	got := settingsGet(serial, "global", "low_power")
	return "Энергосбережение: устройство сбросило настройку (low_power=" + got + ")"
}

// SetAod включает/выключает Always-On Display
func (a *App) SetAod(serial string, on bool) string {
	defer guard("SetAod")()
	val := "0"
	if on {
		val = "1"
	}
	return shellFail(serial, "settings put secure doze_always_on "+val)
}

// SetHotspot включает/выключает точку доступа (best-effort: синтаксис cmd wifi
// различается между версиями Android, пробуем оба варианта)
func (a *App) SetHotspot(serial string, on bool) string {
	defer guard("SetHotspot")()
	var cmds []string
	if on {
		cmds = []string{"cmd wifi startsoftap", "cmd wifi start-softap"}
	} else {
		cmds = []string{"cmd wifi stopsoftap", "cmd wifi stop-softap"}
	}
	lastErr := ""
	for _, c := range cmds {
		if err := shellFail(serial, c); err == "" {
			return ""
		} else {
			lastErr = err
		}
	}
	if lastErr == "" {
		lastErr = "ошибка выполнения"
	}
	return "Точка доступа не поддерживается этой версией Android (" + lastErr + ")"
}

// SetScreenTimeout устанавливает таймаут экрана в миллисекундах
func (a *App) SetScreenTimeout(serial string, ms int) string {
	defer guard("SetScreenTimeout")()
	if ms < 0 {
		ms = 0
	}
	return shellFail(serial, "settings put system screen_off_timeout "+strconv.Itoa(ms))
}

// SetFontScale устанавливает масштаб шрифта (0.85/1.0/1.1/1.2/1.3)
func (a *App) SetFontScale(serial string, scale string) string {
	defer guard("SetFontScale")()
	switch scale {
	case "0.85", "1.0", "1.1", "1.2", "1.3":
	default:
		return "Некорректный масштаб шрифта: " + scale
	}
	return shellFail(serial, "settings put system font_scale "+scale)
}

// GetToggleStates опрашивает реальные состояния тумблеров устройства;
// настройку, которую прочитать не удалось, считаем выключенной ("0").
// Все чтения объединены в один adb shell-вызов; каждый запрос завершается
// маркером `echo __K<i>__`, ответ режется по маркерам — лишний вывод
// прошивки не сдвигает значения. Для каждой настройки берём последнюю
// непустую строку её сегмента. wifi_ap_state: 13 = ENABLED (включён),
// 10/11/12 и null/пусто — выкл или неизвестно (ключ hotspot не ставится,
// если значение прочитать не удалось).
func (a *App) GetToggleStates(serial string) map[string]string {
	defer guard("GetToggleStates")()
	states := map[string]string{
		"wifi": "0", "data": "0", "bt": "0", "plane": "0", "night": "0",
		"awake": "0", "roaming": "0", "nfc": "0", "saver": "0", "aod": "0",
		"location": "0",
	}
	if serial == "" {
		return states
	}
	type query struct {
		key string
		cmd string
	}
	queries := []query{
		{"wifi", "settings get global wifi_on"},
		{"data", "settings get global mobile_data"},
		{"data_fb", "settings get global data_enabled"}, // data (fallback)
		{"bt", "settings get global bluetooth_on"},
		{"plane", "settings get global airplane_mode_on"},
		{"night", "cmd uimode night"},
		{"awake", "settings get global stay_on_while_plugged_in"},
		{"roaming", "settings get global data_roaming"},
		{"nfc", "settings get global nfc_on"},
		{"saver", "settings get global low_power"},
		{"aod", "settings get secure doze_always_on"},
		{"location", "settings get secure location_mode"},
		{"hotspot", "settings get global wifi_ap_state"},
	}
	var parts []string
	for i, q := range queries {
		parts = append(parts, q.cmd+"; echo __K"+strconv.Itoa(i)+"__")
	}
	out, err := adbShell(serial, actionTimeout, strings.Join(parts, "; "))
	if err != nil {
		return states
	}
	// last[i] — последняя непустая строка сегмента запроса i.
	last := make([]string, len(queries))
	idx := 0
	var buf []string
	flush := func() {
		if idx < 1 || idx > len(queries) {
			return
		}
		for j := len(buf) - 1; j >= 0; j-- {
			if l := strings.TrimSpace(buf[j]); l != "" {
				last[idx-1] = l
				break
			}
		}
	}
	for _, raw := range strings.Split(strings.ReplaceAll(out, "\r", ""), "\n") {
		line := strings.TrimSpace(raw)
		if strings.HasPrefix(line, "__K") && strings.HasSuffix(line, "__") {
			flush()
			buf = nil
			if n, err := strconv.Atoi(strings.TrimSuffix(strings.TrimPrefix(line, "__K"), "__")); err == nil {
				idx = n + 1
			}
			continue
		}
		buf = append(buf, line)
	}
	flush()
	get := func(i int) string {
		if i < 0 || i >= len(last) {
			return ""
		}
		return last[i]
	}
	isOn := func(v string) bool { return v == "1" }
	if isOn(get(0)) {
		states["wifi"] = "1"
	}
	data := get(1)
	if data == "" || data == "null" {
		data = get(2)
	}
	if isOn(data) {
		states["data"] = "1"
	}
	if isOn(get(3)) {
		states["bt"] = "1"
	}
	if isOn(get(4)) {
		states["plane"] = "1"
	}
	if strings.Contains(get(5), "yes") {
		states["night"] = "1"
	}
	if v := get(6); v != "0" && v != "" && v != "null" {
		states["awake"] = "1"
	}
	if isOn(get(7)) {
		states["roaming"] = "1"
	}
	if isOn(get(8)) {
		states["nfc"] = "1"
	}
	if isOn(get(9)) {
		states["saver"] = "1"
	}
	if isOn(get(10)) {
		states["aod"] = "1"
	}
	if v := get(11); v != "0" && v != "" && v != "null" {
		states["location"] = "1"
	}
	if v := get(12); v != "" && v != "null" {
		states["hotspot"] = "0"
		if v == "13" {
			states["hotspot"] = "1"
		}
	}
	return states
}
