package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// ScrcpyAvailable сообщает, найден ли scrcpy.exe рядом с приложением.
func (a *App) ScrcpyAvailable() bool {
	defer guard("ScrcpyAvailable")()
	return scrcpyPath() != ""
}

// ScrcpyLaunchEx — тонкая обёртка над ScrcpyLaunch для вкладки Scrcpy.
func (a *App) ScrcpyLaunchEx(serial, args string) string {
	defer guard("ScrcpyLaunchEx")()
	return a.ScrcpyLaunch(serial, args)
}

// scrcpyRecordDir возвращает папку exe_dir/recordings, создавая её при необходимости.
func scrcpyRecordDir() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", fmt.Errorf("не удалось определить папку приложения: %w", err)
	}
	dir := filepath.Join(filepath.Dir(exe), "recordings")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", fmt.Errorf("не удалось создать папку recordings: %w", err)
	}
	return dir, nil
}

// ScrcpyRecord запускает scrcpy с записью в файл: --record=<path>.
// Если path пуст — имя файла генерируется из timestamp внутри recordings.
// Возвращает относительный путь "recordings\\имя" при успехе или текст ошибки.
func (a *App) ScrcpyRecord(serial, path, args string) string {
	defer guard("ScrcpyRecord")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	scx := scrcpyPath()
	if scx == "" {
		return "scrcpy не найден: положите scrcpy.exe в bin\\scrcpy рядом с приложением"
	}
	dir, err := scrcpyRecordDir()
	if err != nil {
		return err.Error()
	}
	recPath := strings.TrimSpace(path)
	if recPath == "" {
		recPath = filepath.Join(dir, "rec_"+time.Now().Format("20060102_150405")+".mp4")
	} else if !filepath.IsAbs(recPath) {
		recPath = filepath.Join(dir, recPath)
	}
	cmdArgs := []string{"-s", serial, "--record=" + recPath}
	cmdArgs = append(cmdArgs, strings.Fields(args)...)
	cmd := exec.Command(scx, cmdArgs...)
	hideWindow(cmd)
	if err := cmd.Start(); err != nil {
		return "Не удалось запустить запись scrcpy: " + err.Error()
	}
	return "recordings\\" + filepath.Base(recPath)
}

// scrcpyListDisplaysLine разбирает строку вида
// "[0] 1080x2400 (id=0)", "0: 1080x2400 id 0" и т.п.
var scrcpyListDisplaysLine = regexp.MustCompile(`\[?(\d+)\]?\s*[:=\]]?\s*.*?(\d+)\s*[xX×]\s*(\d+)`)
var scrcpyListDisplaysID = regexp.MustCompile(`id[=\s:]+(\d+)`)

// ScrcpyListDisplays запускает scrcpy --list-displays для устройства и
// возвращает список дисплеев: [{"index":"0","size":"1080x2400","id":"0"}].
// При любой ошибке возвращает пустой список (не фатально — на фронте
// остаётся ручной ввод номера дисплея).
func (a *App) ScrcpyListDisplays(serial string) []map[string]string {
	defer guard("ScrcpyListDisplays")()
	out := []map[string]string{}
	serial = strings.TrimSpace(serial)
	if serial == "" {
		return out
	}
	scx := scrcpyPath()
	if scx == "" {
		return out
	}
	cmd := exec.Command(scx, "-s", serial, "--list-displays")
	hideWindow(cmd)
	type result struct {
		out []byte
		err error
	}
	done := make(chan result, 1)
	go func() {
		o, e := cmd.Output()
		done <- result{o, e}
	}()
	var res result
	select {
	case res = <-done:
	case <-time.After(15 * time.Second):
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		return out
	}
	if res.err != nil || len(res.out) == 0 {
		return out
	}
	for _, line := range strings.Split(strings.ReplaceAll(string(res.out), "\r", ""), "\n") {
		line = strings.TrimSpace(line)
		m := scrcpyListDisplaysLine.FindStringSubmatch(line)
		if m == nil {
			continue
		}
		index := m[1]
		size := m[2] + "x" + m[3]
		id := index
		if im := scrcpyListDisplaysID.FindStringSubmatch(line); im != nil {
			id = im[1]
		}
		out = append(out, map[string]string{"index": index, "size": size, "id": id})
	}
	return out
}

// OpenRecordings открывает папку recordings в проводнике.
func (a *App) OpenRecordings() string {
	defer guard("OpenRecordings")()
	dir, err := scrcpyRecordDir()
	if err != nil {
		return err.Error()
	}
	if err := exec.Command("explorer", dir).Start(); err != nil {
		return "Не удалось открыть проводник: " + err.Error()
	}
	return ""
}
