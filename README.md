<p align="center">
  <img src="docs/assets/logo.png" width="120" alt="Phonny logo">
</p>

<h1 align="center">Phonny</h1>

<p align="center">
  <b>Десктопный центр управления Android через ADB</b><br>
  Устройство, приложения, файлы, уведомления, Logcat, scrcpy и полезные утилиты — в одном окне.
</p>

<p align="center">
  <a href="https://github.com/xlarzov/phonny/releases/latest"><img src="https://img.shields.io/github/v/release/xlarzov/phonny?style=flat-square&label=release" alt="Release"></a>
  <img src="https://img.shields.io/badge/platform-Windows%2010%2F11-0078D4?style=flat-square&logo=windows11&logoColor=white" alt="Windows">
  <img src="https://img.shields.io/badge/Go-1.25+-00ADD8?style=flat-square&logo=go&logoColor=white" alt="Go">
  <img src="https://img.shields.io/badge/Wails-v2-DF0000?style=flat-square" alt="Wails">
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React">
  <img src="https://img.shields.io/badge/license-GPL--3.0-blue?style=flat-square" alt="License">
</p>

---

**Phonny** — нативное приложение для Windows, которое превращает ADB в удобный графический интерфейс. Подключите телефон по USB или Wi-Fi и управляйте им без консольных команд: смотрите характеристики, ставьте и удаляйте приложения, работайте с файлами, читайте уведомления и логи, запускайте scrcpy и запись экрана.

Для большинства функций **root не нужен** — достаточно включённой отладки по USB и подтверждения ключа на телефоне.

## Возможности

| Раздел | Что умеет |
| --- | --- |
| **Устройство** | Список подключённых устройств, основная и расширенная информация, профили настроек, состояние батареи и памяти |
| **Переключатели** | Wi-Fi, мобильные данные, Bluetooth, NFC, геолокация, роуминг, точка доступа, авиарежим, энергосбережение, AOD, «не гасить экран» |
| **Экран и система** | Яркость, поворот, масштаб шрифта, тайм-аут экрана, разрешение и плотность (`wm size` / `wm density`), анимации |
| **Приложения** | Список пакетов, поиск и фильтры, запуск/остановка, отключение/включение, очистка данных, удаление, установка APK, извлечение APK |
| **Разрешения** | Просмотр разрешений приложения, выдача и отзыв через `pm grant` / `pm revoke` |
| **Иконки** | Экспорт иконок установленных приложений, кэш и сброс кэша |
| **Память** | Использование RAM, топ-50 процессов по PSS, поиск и остановка процесса |
| **Файлы** | Файловый менеджер устройства: навигация, создание папок, переименование, удаление, скачивание на ПК и загрузка на телефон |
| **Уведомления** | Чтение активных уведомлений, иконки и названия приложений, фильтр, копирование всего дампа |
| **Logcat** | Живой лог, фильтр по тексту или `tag:level`, пауза, сохранение дампа в файл и открытие папки логов |
| **Scrcpy** | Зеркало экрана, управление с ПК, вывод звука, выбор дисплея, пресеты качества, запись видео |
| **Инструменты** | Shell-консоль с историей, Wi-Fi ADB, open URL, буфер обмена, медиа-клавиши, fastboot, screenrecord |
| **Интернет** | Обратный USB-туннель через gnirehtet и USB-тетеринг с телефона на ПК |
| **Оформление** | Светлая и тёмная темы, акцентные цвета, Material 3 Expressive, настраиваемое окно без рамки |

## Скриншоты

Интерфейс снят в стандартном окне приложения без подключённого устройства.

| Устройство | Приложения |
| :---: | :---: |
| ![Устройство](docs/screenshots/01-device.png) | ![Приложения](docs/screenshots/02-apps.png) |

| Файлы | Уведомления |
| :---: | :---: |
| ![Файлы](docs/screenshots/03-files.png) | ![Уведомления](docs/screenshots/04-notifications.png) |

| Logcat | Инструменты |
| :---: | :---: |
| ![Logcat](docs/screenshots/05-logcat.png) | ![Инструменты](docs/screenshots/06-tools.png) |

| Scrcpy | Настройки |
| :---: | :---: |
| ![Scrcpy](docs/screenshots/07-scrcpy.png) | ![Настройки](docs/screenshots/08-settings.png) |

## Скачать

