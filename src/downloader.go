package main

// Автоустановка scrcpy и gnirehtet: скачивание последнего релиза с GitHub
// и распаковка в exe_dir/bin/..., либо копирование из указанной пользователем
// папки (ручной путь, если сеть блокирует GitHub).

import (
	"archive/zip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Общий таймаут загрузки: обрывает и установку соединения, и чтение body
// (крупные архивы ~50 МБ и больше на медленном канале).
const downloadOverallTimeout = 10 * time.Minute

const manualHint = " — используй «Указать папку» или «Страница загрузки»"

type ghAsset struct {
	Name string `json:"name"`
	URL  string `json:"browser_download_url"`
}

type ghRelease struct {
	TagName string    `json:"tag_name"`
	Assets  []ghAsset `json:"assets"`
}

// Клиент без общего Timeout: медленные загрузки обрывает не клиент,
// а контекст запроса (10 минут) и таймауты транспорта. Транспорт клонирован
// из DefaultTransport, поэтому HTTP_PROXY/HTTPS_PROXY из окружения
// подхватываются автоматически (корпоративный прокси работает).
var downloadTransport = func() *http.Transport {
	tr := http.DefaultTransport.(*http.Transport).Clone()
	tr.DialContext = (&net.Dialer{
		Timeout:   30 * time.Second,
		KeepAlive: 30 * time.Second,
	}).DialContext
	tr.TLSHandshakeTimeout = 30 * time.Second
	tr.ResponseHeaderTimeout = 60 * time.Second
	return tr
}()

func downloadClient() *http.Client {
	return &http.Client{Transport: downloadTransport}
}

// newDownloadReq создаёт GET-запрос с контекстом 10 минут (общий лимит
// на скачивание, включая чтение body).
func newDownloadReq(url string) (*http.Request, context.CancelFunc, error) {
	ctx, cancel := context.WithTimeout(context.Background(), downloadOverallTimeout)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		cancel()
		return nil, nil, err
	}
	return req, cancel, nil
}

// exeBaseDir возвращает папку, где лежит exe приложения.
func exeBaseDir() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", fmt.Errorf("не удалось определить папку приложения: %w", err)
	}
	return filepath.Dir(exe), nil
}

// fetchLatestAsset запрашивает последний релиз репозитория через GitHub API
// и возвращает ссылку на первый asset, чьё имя (без учёта регистра) начинается
// с assetPrefix и заканчивается на .zip.
func fetchLatestAsset(repo, assetPrefix string) (string, error) {
	api := "https://api.github.com/repos/" + repo + "/releases/latest"
	req, cancel, err := newDownloadReq(api)
	if err != nil {
		return "", fmt.Errorf("не удалось сформировать запрос: %w", err)
	}
	defer cancel()
	req.Header.Set("Accept", "application/vnd.github+json")
	resp, err := downloadClient().Do(req)
	if err != nil {
		return "", fmt.Errorf("нет доступа к api.github.com (корп-сеть? проверьте HTTP_PROXY/HTTPS_PROXY): %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("GitHub API вернул статус %d", resp.StatusCode)
	}
	var rel ghRelease
	if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
		return "", fmt.Errorf("не удалось разобрать ответ GitHub: %w", err)
	}
	for _, a := range rel.Assets {
		name := strings.ToLower(a.Name)
		if strings.HasPrefix(name, assetPrefix) && strings.HasSuffix(name, ".zip") {
			return a.URL, nil
		}
	}
	return "", fmt.Errorf("в последнем релизе %s не найден архив %s*.zip", rel.TagName, assetPrefix)
}

