package main

import (
	"context"
	"embed"
	"time"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

type App struct {
	ctx context.Context
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

// shutdown останавливает фоновые синглтоны (logcat, screenrecord,
// gnirehtet) под их мьютексами, чтобы процессы не переживали окно.
func (a *App) shutdown(ctx context.Context) {
	// logcat: kill + wait (логика StopLogcat)
	logcatMu.Lock()
	if logcatCmd != nil {
		cmd := logcatCmd
		logcatCmd = nil
		if logcatStop != nil {
			close(logcatStop)
			logcatStop = nil
		}
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
	}
	logcatMu.Unlock()

	// screenrecord: SIGINT на устройстве (как в ScreenRecStop, без pull),
	// затем kill + wait локального adb shell
	screenRecMu.Lock()
	cmd := screenRecCmd
	serial := screenRecSerial
	done := screenRecDone
	screenRecCmd = nil
	screenRecSerial = ""
	screenRecDone = nil
	screenRecMu.Unlock()
	if cmd != nil {
		_, _ = adbShell(serial, 5*time.Second, "pkill -l2 screenrecord")
		_ = cmd.Process.Kill()
		waitRecDone(done, 5*time.Second)
	}

	// gnirehtet: kill (как в GnirehtetStop)
	gnirehtetMu.Lock()
	if gnirehtetCmd != nil {
		_ = gnirehtetCmd.Process.Kill()
		gnirehtetCmd = nil
	}
	gnirehtetMu.Unlock()
}

func (a *App) Ping() string {
	return "Phonny OK"
}

func main() {
	defer guard("main")
	app := NewApp()
	err := wails.Run(&options.App{
		Title:     "Phonny",
		Width:     1280,
		Height:    840,
		MinWidth:  1024,
		MinHeight: 700,
		Frameless: true,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		OnStartup:  app.startup,
		OnShutdown: app.shutdown,
		Bind: []interface{}{
			app,
		},
		Windows: &windows.Options{
			WebviewIsTransparent: false,
			WindowIsTranslucent:  false,
		},
	})
	if err != nil {
		println("Error:", err.Error())
	}
}
