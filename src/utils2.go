package main

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Процесс screenrecord (синглтон — не более одного запущенного, как logcat).
var (
	screenRecMu     sync.Mutex
	screenRecCmd    *exec.Cmd
	screenRecSerial string
	screenRecDone   chan struct{}
)

// waitRecDone ждёт завершения горутины-реапера (cmd.Wait) не дольше timeout;
// false — таймаут (файл на устройстве ещё пишется).
func waitRecDone(done chan struct{}, timeout time.Duration) bool {
	if done == nil {
		return true
	}
	select {
	case <-done:
		return true
	case <-time.After(timeout):
		return false
	}
}

// exeDir возвращает папку с exe приложения либо ".".
func exeDir() string {
	if exe, err := os.Executable(); err == nil {
		return filepath.Dir(exe)
	}
	return "."
}

// SetClipboard копирует текст в буфер обмена устройства через
// cmd clipboard (Android 13+; как SetClipboard в QuickActions.cs).
func (a *App) SetClipboard(serial, text string) string {
	defer guard("SetClipboard")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	out, err := adbShell(serial, actionTimeout,
		"cmd clipboard set-text "+Quote(text))
	if err != nil {
		return "Не поддерживается этой версией Android (нужен Android 13+). " +
			strings.TrimSpace(strings.ReplaceAll(out, "\r", ""))
	}
	return ""
}

// firstField возвращает первое слово строки ("" для пустой).
func firstField(s string) string {
	f := strings.Fields(s)
	if len(f) == 0 {
		return ""
	}
	return f[0]
}

// WmSizeSet меняет разрешение экрана (wm size). Пустой spec — сброс
// (wm size reset; как WmSize в QuickActions.cs). Возвращает вывод adb.
func (a *App) WmSizeSet(serial, spec string) string {
	defer guard("WmSizeSet")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	spec = firstField(spec)
	if spec == "" || spec == "reset" {
		return shellFail(serial, "wm size reset")
	}
	return shellFail(serial, "wm size "+Quote(spec))
}

// WmDensitySet меняет плотность экрана (wm density). Пустой dpi — сброс.
func (a *App) WmDensitySet(serial, dpi string) string {
	defer guard("WmDensitySet")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	dpi = firstField(dpi)
	if dpi == "" || dpi == "reset" {
		return shellFail(serial, "wm density reset")
	}
	return shellFail(serial, "wm density "+Quote(dpi))
}

// FastbootDevices возвращает вывод `fastboot devices` (fastboot.exe рядом
// с приложением, как FastbootDevices в QuickActions.cs).
func (a *App) FastbootDevices() string {
	defer guard("FastbootDevices")()
	exe := filepath.Join(exeDir(), "bin", "platform-tools", "fastboot.exe")
	if _, err := os.Stat(exe); err != nil {
		return "fastboot.exe не найден: положите его в bin\\platform-tools рядом с приложением"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, exe, "devices")
	hideWindow(cmd)
	out, err := cmd.Output()
	if err != nil {
		if ctx.Err() != nil {
			return "Таймаут fastboot"
		}
		if ee, ok := err.(*exec.ExitError); ok && len(ee.Stderr) > 0 {
			return "Ошибка fastboot: " + strings.TrimSpace(string(ee.Stderr))
		}
		return "Ошибка fastboot: " + err.Error()
	}
	return strings.ReplaceAll(string(out), "\r", "")
}

// screenRecAllowedFlags — допустимые флаги screenrecord (Android 12+):
// флаги без значения и префиксы флагов вида "--flag=".
var screenRecAllowedFlags = []string{
	"--size=",
	"--bit-rate=",
	"--max-fps=",
	"--audio-source=",
	"--time-limit=",
	"--bugreport",
	"--verbose",
}

// buildScreenRecArgs разбирает пользовательские аргументы screenrecord:
// каждый токен должен быть флагом из списка (все флаги со значениями —
// только через "="), иначе возвращает nil. --time-limit добавляется
// только если задан явно; без него действует встроенный лимит screenrecord.
func buildScreenRecArgs(args string) []string {
	var out []string
	for _, tok := range strings.Fields(args) {
		ok := false
		for _, f := range screenRecAllowedFlags {
			if strings.HasSuffix(f, "=") {
				if strings.HasPrefix(tok, f) {
					ok = true
					break
				}
			} else if tok == f {
				ok = true
				break
			}
		}
		if !ok {
			return nil
		}
		out = append(out, tok)
	}
	return out
}

