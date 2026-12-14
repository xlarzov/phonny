package main

import (
	"fmt"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// remoteBase возвращает последнее имя пути ("/sdcard/DCIM" -> "DCIM")
func remoteBase(p string) string {
	p = strings.TrimSuffix(p, "/")
	if i := strings.LastIndexByte(p, '/'); i >= 0 {
		return p[i+1:]
	}
	return p
}

// sdcardPath валидирует путь на устройстве: path.Clean + строгий префикс
// "/sdcard/" (сам "/sdcard" не проходит) и запрет ".." после очистки.
// Возвращает очищенный путь или "" и текст ошибки.
func sdcardPath(sdPath string) (string, string) {
	if strings.TrimSpace(sdPath) == "" {
		return "", "Отказано: пустой путь"
	}
	clean := path.Clean(sdPath)
	if !strings.HasPrefix(clean, "/sdcard/") {
		return "", "Отказано: разрешены только пути внутри /sdcard"
	}
	for _, part := range strings.Split(clean, "/") {
		if part == ".." {
			return "", "Отказано: путь не должен содержать «..»"
		}
	}
	return clean, ""
}

// safeRemoteName извлекает безопасное имя файла из последнего сегмента
// удалённого пути: убирает '\\', отбрасывает ".." и пустые имена.
func safeRemoteName(p string) (string, bool) {
	name := remoteBase(strings.ReplaceAll(p, "\\", "/"))
	if name == "" || name == "." || name == ".." {
		return "", false
	}
	return name, true
}

// fmtSizeBytes выводит размер в Б/КБ/МБ/ГБ с одним знаком после запятой
func fmtSizeBytes(b int64) string {
	switch {
	case b >= 1<<30:
		return strconv.FormatFloat(float64(b)/(1<<30), 'f', 1, 64) + " ГБ"
	case b >= 1<<20:
		return strconv.FormatFloat(float64(b)/(1<<20), 'f', 1, 64) + " МБ"
	case b >= 1<<10:
		return strconv.FormatFloat(float64(b)/(1<<10), 'f', 1, 64) + " КБ"
	default:
		return strconv.FormatInt(b, 10) + " Б"
	}
}

// fmtSizeKb — то же для значения в килобайтах (из du -sk)
func fmtSizeKb(kb int64) string {
	return fmtSizeBytes(kb * 1024)
}

// Ленивые размеры папок: du -sk по каждой подпапке может занимать минуты,
// поэтому FsList не ждёт его, а отдаёт кэшированный размер (или "" —
// «пока неизвестно») и запускает фоновый du. Размер появится при
// следующем обновлении списка.
var (
	dirSizeMu       sync.Mutex
	dirSizeCache    = map[string]string{} // serial|path -> "1.2 МБ"
	dirSizeInFlight = map[string]bool{}   // serial|path -> du уже запущен
)

func dirSizeKey(serial, dir string) string { return serial + "|" + dir }

// cachedDirSize возвращает кэшированный размер папки; "" — пока неизвестен
func cachedDirSize(serial, dir string) string {
	dirSizeMu.Lock()
	defer dirSizeMu.Unlock()
	return dirSizeCache[dirSizeKey(serial, dir)]
}

// scheduleDirSize запускает фоновый `du -sk` для папки — не более одного
// на путь (повторные вызовы, пока du идёт, не создают дубликаты)
func scheduleDirSize(serial, dir string) {
	key := dirSizeKey(serial, dir)
	dirSizeMu.Lock()
	if dirSizeInFlight[key] {
		dirSizeMu.Unlock()
		return
	}
	dirSizeInFlight[key] = true
	dirSizeMu.Unlock()
	go func() {
		defer func() {
			dirSizeMu.Lock()
			delete(dirSizeInFlight, key)
			dirSizeMu.Unlock()
		}()
		out, err := adbShell(serial, 120*time.Second, "du -sk "+Quote(dir))
		if err != nil {
			return // не кэшируем неудачу — попробуем при следующем обновлении
		}
		for _, raw := range strings.Split(out, "\n") {
			line := strings.TrimSpace(strings.TrimRight(raw, "\r"))
			if line == "" {
				continue
			}
			if i := strings.IndexByte(line, '\t'); i > 0 {
				if kb, err := strconv.ParseInt(strings.TrimSpace(line[:i]), 10, 64); err == nil {
					dirSizeMu.Lock()
					dirSizeCache[key] = fmtSizeKb(kb)
					dirSizeMu.Unlock()
					return
				}
			}
		}
	}()
}

// FsList возвращает содержимое папки: name, type ("dir"/"file"), size
func (a *App) FsList(serial, path string) []map[string]string {
	defer guard("FsList")()
	result := []map[string]string{}
	if strings.TrimSpace(serial) == "" || strings.TrimSpace(path) == "" {
		return result
	}
	out, err := adbShell(serial, 30*time.Second, "ls -A -p "+Quote(path))
	if err != nil {
		return result
	}
	seen := map[string]bool{}
	for _, raw := range strings.Split(out, "\n") {
		line := strings.TrimSpace(strings.TrimRight(raw, "\r"))
		if line == "" {
			continue
		}
		typ := "file"
		name := line
		if strings.HasSuffix(name, "/") {
			typ = "dir"
			name = strings.TrimSuffix(name, "/")
		}
		if name == "" || name == "." || name == ".." || seen[name] {
			continue
		}
		seen[name] = true
		result = append(result, map[string]string{
			"name": name,
			"type": typ,
			"size": "",
		})
	}

	// Размеры: файлы — через stat (быстро, как раньше); папки — лениво:
	// кэшированный размер или "" + фоновый du (см. scheduleDirSize).
	statOut, _ := adbShell(serial, 60*time.Second,
		"find "+Quote(path)+" -maxdepth 1 -type f -exec stat -c \"%n %s\" {} + 2>/dev/null")
	fileSizes := map[string]string{}
	for _, raw := range strings.Split(statOut, "\n") {
		line := strings.TrimSpace(strings.TrimRight(raw, "\r"))
		if line == "" {
			continue
		}
		// строка stat: "<path> <size>"
		if i := strings.LastIndexByte(line, ' '); i > 0 {
			if sz, err := strconv.ParseInt(strings.TrimSpace(line[i+1:]), 10, 64); err == nil {
				fileSizes[remoteBase(line[:i])] = fmtSizeBytes(sz)
			}
		}
	}
	base := strings.TrimSuffix(path, "/")
	for _, item := range result {
		if item["type"] == "dir" {
			full := base + "/" + item["name"]
			item["size"] = cachedDirSize(serial, full)
			if item["size"] == "" {
				scheduleDirSize(serial, full)
			}
		} else {
			item["size"] = fileSizes[item["name"]]
		}
	}

	sort.SliceStable(result, func(i, j int) bool {
		di := result[i]["type"] == "dir"
		dj := result[j]["type"] == "dir"
		if di != dj {
			return di
		}
		return result[i]["name"] < result[j]["name"]
	})
	return result
}

// FsMkdir создаёт папку внутри path; "" — успех
func (a *App) FsMkdir(serial, path, name string) string {
	defer guard("FsMkdir")()
	name = strings.TrimSpace(name)
	if name == "" {
		return "Введите имя папки"
	}
	if strings.Contains(name, "/") {
		return "Имя папки не должно содержать «/»"
	}
	if _, err := adbShell(serial, 20*time.Second, "mkdir "+Quote(path+"/"+name)); err != nil {
		return err.Error()
	}
	return ""
}

// FsDelete удаляет файл/папку; разрешено только внутри /sdcard
func (a *App) FsDelete(serial, path string) string {
	defer guard("FsDelete")()
	clean, errStr := sdcardPath(path)
	if errStr != "" {
		return errStr
	}
	if _, err := adbShell(serial, 60*time.Second, "rm -rf "+Quote(clean)); err != nil {
		return err.Error()
	}
	return ""
}

// FsDeleteMany удаляет несколько путей внутри /sdcard (по одному rm с Quote).
// Возвращает "" при полном успехе, иначе "удалено X из N: <первая ошибка>".
func (a *App) FsDeleteMany(serial string, paths []string) string {
	defer guard("FsDeleteMany")()
	if strings.TrimSpace(serial) == "" {
		return "Отказано: не выбрано устройство"
	}
	if len(paths) == 0 {
		return "Список путей пуст"
	}
	deleted := 0
	firstErr := ""
	for _, p := range paths {
		clean, errStr := sdcardPath(p)
		if errStr != "" {
			if firstErr == "" {
				firstErr = fmt.Sprintf("%s: %s", remoteBase(p), errStr)
			}
			continue
		}
		if _, err := adbShell(serial, 60*time.Second, "rm -rf "+Quote(clean)); err != nil {
			if firstErr == "" {
				firstErr = fmt.Sprintf("%s: %s", remoteBase(clean), err.Error())
			}
			continue
		}
		deleted++
	}
	if firstErr != "" {
		return fmt.Sprintf("удалено %d из %d: %s", deleted, len(paths), firstErr)
	}
	return ""
}

// FsRename переименовывает oldPath в newName (в той же папке); только /sdcard
func (a *App) FsRename(serial, oldPath, newName string) string {
	defer guard("FsRename")()
	clean, errStr := sdcardPath(oldPath)
	if errStr != "" {
		return errStr
	}
	newName = strings.TrimSpace(newName)
	if newName == "" {
		return "Введите новое имя"
	}
	if strings.Contains(newName, "/") {
		return "Имя не должно содержать «/»"
	}
	newPath := clean + "/" + newName
	if _, err := adbShell(serial, 60*time.Second, "mv "+Quote(clean)+" "+Quote(newPath)); err != nil {
		return err.Error()
	}
	return ""
}

// FsPull скачивает remotePath с устройства в exe_dir/downloads
func (a *App) FsPull(serial, remotePath string) string {
	defer guard("FsPull")()
	exe, err := os.Executable()
	if err != nil {
		return "Не удалось определить папку приложения: " + err.Error()
	}
	dir := filepath.Join(filepath.Dir(exe), "downloads")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "Не удалось создать папку downloads: " + err.Error()
	}
	name, ok := safeRemoteName(remotePath)
	if !ok {
		return "Отказано: некорректное имя файла: " + remotePath
	}
	local := filepath.Join(dir, name)
	if _, err := adbRun(10*time.Minute, "-s", serial, "pull", remotePath, local); err != nil {
		return "Не удалось скачать: " + err.Error()
	}
	return local
}

