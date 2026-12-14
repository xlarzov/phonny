package main

import (
	"strconv"
	"strings"
	"time"
)

const actionTimeout = 20 * time.Second

// failMsg формирует текст ошибки из вывода adb
func failMsg(out string, err error) string {
	msg := strings.TrimSpace(strings.ReplaceAll(out, "\r", ""))
	if err != nil && err.Error() != "" {
		msg = strings.TrimSpace(msg + " " + err.Error())
	}
	if len(msg) > 200 {
		msg = msg[:200] + "..."
	}
	if msg == "" {
		return "Не удалось: ошибка выполнения"
	}
	return "Не удалось: " + msg
}

// shellFail выполняет команду и возвращает "" при успехе либо текст ошибки
func shellFail(serial, cmd string) string {
	out, err := adbShell(serial, actionTimeout, cmd)
	if err != nil {
		return failMsg(out, err)
	}
	return ""
}

// SetWifi включает/выключает Wi-Fi
func (a *App) SetWifi(serial string, on bool) string {
	defer guard("SetWifi")()
	state := "disable"
	if on {
		state = "enable"
	}
	return shellFail(serial, "svc wifi "+state)
}

// SetData включает/выключает мобильные данные
func (a *App) SetData(serial string, on bool) string {
	defer guard("SetData")()
	state := "disable"
	if on {
		state = "enable"
	}
	return shellFail(serial, "svc data "+state)
}

// SetBluetooth включает/выключает Bluetooth
func (a *App) SetBluetooth(serial string, on bool) string {
	defer guard("SetBluetooth")()
	state := "disable"
	if on {
		state = "enable"
	}
	return shellFail(serial, "svc bluetooth "+state)
}

// SetNightMode переключает тёмную тему
func (a *App) SetNightMode(serial string, on bool) string {
	defer guard("SetNightMode")()
	state := "no"
	if on {
		state = "yes"
	}
	return shellFail(serial, "cmd uimode night "+state)
}

// SetStayAwake — телефон не засыпает на зарядке
func (a *App) SetStayAwake(serial string, on bool) string {
	defer guard("SetStayAwake")()
	val := "0"
	if on {
		val = "7"
	}
	return shellFail(serial, "settings put global stay_on_while_plugged_in "+val)
}

// SetAirplane включает/выключает режим полёта с fallback через settings+broadcast
func (a *App) SetAirplane(serial string, on bool) string {
	defer guard("SetAirplane")()
	state := "disable"
	if on {
		state = "enable"
	}
	if err := shellFail(serial, "cmd connectivity airplane-mode "+state); err == "" {
		return ""
	}
	val, bstate := "0", "false"
	if on {
		val, bstate = "1", "true"
	}
	if err := shellFail(serial, "settings put global airplane_mode_on "+val); err != "" {
		return err
	}
	return shellFail(serial, "am broadcast -a android.intent.action.AIRPLANE_MODE --ez state "+bstate)
}

// SetBrightness устанавливает яркость 1..255
func (a *App) SetBrightness(serial string, value int) string {
	defer guard("SetBrightness")()
	if value < 1 {
		value = 1
	}
	if value > 255 {
		value = 255
	}
	return shellFail(serial, "settings put system screen_brightness "+strconv.Itoa(value))
}

// SetRotation: -1 = авто, 0..3 = фиксированный поворот
func (a *App) SetRotation(serial string, mode int) string {
	defer guard("SetRotation")()
	if mode == -1 {
		return shellFail(serial, "settings put system accelerometer_rotation 1")
	}
	if mode < 0 || mode > 3 {
		return "Некорректный режим поворота: " + strconv.Itoa(mode)
	}
	if err := shellFail(serial, "settings put system accelerometer_rotation 0"); err != "" {
		return err
	}
	return shellFail(serial, "settings put system user_rotation "+strconv.Itoa(mode))
}

// OpenURL открывает ссылку на устройстве
func (a *App) OpenURL(serial string, url string) string {
	defer guard("OpenURL")()
	url = strings.TrimSpace(url)
	if url == "" {
		return "Пустой адрес"
	}
	if !strings.Contains(url, "://") {
		url = "http://" + url
	}
	return shellFail(serial, "am start -a android.intent.action.VIEW -d "+Quote(url))
}

// MediaKeyAll отправляет мультимедийную клавишу или клавишу громкости.
// Медиа — через `media dispatch`, громкость — через `input keyevent`.
func (a *App) MediaKeyAll(serial string, key string) string {
	defer guard("MediaKeyAll")()
	switch key {
	case "play-pause", "play", "pause", "next", "previous":
		return shellFail(serial, "media dispatch "+key)
	case "volume-up", "volume-down", "volume-mute":
		keycode := "KEYCODE_VOLUME_UP"
		switch key {
		case "volume-down":
			keycode = "KEYCODE_VOLUME_DOWN"
		case "volume-mute":
			keycode = "KEYCODE_VOLUME_MUTE"
		}
		return shellFail(serial, "input keyevent "+keycode)
	default:
		return "Неизвестная клавиша: " + key
	}
}

// SetAnimationScale устанавливает все три масштаба анимаций в значение scale ("0", "0.5" или "1")
func (a *App) SetAnimationScale(serial string, scale string) string {
	defer guard("SetAnimationScale")()
	switch scale {
	case "0", "0.5", "1":
	default:
		scale = "1"
	}
	keys := []string{
		"window_animation_scale",
		"transition_animation_scale",
		"animator_duration_scale",
	}
	failed := 0
	lastErr := ""
	for _, k := range keys {
		if err := shellFail(serial, "settings put global "+k+" "+scale); err != "" {
			failed++
			lastErr = err
		}
	}
	if failed >= 3 {
		return lastErr
	}
	return ""
}