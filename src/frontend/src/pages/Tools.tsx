import { useEffect, useRef, useState } from 'react'

import { Shell, OpenURL } from '../wailsjs/go/main/App'
import { OpenRecordings } from '../wailsjs/go/main/Scrcpy'
import {
  FastbootDevices,
  GnirehtetStart,
  GnirehtetStatus,
  GnirehtetStop,
  InstallGnirehtet,
  MediaKeyAll,
  ScreenRecStartEx,
  ScreenRecStop,
  SetClipboard,
  UseGnirehtetFrom,
  WifiAdbConnect,
  WifiAdbDisconnect,
  WifiAdbEnable,
  UsbTethering,
  WmDensitySet,
  WmSizeSet,
} from '../wailsjs/go/main/Tools'
import { PickDirectory, OpenInBrowser } from '../wailsjs/runtime'
import { Button, Card, Chip, IconButton, Select, TextField } from '../ui/M3'
import { usePersistedState } from '../hooks/usePersistedState'
import '../styles/tools.css'

const MAX_OUTPUT_LINES = 50

// Подсказки для консоли: клик вставляет команду в input (не выполняет).
const CONSOLE_HINTS = [
  'dumpsys battery',
  'wm size',
  'wm density',
  'getprop ro.product.model',
  'pm list packages -3',
  'settings get global wifi_on',
  'ip addr show wlan0',
  'cat /proc/meminfo | head -3',
  'df -h /data',
  'top -n 1',
  'logcat -d | tail -50',
  'screencap -p /sdcard/_s.png',
  'input keyevent 26',
  'svc wifi enable',
  'dumpsys display | grep mRefreshRate',
  'ps -A',
]

