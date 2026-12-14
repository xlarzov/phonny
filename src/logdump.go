package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// DumpLogcat сохраняет полный дамп буфера logcat в exe_dir/logs и
// возвращает путь к файлу либо текст ошибки
func (a *App) DumpLogcat(serial string) string {
	defer guard("DumpLogcat")()
	serial = strings.TrimSpace(serial)
	if serial == "" {
		return "Не выбрано устройство"
	}
	out, err := adbShell(serial, 60*time.Second, "logcat -d -v time")
	if err != nil {
		return "Не удалось получить дамп logcat: " + err.Error()
	}
	exe, err := os.Executable()
	if err != nil {
		return "Не удалось определить папку приложения: " + err.Error()
	}
	dir := filepath.Join(filepath.Dir(exe), "logs")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "Не удалось создать папку logs: " + err.Error()
	}
	path := filepath.Join(dir, "logcat_"+time.Now().Format("20060102_150405")+".txt")
	if err := os.WriteFile(path, []byte(out), 0o644); err != nil {
		return "Не удалось сохранить дамп: " + err.Error()
	}
	return path
}

// OpenLogsFolder открывает папку exe_dir/logs в проводнике
func (a *App) OpenLogsFolder() string {
	defer guard("OpenLogsFolder")()
	exe, err := os.Executable()
	if err != nil {
		return "Не удалось определить папку приложения: " + err.Error()
	}
	dir := filepath.Join(filepath.Dir(exe), "logs")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "Не удалось создать папку logs: " + err.Error()
	}
	if err := exec.Command("explorer", dir).Start(); err != nil {
		return "Не удалось открыть проводник: " + err.Error()
	}
	return ""
}
