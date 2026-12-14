package main

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// apkFilterFlags — значения pm list packages для фильтров вкладки «Приложения»
// (аналог Filters в AppControl.cs).
var apkFilterFlags = map[string]string{
	"user":     "-3",
	"system":   "-s",
	"all":      "",
	"disabled": "-d",
}

// pkgNameRe — допустимые имена пакетов (защита от инъекции в пути/команды)
var pkgNameRe = regexp.MustCompile(`^[A-Za-z0-9._]+$`)

// ApkList возвращает список пакетов по фильтру (аналог Load в AppControl.cs).
// filter: "user" | "system" | "all" | "disabled".
// Отключённость определяется вторым списком из того же adb shell
// (`pm list packages -d` после маркера __PC_DIS__).
// Каждый элемент: {"name": pkg, "disabled": "0"|"1", "label": имя или ""}.
func (a *App) ApkList(serial, filter string) []map[string]string {
	defer guard("ApkList")()
	result := []map[string]string{}
	if serial == "" {
		return result
	}
	flag, ok := apkFilterFlags[filter]
	if !ok {
		flag = "-3"
	}
	out, err := adbShell(serial, 90*time.Second,
		"pm list packages "+flag+" --user 0; echo __PC_DIS__; pm list packages -d --user 0")
	if err != nil && strings.TrimSpace(out) == "" {
		return result
	}
	// Человекочитаемые имена приложений из labels.txt (хелпер из icons.go).
	labels := labelsLoad()
	var pkgs []string
	disabled := map[string]bool{}
	seenDis := false
	for _, raw := range strings.Split(out, "\n") {
		line := strings.TrimSpace(strings.ReplaceAll(raw, "\r", ""))
		if line == "__PC_DIS__" {
			seenDis = true
			continue
		}
		if line == "" || strings.HasPrefix(line, "Error") {
			continue
		}
		if !strings.HasPrefix(line, "package:") {
			continue
		}
		pkg := strings.TrimPrefix(line, "package:")
		if pkg == "" {
			continue
		}
		if seenDis {
			// Список отключённых пакетов — чтобы пометить их бейджем
			// (GetDisabled в AppControl.cs).
			disabled[pkg] = true
			continue
		}
		pkgs = append(pkgs, pkg)
	}
	for _, pkg := range pkgs {
		dis := "0"
		if filter == "disabled" || disabled[pkg] {
			dis = "1"
		}
		result = append(result, map[string]string{
			"name":     pkg,
			"disabled": dis,
			"label":    labels[pkg],
		})
	}
	return result
}

// apkAction выполняет shell-команду над пакетом и возвращает ""
// при успехе либо текст ошибки/вывод adb. Признак неудачи — как в
// RunAction в AppControl.cs: вывод содержит "failure" или "not found".
func (a *App) apkAction(serial, shellCmd string) string {
	out, err := adbShell(serial, 60*time.Second, shellCmd)
	msg := strings.TrimSpace(strings.ReplaceAll(out, "\r", ""))
	if err != nil {
		if msg != "" {
			return msg
		}
		return err.Error()
	}
	lower := strings.ToLower(msg)
	if strings.Contains(lower, "failure") || strings.Contains(lower, "not found") {
		return msg
	}
	return ""
}

// ApkLaunch запускает приложение через monkey (аналог AcStart).
func (a *App) ApkLaunch(serial, pkg string) string {
	defer guard("ApkLaunch")()
	if serial == "" || pkg == "" {
		return "Не выбрано устройство или пакет"
	}
	return a.apkAction(serial,
		"monkey -p "+Quote(pkg)+" -c android.intent.category.LAUNCHER 1")
}

// ApkStop принудительно останавливает приложение (аналог AcStop).
func (a *App) ApkStop(serial, pkg string) string {
	defer guard("ApkStop")()
	if serial == "" || pkg == "" {
		return "Не выбрано устройство или пакет"
	}
	return a.apkAction(serial, "am force-stop "+Quote(pkg))
}

// ApkDisable замораживает приложение (аналог AcDisable).
func (a *App) ApkDisable(serial, pkg string) string {
	defer guard("ApkDisable")()
	if serial == "" || pkg == "" {
		return "Не выбрано устройство или пакет"
	}
	return a.apkAction(serial, "pm disable-user --user 0 "+Quote(pkg))
}

