package main

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime/debug"
	"time"
)

// logFile пишет строку в phonny.log рядом с exe (с меткой времени)
func logFile(format string, args ...interface{}) {
	dir := "."
	if exe, err := os.Executable(); err == nil {
		dir = filepath.Dir(exe)
	}
	f, err := os.OpenFile(filepath.Join(dir, "phonny.log"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0644)
	if err != nil {
		return
	}
	defer f.Close()
	msg := fmt.Sprintf(format, args...)
	fmt.Fprintf(f, "%s %s\n", time.Now().Format("2006-01-02 15:04:05"), msg)
}

// guard оборачивает вызовы методов App: паника не убивает процесс,
// а пишется в phonny.log со стеком. Использование: defer guard("Name")()
func guard(name string) func() {
	return func() {
		if r := recover(); r != nil {
			logFile("PANIC в %s: %v\n%s", name, r, debug.Stack())
		}
	}
}