// ScreenRecStartEx запускает запись экрана без зеркала с настройками:
// adb shell screenrecord [args] /sdcard/_pc_rec.mp4
// args — только допустимые флаги (--size=, --bit-rate=, --max-fps=,
// --audio-source=, --time-limit=, --bugreport, --verbose), разделённые
// пробелами. Фон, синглтон. Повторный запуск — «Уже запущено».
func (a *App) ScreenRecStartEx(serial, args string) string {
	defer guard("ScreenRecStartEx")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	extra := buildScreenRecArgs(args)
	if extra == nil {
		return "Недопустимые аргументы screenrecord (разрешены: --size=, --bit-rate=, --max-fps=, --audio-source=, --time-limit=, --bugreport, --verbose)"
	}
	screenRecMu.Lock()
	defer screenRecMu.Unlock()
	if screenRecCmd != nil {
		return "Уже запущено"
	}
	cmdArgs := append([]string{"-s", serial, "shell", "screenrecord"}, extra...)
	cmdArgs = append(cmdArgs, "/sdcard/_pc_rec.mp4")
	cmd := exec.Command(adbPath(), cmdArgs...)
	hideWindow(cmd)
	if err := cmd.Start(); err != nil {
		return "Не удалось запустить запись: " + err.Error()
	}
	screenRecCmd = cmd
	screenRecSerial = serial
	done := make(chan struct{})
	screenRecDone = done
	// cmd.Wait вызывается только здесь (горутина-реапер);
	// Stop-путь ждёт через done-канал, без повторного Wait.
	go func() {
		_ = cmd.Wait()
		close(done)
		screenRecMu.Lock()
		if screenRecCmd == cmd {
			screenRecCmd = nil
			screenRecSerial = ""
		}
		if screenRecDone == done {
			screenRecDone = nil
		}
		screenRecMu.Unlock()
	}()
	return ""
}

// ScreenRecStop останавливает запись (SIGINT через pkill -l2, чтобы файл
// сохранился), затем тянет /sdcard/_pc_rec.mp4 в exe_dir/recordings.
// Возвращает путь к файлу или текст ошибки.
func (a *App) ScreenRecStop() string {
	defer guard("ScreenRecStop")()
	screenRecMu.Lock()
	cmd := screenRecCmd
	serial := screenRecSerial
	done := screenRecDone
	screenRecMu.Unlock()
	if cmd == nil {
		return "Запись не запущена"
	}
	// SIGINT на устройстве — чтобы screenrecord корректно закрыл файл.
	// При ошибке синглтон не сбрасываем: фронт может повторить остановку.
	if _, err := adbShell(serial, 15*time.Second, "pkill -l2 screenrecord"); err != nil {
		return "Не удалось остановить запись: " + err.Error()
	}
	screenRecMu.Lock()
	if screenRecCmd == cmd {
		screenRecCmd = nil
		screenRecSerial = ""
		screenRecDone = nil
	}
	screenRecMu.Unlock()
	if !waitRecDone(done, 30*time.Second) {
		return "Файл ещё пишется — запись не завершилась, повторите остановку"
	}
	dst := filepath.Join(exeDir(), "recordings",
		"rec_"+time.Now().Format("20060102_150405")+".mp4")
	if err := os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
		return "Не удалось создать папку recordings: " + err.Error()
	}
	out, err := adbRun(300*time.Second, "-s", serial, "pull",
		"/sdcard/_pc_rec.mp4", dst)
	res := strings.TrimSpace(strings.ReplaceAll(out, "\r", ""))
	// файл на устройстве больше не нужен
	_, _ = adbShell(serial, 15*time.Second, "rm -f /sdcard/_pc_rec.mp4")
	if err != nil {
		if res != "" {
			return res
		}
		return "Не удалось скопировать запись: " + err.Error()
	}
	if _, statErr := os.Stat(dst); statErr != nil {
		return "Запись не сохранилась (файл не создан на устройстве)"
	}
	return dst
}

// OpenAppFolder открывает папку приложения (рядом с exe) в проводнике
func (a *App) OpenAppFolder() string {
	defer guard("OpenAppFolder")()
	if err := exec.Command("explorer", exeDir()).Start(); err != nil {
		return err.Error()
	}
	return ""
}

// ClearAppData очищает временные данные Phonny: screenshots, recordings,
// downloads, apks, logs. Содержимое папок удаляется, сами папки остаются.
func (a *App) ClearAppData() string {
	defer guard("ClearAppData")()
	dirs := []string{"screenshots", "recordings", "downloads", "apks", "logs"}
	var failed []string
	for _, d := range dirs {
		p := filepath.Join(exeDir(), d)
		entries, err := os.ReadDir(p)
		if err != nil {
			continue // папки нет — нечего чистить
		}
		for _, e := range entries {
			if err := os.RemoveAll(filepath.Join(p, e.Name())); err != nil {
				failed = append(failed, d)
				break
			}
		}
	}
	if len(failed) > 0 {
		return "Не удалось очистить: " + strings.Join(failed, ", ")
	}
	return ""
}

// ResetIcons удаляет кэш иконок приложений и сбрасывает кэш в памяти
func (a *App) ResetIcons() string {
	defer guard("ResetIcons")()
	if err := os.RemoveAll(filepath.Join(exeDir(), "icons")); err != nil {
		return err.Error()
	}
	resetIconCachesGo()
	return ""
}