Готовые сборки публикуются в разделе **[Releases](https://github.com/xlarzov/phonny/releases/latest)**.

| Файл | Описание |
| --- | --- |
| `Phonny-1.0.0-windows-x64.zip` | Portable-сборка: `phonny.exe`, ADB, scrcpy и остальные инструменты. Просто распакуйте в любую папку |
| `phonny.exe` | Только приложение, если ADB и scrcpy уже установлены рядом в `bin\` |
| `SHA256SUMS.txt` | Контрольные суммы SHA-256 для архива и `.exe` |

> Windows может показать предупреждение SmartScreen, потому что сборка не подписана цифровым сертификатом. Нажмите **«Подробнее» → «Всё равно запустить»**.

### Системные требования

- **Windows 10 или 11**, 64-bit
- **WebView2 Runtime** — в современных Windows уже установлен
- **Android-устройство** с включённой отладкой по USB
- Драйвер ADB для телефона (для большинства устройств Windows ставит его автоматически)

## Быстрый старт

1. Скачайте и распакуйте portable-архив.
2. Запустите `phonny.exe`.
3. На телефоне включите **Параметры разработчика → Отладка по USB**.
4. Подключите телефон кабелем и подтвердите ключ ADB на экране устройства.
5. Выберите устройство на вкладке **«Устройство»** — остальные разделы станут активны.

Для беспроводной отладки откройте **«Инструменты → Wi-Fi ADB»**: Phonny включит TCP/IP-режим, подключится по IP и отключится от USB.

Все рабочие файлы — скриншоты, записи экрана, скачанные файлы, APK, логи и кэш иконок — создаются **рядом с `phonny.exe`** в соответствующих папках.

## Технологии

- **Go 1.25** — бэкенд, работа с ADB, процессами и файловой системой
- **Wails v2** — нативное окно Windows и мост Go ↔ JavaScript
- **React 19 + TypeScript + Vite** — интерфейс
- **Material 3 Expressive (`@m3e/web`)** и **Material Symbols** — дизайн-система
- **scrcpy**, **Android Platform Tools**, **gnirehtet** — внешние инструменты в `bin/`

Фронтенд собирается в `src/frontend/dist` и встраивается в `.exe` через `go:embed` — отдельный веб-сервер не нужен.

## Сборка из исходников

### Что понадобится

- Go **1.25+**
- Node.js **20+** и npm
- Windows с установленным WebView2
- (опционально) Wails CLI: `go install github.com/wailsapp/wails/v2/cmd/wails@v2.12.0`

### Шаги

```powershell
git clone https://github.com/xlarzov/phonny.git
cd phonny

# 1. Собрать фронтенд
cd src\frontend
npm ci
npm run build

# 2. Собрать приложение
cd ..
go build -tags desktop,production -ldflags "-w -s -H windowsgui" -o phonny.exe .
```

Готовый `phonny.exe` появится в `src\`. Для portable-запуска положите его рядом с папкой `bin\`:

```text
Phonny/
├── phonny.exe
└── bin/
    ├── platform-tools/   # adb.exe и зависимости
    └── scrcpy/           # scrcpy.exe и зависимости
```

Локальные копии Go-модулей лежат в `golibs/` и подключены через `replace` в `src/go.mod` — интернет для сборки зависимостей не обязателен.

## Структура проекта

```text
phonny/
├── src/                     # Go-бэкенд
│   ├── frontend/            # React + TypeScript интерфейс
│   │   ├── src/pages/       # экраны приложения
│   │   ├── src/components/  # общие компоненты
│   │   └── src/styles/      # стили Material 3
│   ├── main.go              # точка входа Wails
│   ├── adb.go               # запуск adb и shell-команд
│   ├── actions.go           # переключатели устройства
│   ├── appcontrol.go        # управление приложениями
│   ├── files.go             # файловый менеджер
│   ├── scrcpy.go            # интеграция scrcpy
│   ├── logcat.go            # живой Logcat
│   └── ...
├── golibs/                  # локальные Go-зависимости (replace)
├── docs/assets/             # логотип и ресурсы README
├── LICENSE                  # GPL-3.0
└── .gitignore
```

## Ограничения

- Приложение рассчитано на **Windows**; другие платформы не тестировались.
- Некоторые функции зависят от версии Android и прошивки производителя (например, буфер обмена через `cmd clipboard` требует Android 13+).
- Для отдельных действий (отключение системных приложений, некоторые настройки) может понадобиться дополнительная авторизация ADB или root — Phonny покажет сообщение об ошибке.
- Сборка не подписана: при первом запуске возможен запрос SmartScreen.

## Участие

Нашли баг или хотите предложить функцию? Создайте [Issue](https://github.com/xlarzov/phonny/issues) или пришлите Pull Request. Пожалуйста, описывайте модель телефона, версию Android и шаги для повторения ошибки.

## Благодарности и лицензия

Phonny использует и вдохновляется отличными проектами:

- [Wails](https://github.com/wailsapp/wails) — нативные десктопные приложения на Go
- [React](https://react.dev/) и [Vite](https://vite.dev/) — интерфейс и сборка
- [Material 3 Expressive (`@m3e/web`)](https://github.com/m3e/web) и [Material Symbols](https://fonts.google.com/icons) — дизайн
- [scrcpy](https://github.com/Genymobile/scrcpy) — зеркалирование экрана
- [Android Platform Tools](https://developer.android.com/tools/releases/platform-tools) — ADB
- [gnirehtet](https://github.com/Genymobile/gnirehtet) — обратный USB-туннель
- **Kabosu UI** — визуальный стиль и компоновка интерфейса

Проект распространяется под лицензией **GNU General Public License v3.0 only**. Полный текст — в файле [LICENSE](LICENSE).

---

<p align="center">
  Сделано с ❤️ для тех, кто устал вводить <code>adb shell</code> вручную.
</p>
