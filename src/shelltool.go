package main

import (
	"strings"
	"time"
)

// Shell выполняет произвольную команду на устройстве, возвращает stdout+stderr
func (a *App) Shell(serial string, cmd string) string {
	defer guard("Shell")()
	out, err := adbShell(serial, 60*time.Second, cmd)
	res := strings.ReplaceAll(out, "\r", "")
	if err != nil {
		res += "\n" + strings.ReplaceAll(err.Error(), "\r", "")
	}
	return res
}