// downloadToTemp скачивает url во временный файл и возвращает его путь.
func downloadToTemp(url string) (string, error) {
	req, cancel, err := newDownloadReq(url)
	if err != nil {
		return "", fmt.Errorf("не удалось сформировать запрос: %w", err)
	}
	defer cancel()
	resp, err := downloadClient().Do(req)
	if err != nil {
		return "", fmt.Errorf("нет доступа к github.com (корп-сеть? проверьте HTTP_PROXY/HTTPS_PROXY): %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("сервер вернул статус %d", resp.StatusCode)
	}
	tmp, err := os.CreateTemp("", "phonny-dl-*.zip")
	if err != nil {
		return "", fmt.Errorf("не удалось создать временный файл: %w", err)
	}
	if _, err := io.Copy(tmp, resp.Body); err != nil {
		tmp.Close()
		os.Remove(tmp.Name())
		return "", fmt.Errorf("не удалось скачать файл: %w", err)
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmp.Name())
		return "", fmt.Errorf("не удалось сохранить файл: %w", err)
	}
	return tmp.Name(), nil
}

// matchScrcpyFile — нужные файлы из архива scrcpy (scrcpy.exe обязателен,
// scrcpy-server нужен для работы, *.dll — зависимости).
func matchScrcpyFile(base string) bool {
	l := strings.ToLower(base)
	return l == "scrcpy.exe" || l == "scrcpy-server" || strings.HasSuffix(l, ".dll")
}

// matchGnirehtetFile — нужные файлы из архива gnirehtet.
func matchGnirehtetFile(base string) bool {
	l := strings.ToLower(base)
	return l == "gnirehtet.exe" || l == "gnirehtet.apk"
}

// unzipSelected распаковывает из zip-архива только файлы, подошедшие под match,
// в destDir (с перезаписью существующих).
func unzipSelected(zipPath, destDir string, match func(base string) bool) error {
	r, err := zip.OpenReader(zipPath)
	if err != nil {
		return fmt.Errorf("не удалось открыть архив: %w", err)
	}
	defer r.Close()
	for _, f := range r.File {
		if f.FileInfo().IsDir() {
			continue
		}
		base := filepath.Base(strings.ReplaceAll(f.Name, "\\", "/"))
		if !match(base) {
			continue
		}
		if err := extractZipEntry(f, filepath.Join(destDir, base)); err != nil {
			return err
		}
	}
	return nil
}

func extractZipEntry(f *zip.File, dest string) error {
	src, err := f.Open()
	if err != nil {
		return fmt.Errorf("не удалось открыть %s в архиве: %w", f.Name, err)
	}
	defer src.Close()
	dst, err := os.Create(dest)
	if err != nil {
		return fmt.Errorf("не удалось записать %s: %w", dest, err)
	}
	if _, err := io.Copy(dst, src); err != nil {
		dst.Close()
		return fmt.Errorf("не удалось записать %s: %w", dest, err)
	}
	if err := dst.Close(); err != nil {
		return fmt.Errorf("не удалось записать %s: %w", dest, err)
	}
	return nil
}

// copySelected копирует из srcDir (рекурсивно) файлы, подошедшие под match,
// в destDir (с перезаписью существующих). Возвращает число скопированных.
func copySelected(srcDir, destDir string, match func(base string) bool) (int, error) {
	count := 0
	err := filepath.WalkDir(srcDir, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || !match(d.Name()) {
			return nil
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return fmt.Errorf("не удалось прочитать %s: %w", path, err)
		}
		if err := os.WriteFile(filepath.Join(destDir, d.Name()), data, 0o755); err != nil {
			return fmt.Errorf("не удалось записать %s: %w", destDir, err)
		}
		count++
		return nil
	})
	return count, err
}

// InstallScrcpy скачивает последний релиз scrcpy с GitHub и распаковывает
// нужные файлы в exe_dir/bin/scrcpy. Возвращает "" при успехе или текст ошибки.
func (a *App) InstallScrcpy() string {
	defer guard("InstallScrcpy")()
	base, err := exeBaseDir()
	if err != nil {
		return err.Error()
	}
	assetURL, err := fetchLatestAsset("Genymobile/scrcpy", "scrcpy-win64-")
	if err != nil {
		return "Не удалось скачать scrcpy: " + err.Error() + manualHint
	}
	tmpZip, err := downloadToTemp(assetURL)
	if err != nil {
		return "Не удалось скачать scrcpy: " + err.Error() + manualHint
	}
	defer os.Remove(tmpZip)
	dest := filepath.Join(base, "bin", "scrcpy")
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return "Не удалось создать папку bin\\scrcpy: " + err.Error()
	}
	if err := unzipSelected(tmpZip, dest, matchScrcpyFile); err != nil {
		return "Не удалось распаковать scrcpy: " + err.Error() + manualHint
	}
	if scrcpyPath() == "" {
		return "Архив распакован, но scrcpy.exe в нём не найден" + manualHint
	}
	return ""
}

