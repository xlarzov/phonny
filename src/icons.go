package main

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// iconCache — кэш dataURL иконок приложений (pkg → dataURL).
// Отрицательный результат тоже кэшируется (нет файла → "").
var iconCache sync.Map

// labelsCache — кэш labels.txt (pkg → имя приложения), грузится один раз.
var (
	labelsMu    sync.Mutex
	labelsMap   map[string]string
	labelsReady bool
)

func labelsLoad() map[string]string {
	labelsMu.Lock()
	defer labelsMu.Unlock()
	if labelsReady {
		return labelsMap
	}
	m := make(map[string]string)
	data, err := os.ReadFile(filepath.Join(exeDir(), "icons", "labels.txt"))
	if err == nil {
		for _, line := range strings.Split(string(data), "\n") {
			line = strings.TrimRight(line, "\r")
			pkg, name, ok := strings.Cut(line, "\t")
			if !ok || pkg == "" {
				continue
			}
			m[pkg] = strings.TrimSpace(name)
		}
	}
	labelsMap = m
	labelsReady = true
	return labelsMap
}

// resetIconCachesGo очищает кэши иконок и названий: iconCache полностью
// (включая закэшированные отрицательные результаты), labels — под локом.
// Вызывается после повторного экспорта иконок, чтобы новые PNG/labels.txt
// подхватились без перезапуска приложения.
func resetIconCachesGo() {
	iconCache.Range(func(key, _ any) bool {
		iconCache.Delete(key)
		return true
	})
	labelsMu.Lock()
	labelsMap = nil
	labelsReady = false
	labelsMu.Unlock()
}

// AppIcon возвращает dataURL PNG-иконки приложения из exe_dir/icons/<pkg>.png
// или "" (в т.ч. при отрицательном результате — он тоже кэшируется).
func (a *App) AppIcon(pkg string) string {
	defer guard("AppIcon")()
	if pkg == "" {
		return ""
	}
	if v, ok := iconCache.Load(pkg); ok {
		s, _ := v.(string)
		return s
	}
	dataURL := ""
	if data, err := os.ReadFile(filepath.Join(exeDir(), "icons", pkg+".png")); err == nil && len(data) > 0 {
		dataURL = "data:image/png;base64," + base64.StdEncoding.EncodeToString(data)
	}
	iconCache.Store(pkg, dataURL)
	return dataURL
}

// AppLabel возвращает человекочитаемое имя приложения из labels.txt
// или "" если пакета там нет.
func (a *App) AppLabel(pkg string) string {
	defer guard("AppLabel")()
	if pkg == "" {
		return ""
	}
	return labelsLoad()[pkg]
}