// FsPush открывает диалог выбора файла и отправляет его в remoteDir на устройстве
func (a *App) FsPush(serial, remoteDir string) string {
	defer guard("FsPush")()
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Выберите файл",
	})
	if err != nil {
		return "Ошибка диалога выбора файла: " + err.Error()
	}
	if path == "" {
		return ""
	}
	if _, err := adbRun(10*time.Minute, "-s", serial, "push", path, remoteDir); err != nil {
		return "Не удалось загрузить: " + err.Error()
	}
	return path
}

// FsStorage возвращает занятое место на /sdcard (или /data, если /sdcard недоступен).
// Ключи: total, used, free, percent; что не распарсилось — "—".
func (a *App) FsStorage(serial string) map[string]string {
	defer guard("FsStorage")()
	res := map[string]string{
		"total":   "—",
		"used":    "—",
		"free":    "—",
		"percent": "—",
	}
	if strings.TrimSpace(serial) == "" {
		return res
	}
	out, err := adbShell(serial, 15*time.Second, "df -h /sdcard | tail -1")
	if err != nil || strings.TrimSpace(out) == "" {
		out, err = adbShell(serial, 15*time.Second, "df -h /data | tail -1")
		if err != nil {
			return res
		}
	}
	// df: <fs> <size> <used> <avail> <use%> [mount]
	fields := strings.Fields(strings.TrimSpace(strings.TrimRight(out, "\r")))
	if len(fields) < 5 || !strings.Contains(fields[4], "%") {
		return res
	}
	res["total"] = fields[1]
	res["used"] = fields[2]
	res["free"] = fields[3]
	if p, err := strconv.Atoi(strings.TrimSuffix(fields[4], "%")); err == nil {
		res["percent"] = strconv.Itoa(p)
	}
	return res
}

// FsOpenFolder открывает папку downloads в проводнике
func (a *App) FsOpenFolder() string {
	defer guard("FsOpenFolder")()
	exe, err := os.Executable()
	if err != nil {
		return "Не удалось определить папку приложения: " + err.Error()
	}
	dir := filepath.Join(filepath.Dir(exe), "downloads")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "Не удалось создать папку downloads: " + err.Error()
	}
	if err := exec.Command("explorer", dir).Start(); err != nil {
		return "Не удалось открыть проводник: " + err.Error()
	}
	return ""
}
