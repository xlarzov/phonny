package main

import (
	"bufio"
	"os/exec"
	"runtime/debug"
	"sync"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Процессы logcat (синглтон — не более одного запущенного)
var (
	logcatMu   sync.Mutex
	logcatCmd  *exec.Cmd
	logcatStop chan struct{}
)

// StartLogcat запускает поток logcat и шлёт строки в событие "logcat:line"
func (a *App) StartLogcat(serial string) string {
	defer guard("StartLogcat")()
	logcatMu.Lock()
	defer logcatMu.Unlock()
	if logcatCmd != nil {
		return ""
	}
	cmd := exec.Command(adbPath(), "-s", serial, "logcat", "-v", "time")
	hideWindow(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return "Не удалось открыть поток logcat: " + err.Error()
	}
	if err := cmd.Start(); err != nil {
		return "Не удалось запустить logcat: " + err.Error()
	}
	logcatCmd = cmd
	logcatStop = make(chan struct{})

	stop := logcatStop
	go func() {
		defer func() {
			if r := recover(); r != nil {
				logFile("PANIC в горутине logcat: %v\n%s", r, debug.Stack())
				logcatMu.Lock()
				if logcatCmd == cmd {
					logcatCmd = nil
				}
				logcatMu.Unlock()
			}
		}()
		scanner := bufio.NewScanner(stdout)
		scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
		for scanner.Scan() {
			select {
			case <-stop:
				return
			default:
			}
			runtime.EventsEmit(a.ctx, "logcat:line", scanner.Text())
		}
		// процесс завершился сам — сбрасываем синглтон
		_ = cmd.Wait()
		logcatMu.Lock()
		if logcatCmd == cmd {
			logcatCmd = nil
			if logcatStop != nil {
				close(logcatStop)
				logcatStop = nil
			}
		}
		logcatMu.Unlock()
	}()
	return ""
}

// StopLogcat останавливает запущенный logcat
func (a *App) StopLogcat() string {
	defer guard("StopLogcat")()
	logcatMu.Lock()
	defer logcatMu.Unlock()
	if logcatCmd == nil {
		return ""
	}
	cmd := logcatCmd
	logcatCmd = nil
	if logcatStop != nil {
		close(logcatStop)
		logcatStop = nil
	}
	if err := cmd.Process.Kill(); err != nil {
		return "Не удалось остановить logcat: " + err.Error()
	}
	_ = cmd.Wait()
	return ""
}
