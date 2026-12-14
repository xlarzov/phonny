package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

// Screenshot делает скриншот экрана устройства и сохраняет локально
func (a *App) Screenshot(serial string) string {
	defer guard("Screenshot")()
	exe, err := os.Executable()
	if err != nil {
		return "Не удалось определить папку приложения: " + err.Error()
	}
	dir := filepath.Join(filepath.Dir(exe), "screenshots")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "Не удалось создать папку скриншотов: " + err.Error()
	}
	file := filepath.Join(dir, "shot_"+time.Now().Format("20060102_150405")+".png")

	// Скриншот на устройстве
	if _, err := adbShell(serial, 20*time.Second, "screencap -p /sdcard/_pc_shot.png"); err != nil {
		return "Не удалось сделать скриншот: " + err.Error()
	}
	// Забираем файл
	if _, err := adbRun(30*time.Second, "-s", serial, "pull", "/sdcard/_pc_shot.png", file); err != nil {
		return "Не удалось забрать скриншот: " + err.Error()
	}
	// Чистим за собой
	_, _ = adbShell(serial, 10*time.Second, "rm /sdcard/_pc_shot.png")

	if _, err := os.Stat(file); err != nil {
		return fmt.Sprintf("Файл скриншота не создан: %s", file)
	}
	return file
}

// ShotsDir возвращает папку скриншотов рядом с exe
func shotsDir() string {
	dir := "."
	if exe, err := os.Executable(); err == nil {
		dir = filepath.Dir(exe)
	}
	p := filepath.Join(dir, "screenshots")
	_ = os.MkdirAll(p, 0755)
	return p
}

// OpenShotsFolder открывает папку скриншотов в проводнике
func (a *App) OpenShotsFolder() string {
	defer guard("OpenShotsFolder")()
	if err := exec.Command("explorer", shotsDir()).Start(); err != nil {
		return err.Error()
	}
	return ""
}