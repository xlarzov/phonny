package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// adbPath возвращает путь к adb.exe рядом с приложением либо "adb" из PATH
func adbPath() string {
	if exe, err := os.Executable(); err == nil {
		p := filepath.Join(filepath.Dir(exe), "bin", "platform-tools", "adb.exe")
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return "adb"
}

// adbRun выполняет adb с таймаутом, возвращает stdout
func adbRun(timeout time.Duration, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, adbPath(), args...)
	hideWindow(cmd)
	out, err := cmd.Output()
	if err != nil {
		// пытаемся вытащить stderr для понятной ошибки
		if ee, ok := err.(*exec.ExitError); ok && len(ee.Stderr) > 0 {
			return string(out), fmt.Errorf("%s: %s", err.Error(), strings.TrimSpace(string(ee.Stderr)))
		}
		if ctx.Err() == context.DeadlineExceeded {
			return string(out), fmt.Errorf("таймаут команды")
		}
		return string(out), err
	}
	return string(out), nil
}

// adbShell выполняет shell-команду на устройстве
func adbShell(serial string, timeout time.Duration, cmd string) (string, error) {
	return adbRun(timeout, "-s", serial, "shell", cmd)
}

// Quote экранирует строку для adb shell (как в Adb.cs)
func Quote(s string) string {
	var sb strings.Builder
	back := 0
	sb.WriteByte('"')
	for _, c := range s {
		switch c {
		case '$', '`':
			sb.WriteString("\\")
			sb.WriteRune(c)
		case '\\':
			back++
		case '"':
			sb.WriteString(strings.Repeat("\\", back*2+1))
			back = 0
			sb.WriteByte('"')
		default:
			if back > 0 {
				sb.WriteString(strings.Repeat("\\", back))
				back = 0
			}
			sb.WriteRune(c)
		}
	}
	if back > 0 {
		sb.WriteString(strings.Repeat("\\", back*2))
	}
	sb.WriteByte('"')
	return sb.String()
}

// Devices возвращает список устройств: serial, state, model
func (a *App) Devices() []map[string]string {
	defer guard("Devices")()
	result := []map[string]string{}
	out, err := adbRun(20*time.Second, "devices", "-l")
	if err != nil {
		return result
	}
	for _, raw := range strings.Split(out, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "List of devices") {
			continue
		}
		parts := strings.Fields(line)
		if len(parts) < 2 {
			continue
		}
		state := parts[1]
		switch state {
		case "device", "offline", "unauthorized", "recovery", "sideload":
		default:
			continue
		}
		model := ""
		for _, p := range parts[2:] {
			if strings.HasPrefix(p, "model:") {
				model = strings.TrimPrefix(p, "model:")
				break
			}
		}
		result = append(result, map[string]string{
			"serial": parts[0],
			"state":  state,
			"model":  model,
		})
	}
	return result
}