// ApkEnable размораживает приложение (аналог AcEnable).
func (a *App) ApkEnable(serial, pkg string) string {
	defer guard("ApkEnable")()
	if serial == "" || pkg == "" {
		return "Не выбрано устройство или пакет"
	}
	return a.apkAction(serial, "pm enable "+Quote(pkg))
}

// ApkClear очищает данные приложения (аналог AcClear).
func (a *App) ApkClear(serial, pkg string) string {
	defer guard("ApkClear")()
	if serial == "" || pkg == "" {
		return "Не выбрано устройство или пакет"
	}
	return a.apkAction(serial, "pm clear "+Quote(pkg))
}

// ApkUninstall удаляет приложение для текущего пользователя (аналог AcUninstall).
func (a *App) ApkUninstall(serial, pkg string) string {
	defer guard("ApkUninstall")()
	if serial == "" || pkg == "" {
		return "Не выбрано устройство или пакет"
	}
	return a.apkAction(serial, "pm uninstall --user 0 "+Quote(pkg))
}

// ApkInstall открывает диалог выбора .apk и устанавливает его
// (adb install -r). Возвращает вывод adb.
func (a *App) ApkInstall(serial string) string {
	defer guard("ApkInstall")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Выберите APK для установки",
		Filters: []runtime.FileFilter{
			{DisplayName: "Приложение Android (*.apk)", Pattern: "*.apk"},
		},
	})
	if err != nil {
		return "Ошибка диалога выбора файла: " + err.Error()
	}
	if path == "" {
		return ""
	}
	out, err := adbRun(180*time.Second, "-s", serial, "install", "-r", path)
	res := strings.TrimSpace(strings.ReplaceAll(out, "\r", ""))
	if err != nil {
		if res != "" {
			return res
		}
		return err.Error()
	}
	return res
}

// ApkPermissions возвращает грубый список разрешений пакета из вывода
// `dumpsys package <pkg>`: каждое android.permission.* с granted=true/false
// (для runtime-секций), плюс сам блок Requested permissions (granted="").
// Каждый элемент: {"name": perm, "granted": "1"|"0"|""}.
func (a *App) ApkPermissions(serial, pkg string) []map[string]string {
	defer guard("ApkPermissions")()
	result := []map[string]string{}
	if serial == "" || pkg == "" {
		return result
	}
	out, err := adbShell(serial, 60*time.Second, "dumpsys package "+Quote(pkg))
	if err != nil && strings.TrimSpace(out) == "" {
		return result
	}
	inRequested := false
	seen := map[string]bool{}
	add := func(name, granted string) {
		if name == "" || seen[name] {
			return
		}
		seen[name] = true
		result = append(result, map[string]string{
			"name":    name,
			"granted": granted,
		})
	}
	for _, raw := range strings.Split(out, "\n") {
		line := strings.TrimSpace(strings.ReplaceAll(raw, "\r", ""))
		if line == "" {
			inRequested = false
			continue
		}
		// Секции dumpsys без отступа — блок Requested permissions кончился.
		if !strings.HasPrefix(raw, " ") && !strings.HasPrefix(raw, "\t") {
			inRequested = false
		}
		if strings.HasPrefix(line, "Requested permissions:") {
			inRequested = true
			continue
		}
		idx := strings.Index(line, "android.permission.")
		if idx < 0 {
			continue
		}
		perm := line[idx:]
		if j := strings.IndexAny(perm, " :\t"); j >= 0 {
			perm = perm[:j]
		}
		if strings.Contains(line, "granted=true") {
			add(perm, "1")
			continue
		}
		if strings.Contains(line, "granted=false") {
			add(perm, "0")
			continue
		}
		if inRequested {
			add(perm, "")
		}
	}
	return result
}

// ApkGrant выдаёт разрешение: pm grant <pkg> <perm>.
func (a *App) ApkGrant(serial, pkg, perm string) string {
	defer guard("ApkGrant")()
	if serial == "" || pkg == "" || perm == "" {
		return "Не выбрано устройство, пакет или разрешение"
	}
	return a.apkAction(serial, "pm grant "+Quote(pkg)+" "+Quote(perm))
}

// ApkRevoke отзывает разрешение: pm revoke <pkg> <perm>.
func (a *App) ApkRevoke(serial, pkg, perm string) string {
	defer guard("ApkRevoke")()
	if serial == "" || pkg == "" || perm == "" {
		return "Не выбрано устройство, пакет или разрешение"
	}
	return a.apkAction(serial, "pm revoke "+Quote(pkg)+" "+Quote(perm))
}

