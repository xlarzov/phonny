package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// WifiAdbEnable включает беспроводную отладку на устройстве
// (как DoWifi в MainWindowLogic.cs: settings put global adb_wifi_enabled 1).
// USB-режим не трогаем. Возвращает "" или текст ошибки.
func (a *App) WifiAdbEnable(serial string) string {
	defer guard("WifiAdbEnable")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	if _, err := adbShell(serial, 15*time.Second, "settings put global adb_wifi_enabled 1"); err != nil {
		return err.Error()
	}
	return ""
}

// WifiAdbConnect подключается к устройству по ip:порт (adb connect).
// Возвращает вывод adb (успех или ошибка).
func (a *App) WifiAdbConnect(serial, ipPort string) string {
	defer guard("WifiAdbConnect")()
	ipPort = strings.TrimSpace(ipPort)
	if ipPort == "" {
		return "Укажите ip:порт"
	}
	out, err := adbRun(30*time.Second, "connect", ipPort)
	res := strings.ReplaceAll(out, "\r", "")
	if err != nil {
		res += "\n" + strings.ReplaceAll(err.Error(), "\r", "")
	}
	return strings.TrimSpace(res)
}

// WifiAdbDisconnect отключает все Wi-Fi ADB подключения.
func (a *App) WifiAdbDisconnect() string {
	defer guard("WifiAdbDisconnect")()
	out, err := adbRun(10*time.Second, "disconnect")
	res := strings.ReplaceAll(out, "\r", "")
	if err != nil {
		res += "\n" + strings.ReplaceAll(err.Error(), "\r", "")
	}
	return strings.TrimSpace(res)
}

// scrcpyPath ищет scrcpy.exe рядом с приложением:
// сначала exe_dir/bin/scrcpy/scrcpy.exe, затем exe_dir/scrcpy/scrcpy.exe.
func scrcpyPath() string {
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(exe)
		for _, p := range []string{
			filepath.Join(dir, "bin", "scrcpy", "scrcpy.exe"),
			filepath.Join(dir, "scrcpy", "scrcpy.exe"),
		} {
			if _, err := os.Stat(p); err == nil {
				return p
			}
		}
	}
	return ""
}

// ScrcpyLaunch запускает scrcpy для устройства (не ждёт завершения).
// args — дополнительные аргументы строкой, могут быть пустыми.
// Возвращает "" при успехе или текст ошибки.
func (a *App) ScrcpyLaunch(serial string, args string) string {
	defer guard("ScrcpyLaunch")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	path := scrcpyPath()
	if path == "" {
		return "scrcpy не найден: положите scrcpy.exe в bin\\scrcpy рядом с приложением"
	}
	cmdArgs := []string{"-s", serial}
	cmdArgs = append(cmdArgs, strings.Fields(args)...)
	cmd := exec.Command(path, cmdArgs...)
	hideWindow(cmd)
	if err := cmd.Start(); err != nil {
		return "Не удалось запустить scrcpy: " + err.Error()
	}
	return ""
}