// InstallGnirehtet скачивает последний релиз gnirehtet с GitHub и распаковывает
// нужные файлы в exe_dir/bin/gnirehtet. Возвращает "" при успехе или текст ошибки.
func (a *App) InstallGnirehtet() string {
	defer guard("InstallGnirehtet")()
	base, err := exeBaseDir()
	if err != nil {
		return err.Error()
	}
	assetURL, err := fetchLatestAsset("Genymobile/gnirehtet", "gnirehtet-v")
	if err != nil {
		return "Не удалось скачать gnirehtet: " + err.Error() + manualHint
	}
	tmpZip, err := downloadToTemp(assetURL)
	if err != nil {
		return "Не удалось скачать gnirehtet: " + err.Error() + manualHint
	}
	defer os.Remove(tmpZip)
	dest := filepath.Join(base, "bin", "gnirehtet")
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return "Не удалось создать папку bin\\gnirehtet: " + err.Error()
	}
	if err := unzipSelected(tmpZip, dest, matchGnirehtetFile); err != nil {
		return "Не удалось распаковать gnirehtet: " + err.Error() + manualHint
	}
	if gnirehtetExe() == "" {
		return "Архив распакован, но gnirehtet.exe в нём не найден" + manualHint
	}
	return ""
}

// UseScrcpyFrom копирует scrcpy.exe/scrcpy-server/*.dll из указанной папки
// в exe_dir/bin/scrcpy. Возвращает "" при успехе или текст ошибки.
func (a *App) UseScrcpyFrom(srcDir string) string {
	defer guard("UseScrcpyFrom")()
	srcDir = strings.TrimSpace(srcDir)
	if srcDir == "" {
		return "Папка не выбрана"
	}
	if info, err := os.Stat(srcDir); err != nil || !info.IsDir() {
		return "Папка не найдена: " + srcDir
	}
	base, err := exeBaseDir()
	if err != nil {
		return err.Error()
	}
	dest := filepath.Join(base, "bin", "scrcpy")
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return "Не удалось создать папку bin\\scrcpy: " + err.Error()
	}
	if _, err := copySelected(srcDir, dest, matchScrcpyFile); err != nil {
		return "Не удалось скопировать scrcpy: " + err.Error()
	}
	if scrcpyPath() == "" {
		return "В выбранной папке нет scrcpy.exe — выберите папку с распакованным scrcpy"
	}
	return ""
}

// UseGnirehtetFrom копирует gnirehtet.exe и gnirehtet.apk из указанной папки
// в exe_dir/bin/gnirehtet. Возвращает "" при успехе или текст ошибки.
func (a *App) UseGnirehtetFrom(srcDir string) string {
	defer guard("UseGnirehtetFrom")()
	srcDir = strings.TrimSpace(srcDir)
	if srcDir == "" {
		return "Папка не выбрана"
	}
	if info, err := os.Stat(srcDir); err != nil || !info.IsDir() {
		return "Папка не найдена: " + srcDir
	}
	base, err := exeBaseDir()
	if err != nil {
		return err.Error()
	}
	dest := filepath.Join(base, "bin", "gnirehtet")
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return "Не удалось создать папку bin\\gnirehtet: " + err.Error()
	}
	if _, err := copySelected(srcDir, dest, matchGnirehtetFile); err != nil {
		return "Не удалось скопировать gnirehtet: " + err.Error()
	}
	if gnirehtetExe() == "" {
		return "В выбранной папке нет gnirehtet.exe — выберите папку с распакованным gnirehtet"
	}
	return ""
}