// ApkExtract извлекает APK приложения: pm path <pkg> (первая строка
// package:/path/base.apk) → adb pull в exe_dir/apks/<pkg>.apk.
// Возвращает путь к файлу или текст ошибки.
func (a *App) ApkExtract(serial, pkg string) string {
	defer guard("ApkExtract")()
	if serial == "" || pkg == "" {
		return "Устройство или пакет не выбраны"
	}
	if !pkgNameRe.MatchString(pkg) {
		return "Недопустимое имя пакета: " + pkg
	}
	out, err := adbShell(serial, 30*time.Second, "pm path "+Quote(pkg))
	lines := strings.Split(strings.ReplaceAll(out, "\r", ""), "\n")
	var apkPath string
	for _, raw := range lines {
		line := strings.TrimSpace(raw)
		if strings.HasPrefix(line, "package:") {
			apkPath = strings.TrimPrefix(line, "package:")
			break
		}
	}
	if apkPath == "" {
		if err != nil {
			return "Не удалось получить путь APK: " + err.Error()
		}
		return "Не удалось получить путь APK: " + strings.TrimSpace(out)
	}
	dst := filepath.Join(exeDir(), "apks", pkg+".apk")
	if err := os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
		return "Не удалось создать папку apks: " + err.Error()
	}
	pullOut, err := adbRun(300*time.Second, "-s", serial, "pull", apkPath, dst)
	res := strings.TrimSpace(strings.ReplaceAll(pullOut, "\r", ""))
	if err != nil {
		if res != "" {
			return res
		}
		return err.Error()
	}
	if _, statErr := os.Stat(dst); statErr != nil {
		return "Не удалось извлечь APK: файл не создан"
	}
	return dst
}

// iconExportPkg — пакет хелпер-APK экспорта иконок (как в AppControl.cs).
const iconExportPkg = "com.phonecontrol.iconexport"

// iconsProgress шлёт пошаговый статус экспорта иконок во фронт
// (событие "icons:progress").
func (a *App) iconsProgress(msg string) {
	if a == nil || a.ctx == nil {
		return
	}
	runtime.EventsEmit(a.ctx, "icons:progress", msg)
}

// copyDir копирует дерево каталогов (фолбэк, когда rename между дисками
// или каталог занят).
func copyDir(src, dst string) error {
	return filepath.WalkDir(src, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		target := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(target, 0755)
		}
		data, err := os.Open(path)
		if err != nil {
			return err
		}
		defer data.Close()
		out, err := os.Create(target)
		if err != nil {
			return err
		}
		if _, err := io.Copy(out, data); err != nil {
			out.Close()
			return err
		}
		return out.Close()
	})
}