export default function Tools({ serial = '' }: { serial?: string }) {
  // --- Консоль ---
  const [cmd, setCmd] = useState('')
  const [consoleLines, setConsoleLines] = useState<string[]>([])
  const [consoleBusy, setConsoleBusy] = useState(false)
  const cmdHistoryRef = useRef<string[]>([])
  const historyIndexRef = useRef(-1)

  const appendConsole = (text: string) => {
    const lines = text.split('\n').slice(-MAX_OUTPUT_LINES)
    setConsoleLines((prev) => [...prev, ...lines].slice(-MAX_OUTPUT_LINES))
  }

  const runCmd = async () => {
    const c = cmd.trim()
    if (!c || consoleBusy) return
    if (!serial) {
      appendConsole('Устройство не выбрано')
      return
    }
    setConsoleBusy(true)
    cmdHistoryRef.current.push(c)
    historyIndexRef.current = cmdHistoryRef.current.length
    appendConsole(`$ ${c}`)
    setCmd('')
    try {
      const res = (await Shell(serial, c)) as unknown
      appendConsole(
        typeof res === 'string' && res ? res : JSON.stringify(res, null, 2),
      )
    } catch (e) {
      appendConsole(`Ошибка: ${String(e)}`)
    } finally {
      setConsoleBusy(false)
    }
  }

  const onConsoleKeyDown = (e: React.KeyboardEvent) => {
    const history = cmdHistoryRef.current
    if (e.key === 'Enter') {
      e.preventDefault()
      void runCmd()
      return
    }
    if (e.key === 'ArrowUp' && history.length) {
      e.preventDefault()
      if (historyIndexRef.current > 0) historyIndexRef.current--
      setCmd(history[historyIndexRef.current] ?? '')
      return
    }
    if (e.key === 'ArrowDown' && history.length) {
      e.preventDefault()
      if (historyIndexRef.current < history.length) historyIndexRef.current++
      setCmd(
        historyIndexRef.current >= history.length
          ? ''
          : history[historyIndexRef.current],
      )
    }
  }

  // --- Wi-Fi ADB ---
  const [ipPort, setIpPort] = useState('')
  const [adbStatus, setAdbStatus] = useState('')
  const [adbBusy, setAdbBusy] = useState(false)

  const runAdb = async (fn: () => Promise<unknown>, ok: string) => {
    if (adbBusy) return
    if (!serial) {
      setAdbStatus('Устройство не выбрано')
      return
    }
    setAdbBusy(true)
    setAdbStatus('...')
    try {
      const res = await fn()
      const text = typeof res === 'string' ? res : ''
      setAdbStatus(text || ok)
    } catch (e) {
      setAdbStatus(`Ошибка: ${String(e)}`)
    } finally {
      setAdbBusy(false)
    }
  }

  // --- Утилиты устройства ---
  const [urlText, setUrlText] = useState('')
  const [clipText, setClipText] = useState('')
  const [wmSize, setWmSize] = useState('')
  const [wmDensity, setWmDensity] = useState('')
  const [utilStatus, setUtilStatus] = useState('')
  const [utilBusy, setUtilBusy] = useState(false)

  const runUtil = async (
    fn: () => Promise<unknown>,
    busyMsg: string,
    ok: string,
  ) => {
    if (utilBusy) return
    if (!serial) {
      setUtilStatus('Устройство не выбрано')
      return
    }
    setUtilBusy(true)
    setUtilStatus(busyMsg)
    try {
      const res = (await fn()) as unknown
      const text = typeof res === 'string' ? res.trim() : ''
      setUtilStatus(text || ok)
    } catch (e) {
      setUtilStatus(`Ошибка: ${String(e)}`)
    } finally {
      setUtilBusy(false)
    }
  }

  const openUrl = async () => {
    const url = urlText.trim()
    if (!url) {
      setUtilStatus('Пустой адрес')
      return
    }
    await runUtil(() => OpenURL(serial, url), '...', 'Открыто')
  }

  const sendMediaKey = async (key: string) => {
    await runUtil(() => MediaKeyAll(serial, key), '...', 'Отправлено')
  }

  const sendClipboard = async () => {
    const text = clipText
    if (!text) {
      setUtilStatus('Пустой текст')
      return
    }
    await runUtil(
      () => SetClipboard(serial, text),
      '...',
      'Текст в буфере устройства (Android 13+)',
    )
  }

  const applyWmSize = async () => {
    const spec = wmSize.trim()
    await runUtil(
      () => WmSizeSet(serial, spec),
      '...',
      spec ? 'Разрешение применено' : 'Разрешение сброшено',
    )
  }

  const applyWmDensity = async () => {
    const dpi = wmDensity.trim()
    await runUtil(
      () => WmDensitySet(serial, dpi),
      '...',
      dpi ? 'Плотность применена' : 'Плотность сброшена',
    )
  }

  const [fastbootBusy, setFastbootBusy] = useState(false)
  const [fastbootOut, setFastbootOut] = useState('')

  const showFastboot = async () => {
    if (fastbootBusy) return
    setFastbootBusy(true)
    setFastbootOut('...')
    try {
      const res = (await FastbootDevices()) as unknown
      const text = typeof res === 'string' ? res.trim() : ''
      setFastbootOut(text || '(пусто — нет устройств в fastboot)')
    } catch (e) {
      setFastbootOut(`Ошибка: ${String(e)}`)
    } finally {
      setFastbootBusy(false)
    }
  }

  // --- Запись экрана (без зеркала) ---
  const [recBusy, setRecBusy] = useState(false)
  const [recRunning, setRecRunning] = useState(false)
  const [recStatus, setRecStatus] = useState('')
  // Настройки screenrecord: '' = значение по умолчанию (флаг не ставим)
  const [recSize, setRecSize] = usePersistedState('phonny-rec-size', '')
  const [recBitrate, setRecBitrate] = usePersistedState('phonny-rec-bitrate', '')
  const [recFps, setRecFps] = usePersistedState('phonny-rec-fps', '')
  const [recAudio, setRecAudio] = usePersistedState('phonny-rec-audio', '')
  const [recDuration, setRecDuration] = usePersistedState('phonny-rec-duration', '180')

  const recDurationOptions = [
    { value: '60', label: '1 мин' },
    { value: '180', label: '3 мин (дефолт)' },
    { value: '300', label: '5 мин' },
    { value: '600', label: '10 мин' },
    { value: '', label: 'Без лимита' },
  ]

  const buildRecArgs = () =>
    [
      recSize ? `--size=${recSize}` : '',
      recBitrate ? `--bit-rate=${recBitrate}` : '',
      recFps ? `--max-fps=${recFps}` : '',
      recAudio ? `--audio-source=${recAudio}` : '',
      recDuration ? `--time-limit=${recDuration}` : '',
    ]
      .filter(Boolean)
      .join(' ')

  const recToggle = async (on: boolean) => {
    if (recBusy) return
    if (on && !serial) {
      setRecStatus('Устройство не выбрано')
      return
    }
    setRecBusy(true)
    setRecStatus('...')
    try {
      if (on) {
        const res = (await ScreenRecStartEx(
          serial,
          buildRecArgs(),
        )) as unknown
        const text = typeof res === 'string' ? res : ''
        if (text === 'Уже запущено') {
          setRecRunning(true)
          setRecStatus(text)
        } else if (text) {
          setRecStatus(text)
        } else {
          setRecRunning(true)
          const limit = recDuration
            ? `до ${Number(recDuration) / 60} мин`
            : 'без лимита — стоп вручную'
          setRecStatus(`Запись идёт (${limit}). Стоп — сохранить файл.`)
        }
      } else {
        const res = (await ScreenRecStop()) as unknown
        const text = typeof res === 'string' ? res.trim() : ''
        setRecRunning(false)
        setRecStatus(
          text.startsWith('rec_') || text.includes('recordings')
            ? `Файл сохранён: ${text}`
            : text || 'Запись остановлена',
        )
      }
    } catch (e) {
      setRecStatus(`Ошибка: ${String(e)}`)
    } finally {
      setRecBusy(false)
    }
  }

  // --- Интернет с ПК (USB, gnirehtet) ---
  const [gniBusy, setGniBusy] = useState(false)
  const [gniRunning, setGniRunning] = useState(false)
  const [gniStatus, setGniStatus] = useState('')

  useEffect(() => {
    let alive = true
    Promise.resolve(GnirehtetStatus())
      .then((v) => {
        if (alive) setGniRunning(Boolean(v))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  // Установка gnirehtet: действия показываются, когда фиксируется
  // «gnirehtet не найден» (после попытки запуска туннеля).
  const [gniInstallBusy, setGniInstallBusy] = useState(false)
  const gniMissing = gniStatus.includes('gnirehtet не найден')

  const installGnirehtet = async () => {
    if (gniInstallBusy) return
    setGniInstallBusy(true)
    setGniStatus('Скачивание gnirehtet с GitHub (может занять до минуты)…')
    try {
      const res = (await InstallGnirehtet()) as unknown
      const text = typeof res === 'string' ? res : ''
      setGniStatus(text || 'gnirehtet установлен в bin\\gnirehtet — можно включать туннель')
    } catch (e) {
      setGniStatus(
        `Не удалось скачать gnirehtet (корп-сеть?) — используй «Указать папку» или «Страница загрузки». ${String(e)}`,
      )
    } finally {
      setGniInstallBusy(false)
    }
  }

  const pickGnirehtetDir = async () => {
    const dir = await PickDirectory('Папка с gnirehtet (gnirehtet.exe)')
    if (!dir) return
    setGniInstallBusy(true)
    setGniStatus('Копирование gnirehtet…')
    try {
      const res = (await UseGnirehtetFrom(dir)) as unknown
      const text = typeof res === 'string' ? res : ''
      setGniStatus(
        text ||
          'gnirehtet скопирован в bin\\gnirehtet — можно включать туннель',
      )
    } catch (e) {
      setGniStatus(`Ошибка: ${String(e)}`)
    } finally {
      setGniInstallBusy(false)
    }
  }

  const gniToggle = async (on: boolean) => {
    if (gniBusy) return
    if (on && !serial) {
      setGniStatus('Устройство не выбрано')
      return
    }
    setGniBusy(true)
    setGniStatus('...')
    try {
      if (on) {
        const res = (await GnirehtetStart(serial)) as unknown
        const text = typeof res === 'string' ? res : ''
        if (text === 'Уже запущено') {
          setGniRunning(true)
          setGniStatus(text)
        } else if (text) {
          setGniStatus(text)
        } else {
          setGniRunning(true)
          setGniStatus(
            'Туннель запущен. Подтвердите запрос VPN на устройстве.',
          )
        }
      } else {
        const res = (await GnirehtetStop()) as unknown
        const text = typeof res === 'string' ? res : ''
        setGniRunning(false)
        setGniStatus(text || 'Туннель остановлен')
      }
    } catch (e) {
      setGniStatus(`Ошибка: ${String(e)}`)
    } finally {
      setGniBusy(false)
    }
  }

  // --- Интернет на ПК с телефона (USB-модем) ---
  const [tetherBusy, setTetherBusy] = useState(false)
  const [tetherStatus, setTetherStatus] = useState('')

  const tetherToggle = async (on: boolean) => {
    if (tetherBusy) return
    if (!serial) {
      setTetherStatus('Устройство не выбрано')
      return
    }
    setTetherBusy(true)
    setTetherStatus('...')
    try {
      const res = (await UsbTethering(serial, on)) as unknown
      const text = typeof res === 'string' ? res.trim() : ''
      setTetherStatus(text || 'Готово — проверь сетевые подключения Windows')
    } catch (e) {
      setTetherStatus(`Ошибка: ${String(e)}`)
    } finally {
      setTetherBusy(false)
    }
  }

  return (
    <div className="tools">
      <Card variant="filled">
        <div className="toolsConsole">
          <div className="pageToolbar" style={{ padding: 0 }}>
            <span className="toolsTitle">Консоль</span>
            <span className="toolsHint">shell-команды на устройстве</span>
          </div>
          <div className="toolsConsoleInput">
            <TextField
              value={cmd}
              onChange={setCmd}
              label="Команда"
              placeholder="например: dumpsys battery"
              mono
              ariaLabel="Shell-команда"
              onKeyDown={onConsoleKeyDown}
            />
            <Button
              variant="filled"
              icon="terminal"
              busy={consoleBusy}
              onClick={() => void runCmd()}
            >
              Выполнить
            </Button>
          </div>
          <div className="toolsHints">
            <span className="toolsHintsLabel">
              Подсказки — клик вставит команду
            </span>
            <div className="toolsHintsGrid">
              {CONSOLE_HINTS.map((h) => (
                <span
                  key={h}
                  className="toolsHintChip"
                  role="button"
                  tabIndex={0}
                  title="Вставить в поле команды"
                  onClick={() => setCmd(h)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setCmd(h)
                    }
                  }}
                >
                  <Chip className="toolsHintChipInner">{h}</Chip>
                </span>
              ))}
            </div>
          </div>
          <pre className="toolsPre">
            {consoleLines.length
              ? consoleLines.join('\n')
              : 'Вывод появится здесь. Enter — выполнить, стрелки вверх/вниз — история.'}
          </pre>
        </div>
      </Card>

      <Card variant="filled">
        <div className="toolsConsole">
          <div className="pageToolbar" style={{ padding: 0 }}>
            <span className="toolsTitle">Wi-Fi ADB</span>
            <span className="toolsHint">беспроводная отладка</span>
          </div>
          <div className="toolsRow">
            <Button
              variant="tonal"
              icon="wifi"
              busy={adbBusy}
              onClick={() =>
                void runAdb(() => WifiAdbEnable(serial), 'Беспроводная отладка включена')
              }
            >
              Включить на устройстве
            </Button>
            <TextField
              value={ipPort}
              onChange={setIpPort}
              label="ip:порт"
              placeholder="192.168.1.10:5555"
              mono
              ariaLabel="ip:порт устройства"
            />
            <Button
              variant="filled"
              icon="lan"
              busy={adbBusy}
              onClick={() =>
                void runAdb(
                  () => WifiAdbConnect(serial, ipPort.trim()),
                  'Подключено',
                )
              }
            >
              Подключить
            </Button>
            <Button
              variant="tonal"
              icon="linkOff"
              busy={adbBusy}
              onClick={() => void runAdb(WifiAdbDisconnect, 'Отключено')}
            >
              Отключить
            </Button>
            {adbStatus ? <p className="toolsStatus">{adbStatus}</p> : null}
          </div>
        </div>
      </Card>

      <Card variant="filled">
        <div className="toolsConsole">
          <div className="pageToolbar" style={{ padding: 0 }}>
            <span className="toolsTitle">Утилиты устройства</span>
            <span className="toolsHint">ссылки, медиа, буфер, экран, fastboot</span>
          </div>
          <p className="toolsSubHint">
            Мелкие действия на устройстве: открыть ссылку, управлять плеером,
            передать текст в буфер, изменить разрешение и плотность экрана,
            посмотреть устройства в fastboot.
          </p>
          <div className="toolsSub">
            <div className="toolsSubTitle">Ссылки и медиа</div>
            <p className="toolsSubHint">
              Открывает URL в браузере устройства и отправляет
              медиа-клавиши активному плееру.
            </p>
            <div className="toolsRow">
              <TextField
                value={urlText}
                onChange={setUrlText}
                label="URL"
                placeholder="example.com"
                ariaLabel="URL для открытия на устройстве"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void openUrl()
                  }
                }}
              />
              <Button
                variant="filled"
                icon="openInNew"
                busy={utilBusy}
                onClick={() => void openUrl()}
              >
                Открыть URL
              </Button>
            </div>
            <div className="toolsRow">
              <IconButton
                icon="play"
                label="Play/Pause"
                disabled={utilBusy}
                onClick={() => void sendMediaKey('play-pause')}
              />
              <IconButton
                icon="next"
                label="Далее"
                disabled={utilBusy}
                onClick={() => void sendMediaKey('next')}
              />
              <IconButton
                icon="chevron"
                label="Назад"
                disabled={utilBusy}
                onClick={() => void sendMediaKey('previous')}
              />
              <IconButton
                icon="arrowUp"
                label="Громкость+"
                disabled={utilBusy}
                onClick={() => void sendMediaKey('volume-up')}
              />
              <IconButton
                icon="arrowDown"
                label="Громкость−"
                disabled={utilBusy}
                onClick={() => void sendMediaKey('volume-down')}
              />
            </div>
          </div>
          <div className="toolsSub">
            <div className="toolsSubTitle">Буфер обмена</div>
            <p className="toolsSubHint">
              Кладёт текст в буфер обмена телефона (нужно Android 13+).
            </p>
            <div className="toolsRow">
              <TextField
                value={clipText}
                onChange={setClipText}
                label="Текст для буфера телефона"
                placeholder="Android 13+"
                ariaLabel="Текст для буфера обмена устройства"
              />
              <Button
                variant="filled"
                icon="textFields"
                busy={utilBusy}
                onClick={() => void sendClipboard()}
              >
                Вставить
              </Button>
            </div>
          </div>
          <div className="toolsSub">
            <div className="toolsSubTitle">Разрешение и плотность</div>
            <p className="toolsSubHint">
              wm size / wm density. Пустое поле — сброс к исходному значению;
              после экспериментов сделайте сброс.
            </p>
            <div className="toolsRow">
              <TextField
                value={wmSize}
                onChange={setWmSize}
                label="Разрешение"
                placeholder="1080x2340, пусто = сброс"
                mono
                ariaLabel="Разрешение экрана"
              />
              <Button
                variant="filled"
                icon="screenShare"
                busy={utilBusy}
                onClick={() => void applyWmSize()}
              >
                Применить
              </Button>
              <TextField
                value={wmDensity}
                onChange={setWmDensity}
                label="Плотность"
                placeholder="420, пусто = сброс"
                mono
                ariaLabel="Плотность экрана"
              />
              <Button
                variant="filled"
                icon="advanced"
                busy={utilBusy}
                onClick={() => void applyWmDensity()}
              >
                Применить
              </Button>
            </div>
          </div>
          <div className="toolsSub">
            <div className="toolsSubTitle">Загрузчик</div>
            <p className="toolsSubHint">
              Список устройств в режиме fastboot (нужен
              bin\platform-tools\fastboot.exe рядом с приложением).
            </p>
            <div className="toolsRow">
              <Button
                variant="tonal"
                icon="devices"
                busy={fastbootBusy}
                onClick={() => void showFastboot()}
              >
                Fastboot-устройства
              </Button>
            </div>
            {fastbootOut ? (
              <pre className="toolsPre toolsMonoOut">{fastbootOut}</pre>
            ) : null}
          </div>
          {utilStatus ? <p className="toolsStatus">{utilStatus}</p> : null}
        </div>
      </Card>

      <Card variant="filled">
        <div className="toolsConsole">
          <div className="pageToolbar" style={{ padding: 0 }}>
            <span className="toolsTitle">Запись экрана (без зеркала)</span>
            <span className="toolsHint">screenrecord, настройки ниже</span>
          </div>
          <p className="toolsStatus">
            Запись видео с экрана устройства без зеркалирования. Файл
            сохраняется в папку recordings рядом с приложением. Стоп посылает
            SIGINT, чтобы файл корректно сохранился. «Без лимита» — стоп
            вручную.
          </p>
          <div className="toolsRow">
            <Select
              className="toolsSelect"
              value={recSize}
              onChange={setRecSize}
              label="Разрешение"
              ariaLabel="Разрешение записи"
              disabled={recRunning}
              options={[
                { value: '', label: 'Оригинал' },
                { value: '1920x1080', label: '1920×1080' },
                { value: '1280x720', label: '1280×720' },
                { value: '854x480', label: '854×480' },
              ]}
            />
            <Select
              className="toolsSelect"
              value={recBitrate}
              onChange={setRecBitrate}
              label="Битрейт"
              ariaLabel="Битрейт записи"
              disabled={recRunning}
              options={[
                { value: '', label: 'По умолчанию' },
                { value: '8M', label: '8M' },
                { value: '12M', label: '12M' },
                { value: '16M', label: '16M' },
                { value: '20M', label: '20M' },
                { value: '32M', label: '32M' },
                { value: '50M', label: '50M' },
              ]}
            />
            <Select
              className="toolsSelect"
              value={recFps}
              onChange={setRecFps}
              label="FPS"
              ariaLabel="Частота кадров записи"
              disabled={recRunning}
              options={[
                { value: '', label: 'По умолчанию' },
                { value: '30', label: '30' },
                { value: '60', label: '60' },
                { value: '90', label: '90' },
                { value: '120', label: '120' },
              ]}
            />
            <Select
              className="toolsSelect"
              value={recAudio}
              onChange={setRecAudio}
              label="Звук"
              ariaLabel="Источник звука записи"
              disabled={recRunning}
              options={[
                { value: '', label: 'Без звука' },
                { value: 'mic', label: 'Микрофон' },
                { value: 'output', label: 'Звук устройства' },
              ]}
            />
            <Select
              className="toolsSelect"
              value={recDuration}
              onChange={setRecDuration}
              label="Длительность"
              ariaLabel="Длительность записи"
              disabled={recRunning}
              options={recDurationOptions}
            />
          </div>
          <div className="toolsRow">
            <Button
              variant="filled"
              icon="camera"
              busy={recBusy}
              disabled={recRunning}
              onClick={() => void recToggle(true)}
            >
              Старт
            </Button>
            <Button
              variant="tonal"
              icon="pause"
              busy={recBusy}
              disabled={!recRunning}
              onClick={() => void recToggle(false)}
            >
              Стоп
            </Button>
            <Button
              variant="tonal"
              icon="folderOpen"
              onClick={() => void OpenRecordings()}
            >
              Открыть папку записей
            </Button>
            <span className="muted">
              {recRunning ? 'Запись идёт' : 'Запись выключена'}
            </span>
            {recStatus ? <p className="toolsStatus">{recStatus}</p> : null}
          </div>
        </div>
      </Card>

      <Card variant="filled">
        <div className="toolsConsole">
          <div className="pageToolbar" style={{ padding: 0 }}>
            <span className="toolsTitle">Интернет с ПК (USB)</span>
            <span className="toolsHint">обратный туннель gnirehtet</span>
          </div>
          <p className="toolsStatus">
            VPN-туннель через USB: трафик устройства идёт через интернет ПК
            (DNS тоже через ПК). На устройстве подтвердите запрос VPN для
            gnirehtet. Требуется bin\gnirehtet\gnirehtet.exe и gnirehtet.apk
            рядом с приложением.
          </p>
          <div className="toolsRow">
            <Button
              variant="filled"
              icon="public"
              busy={gniBusy}
              disabled={gniRunning}
              onClick={() => void gniToggle(true)}
            >
              Включить
            </Button>
            <Button
              variant="tonal"
              icon="linkOff"
              busy={gniBusy}
              disabled={!gniRunning}
              onClick={() => void gniToggle(false)}
            >
              Выключить
            </Button>
            <span className="muted">
              {gniRunning ? 'Туннель работает' : 'Туннель выключен'}
            </span>
            {gniMissing ? (
              <div className="toolsRow">
                <Button
                  variant="filled"
                  icon="download"
                  busy={gniInstallBusy}
                  onClick={() => void installGnirehtet()}
                >
                  Установить (скачать)
                </Button>
                <Button
                  variant="tonal"
                  icon="folderOpen"
                  disabled={gniInstallBusy}
                  onClick={() => void pickGnirehtetDir()}
                >
                  Указать папку…
                </Button>
                <Button
                  variant="tonal"
                  icon="openInNew"
                  disabled={gniInstallBusy}
                  onClick={() =>
                    OpenInBrowser(
                      'https://github.com/Genymobile/gnirehtet/releases',
                    )
                  }
                >
                  Страница загрузки
                </Button>
              </div>
            ) : null}
            {gniStatus ? (
              <p className="toolsStatus">{gniStatus}</p>
            ) : null}
          </div>
        </div>
      </Card>

      <Card variant="filled">
        <div className="toolsConsole">
          <div className="pageToolbar" style={{ padding: 0 }}>
            <span className="toolsTitle">Интернет на ПК с телефона (USB-модем)</span>
            <span className="toolsHint">USB-тетеринг устройства</span>
          </div>
          <p className="toolsStatus">
            Включает режим модема по USB: Windows увидит новое сетевое
            подключение и автоматически перейдёт на мобильный интернет
            телефона. На устройстве должна быть включена передача мобильных
            данных. Если Windows не переключилась сама — выбери сеть телефона
            в списке адаптеров.
          </p>
          <div className="toolsRow">
            <Button
              variant="filled"
              icon="public"
              busy={tetherBusy}
              onClick={() => void tetherToggle(true)}
            >
              Включить
            </Button>
            <Button
              variant="tonal"
              icon="linkOff"
              busy={tetherBusy}
              onClick={() => void tetherToggle(false)}
            >
              Выключить
            </Button>
            {tetherStatus ? (
              <p className="toolsStatus">{tetherStatus}</p>
            ) : null}
          </div>
        </div>
      </Card>
    </div>
  )
}
