package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Процесс gnirehtet (синглтон — не более одного запущенного, как logcat).
var (
	gnirehtetMu  sync.Mutex
	gnirehtetCmd *exec.Cmd
)

// gnirehtetExe возвращает путь к gnirehtet.exe: exe_dir/bin/gnirehtet/gnirehtet.exe.
func gnirehtetExe() string {
	if exe, err := os.Executable(); err == nil {
		p := filepath.Join(filepath.Dir(exe), "bin", "gnirehtet", "gnirehtet.exe")
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

// GnirehtetStart включает обратный интернет (USB-туннель gnirehtet).
// При необходимости ставит gnirehtet.apk на устройство, затем запускает
// `gnirehtet run -s <serial>` (не ждёт завершения). Повторный запуск —
// "Уже запущено". Возвращает "" при успехе или текст ошибки.
func (a *App) GnirehtetStart(serial string) string {
	defer guard("GnirehtetStart")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	gnirehtetMu.Lock()
	defer gnirehtetMu.Unlock()
	if gnirehtetCmd != nil {
		return "Уже запущено"
	}
	exe := gnirehtetExe()
	if exe == "" {
		return "gnirehtet не найден: положите gnirehtet.exe и gnirehtet.apk в bin\\gnirehtet рядом с приложением"
	}
	// Есть ли клиент на устройстве? Нет — ставим gnirehtet.apk.
	out, _ := adbShell(serial, 30*time.Second,
		"pm list packages | grep com.genymobile.gnirehtet")
	if strings.TrimSpace(strings.ReplaceAll(out, "\r", "")) == "" {
		if _, err := adbRun(120*time.Second, "-s", serial, "install", "-r",
			filepath.Join(filepath.Dir(exe), "gnirehtet.apk")); err != nil {
			return "Не удалось установить gnirehtet.apk: " + err.Error()
		}
	}
	cmd := exec.Command(exe, "run", "-s", serial)
	hideWindow(cmd)
	if err := cmd.Start(); err != nil {
		return "Не удалось запустить gnirehtet: " + err.Error()
	}
	gnirehtetCmd = cmd
	go func() {
		_ = cmd.Wait()
		// процесс завершился сам — сбрасываем синглтон
		gnirehtetMu.Lock()
		if gnirehtetCmd == cmd {
			gnirehtetCmd = nil
		}
		gnirehtetMu.Unlock()
	}()
	return ""
}

// GnirehtetStop останавливает запущенный gnirehtet.
func (a *App) GnirehtetStop() string {
	defer guard("GnirehtetStop")()
	gnirehtetMu.Lock()
	defer gnirehtetMu.Unlock()
	if gnirehtetCmd == nil {
		return ""
	}
	if err := gnirehtetCmd.Process.Kill(); err != nil {
		return "Не удалось остановить gnirehtet: " + err.Error()
	}
	gnirehtetCmd = nil
	return ""
}

// usbTetherOk проверяет вывод adb-команды: успех = код 0 и нет Error/Exception.
func usbTetherOk(out string) bool {
	o := strings.ToUpper(strings.ReplaceAll(out, "\r", ""))
	return !strings.Contains(o, "ERROR") && !strings.Contains(o, "EXCEPTION")
}

// UsbTethering включает/выключает USB-режим модема на телефоне:
// Windows увидит новое сетевое подключение (RNDIS/NCM) и сможет
// использовать мобильный интернет устройства. Каскад методов,
// успех — только если команда отработала без Error/Exception.
// Возвращает "" при успехе или текст ошибки с выводом последней попытки.
func (a *App) UsbTethering(serial string, on bool) string {
	defer guard("UsbTethering")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	state := "disable"
	if on {
		state = "enable"
	}
	// 1) Android 11+: cmd connectivity tethering usb enable|disable.
	out, err := adbShell(serial, actionTimeout,
		"cmd connectivity tethering usb "+state)
	if err == nil && usbTetherOk(out) {
		return ""
	}
	// 2) Старые Android: svc usb setFunctions rndis
	//    (выключение — setFunctions без аргументов).
	svcCmd := "svc usb setFunctions"
	if on {
		svcCmd = "svc usb setFunctions rndis"
	}
	out, err = adbShell(serial, actionTimeout, svcCmd)
	if err == nil && usbTetherOk(out) {
		return ""
	}
	// Других надёжных способов включить USB-модем через adb нет —
	// возвращаем ошибку с выводом последней попытки.
	return failMsg(out, err)
}

// GnirehtetStatus сообщает, запущен ли туннель.
func (a *App) GnirehtetStatus() bool {
	defer guard("GnirehtetStatus")()
	gnirehtetMu.Lock()
	defer gnirehtetMu.Unlock()
	return gnirehtetCmd != nil
}