// IconsExport экспортирует иконки и названия приложений (как ExportIcons
// в AppControl.cs): ставит bin/iconexport.apk при необходимости, выдаёт
// разрешения, запускает .IconExport, ждёт labels.txt, тянет /sdcard/PCIcons
// в exe_dir/icons и чистит за собой. Возвращает "ok" или текст ошибки.
// Статус каждого шага уходит во фронт событием "icons:progress".
func (a *App) IconsExport(serial string) string {
	defer guard("IconsExport")()
	if serial == "" {
		return "Устройство не выбрано"
	}
	apk := filepath.Join(exeDir(), "bin", "iconexport.apk")
	installed := false
	a.iconsProgress("Проверяю, установлен ли хелпер на телефоне...")
	if out, _ := adbShell(serial, 30*time.Second,
		"pm list packages "+iconExportPkg); strings.Contains(out, iconExportPkg) {
		installed = true
	}
	if !installed {
		if _, err := os.Stat(apk); err != nil {
			return "Не найден bin\\iconexport.apk рядом с приложением"
		}
		a.iconsProgress("Устанавливаю хелпер-приложение на телефон...")
		if _, err := adbRun(120*time.Second, "-s", serial,
			"install", "-r", apk); err != nil {
			return "Не удалось установить iconexport.apk: " + err.Error()
		}
	}
	a.iconsProgress("Выдаю разрешения хелперу...")
	if err := a.ApkGrant(serial, iconExportPkg,
		"android.permission.WRITE_EXTERNAL_STORAGE"); err != "" {
		logFile("IconsExport: pm grant WRITE: %s", err)
	}
	if err := a.ApkGrant(serial, iconExportPkg,
		"android.permission.READ_EXTERNAL_STORAGE"); err != "" {
		logFile("IconsExport: pm grant READ: %s", err)
	}
	_, _ = adbShell(serial, 15*time.Second, "rm -rf /sdcard/PCIcons")
	a.iconsProgress("Собираю иконки на телефоне (до ~1.5 минут)...")
	if err := a.apkAction(serial,
		"am start -n "+iconExportPkg+"/.IconExport"); err != "" {
		return "Не удалось запустить хелпер: " + err
	}
	// Ждём, пока хелпер допишет labels.txt (как в AppControl.cs: до 60×1.5 c).
	done := false
	for i := 0; i < 60; i++ {
		time.Sleep(1500 * time.Millisecond)
		out, _ := adbShell(serial, 15*time.Second,
			"test -f /sdcard/PCIcons/labels.txt && echo OK")
		if strings.TrimSpace(strings.ReplaceAll(out, "\r", "")) == "OK" {
			done = true
			break
		}
	}
	if !done {
		_, _ = adbRun(30*time.Second, "-s", serial, "uninstall", iconExportPkg)
		return "Иконки: телефон не ответил, попробуй ещё раз"
	}
	// Тянем во ВРЕМЕННЫЙ несуществующий каталог (как в AppControl.cs):
	// adb pull каталога в СУЩЕСТВУЮЩий приёмник создаёт вложенную папку
	// (icons/PCIcons/*), из-за чего labels.txt и PNG оказывались не там,
	// где их ищут AppIconsReady/AppIcon.
	a.iconsProgress("Копирую иконки на компьютер...")
	tmp := filepath.Join(os.TempDir(), "pc_icons_pull")
	if err := os.RemoveAll(tmp); err != nil {
		logFile("IconsExport: не удалось удалить временный каталог: %v", err)
	}
	if _, err := adbRun(300*time.Second, "-s", serial,
		"pull", "/sdcard/PCIcons", tmp); err != nil {
		_ = os.RemoveAll(tmp)
		return fmt.Sprintf("Не удалось скопировать иконки: %v", err)
	}
	if _, err := os.Stat(filepath.Join(tmp, "labels.txt")); err != nil {
		_ = os.RemoveAll(tmp)
		return "Хелпер не вернул labels.txt — экспорт прерван"
	}
	dest := filepath.Join(exeDir(), "icons")
	if err := os.RemoveAll(dest); err != nil {
		logFile("IconsExport: не удалось удалить старую папку icons: %v", err)
	}
	if err := os.MkdirAll(filepath.Dir(dest), 0755); err != nil {
		return "Не удалось создать папку icons: " + err.Error()
	}
	if err := os.Rename(tmp, dest); err != nil {
		// Каталог может быть занят или на другом диске — копируем по файлам.
		if err := copyDir(tmp, dest); err != nil {
			_ = os.RemoveAll(tmp)
			return "Не удалось сохранить иконки: " + err.Error()
		}
		_ = os.RemoveAll(tmp)
	}
	if _, err := os.Stat(filepath.Join(dest, "labels.txt")); err != nil {
		return "labels.txt не найден в папке icons после копирования"
	}
	_, _ = adbShell(serial, 15*time.Second, "rm -rf /sdcard/PCIcons")
	_, _ = adbRun(30*time.Second, "-s", serial, "uninstall", iconExportPkg)
	// Иконки/labels.txt на диске обновились — сбрасываем Go-кэши,
	// чтобы AppIcon/AppLabel прочитали новые файлы без перезапуска.
	resetIconCachesGo()
	a.iconsProgress("Иконки загружены")
	return "ok"
}

// AppIconsReady сообщает, экспортированы ли уже иконки приложений
// (labels.txt + хотя бы один PNG в exe_dir/icons).
func (a *App) AppIconsReady() bool {
	defer guard("AppIconsReady")()
	dir := filepath.Join(exeDir(), "icons")
	if _, err := os.Stat(filepath.Join(dir, "labels.txt")); err != nil {
		return false
	}
	matches, err := filepath.Glob(filepath.Join(dir, "*.png"))
	if err != nil {
		return false
	}
	return len(matches) > 0
}
