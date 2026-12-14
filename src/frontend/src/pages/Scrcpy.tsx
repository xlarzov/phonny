import { useCallback, useEffect, useState } from 'react'

import {
  InstallScrcpy,
  OpenRecordings,
  OpenShotsFolder,
  ScrcpyAvailable,
  ScrcpyLaunchEx,
  ScrcpyListDisplays,
  ScrcpyRecord,
  UseScrcpyFrom,
} from '../wailsjs/go/main/Scrcpy'
import { PickDirectory, OpenInBrowser } from '../wailsjs/runtime'
import { Screenshot } from '../wailsjs/go/main/App'
import {
  Button,
  Card,
  Checkbox,
  Expansion,
  Select,
  TextField,
} from '../ui/M3'
import { usePersistedState } from '../hooks/usePersistedState'
import '../styles/scrcpy.css'

type PagePropsLike = { serial?: string }

type DisplayEntry = { index: string; size: string; id: string }

const MANUAL_VALUE = '__manual__'

const MAX_SIZE_OPTIONS = [
  { value: '', label: 'Оригинал (без ограничения)' },
  { value: '640', label: '640' },
  { value: '800', label: '800' },
  { value: '1024', label: '1024' },
  { value: '1280', label: '1280' },
  { value: '1600', label: '1600' },
  { value: '1920', label: '1920' },
  { value: '2560', label: '2560' },
  { value: MANUAL_VALUE, label: 'Ручной…' },
]

const BITRATE_OPTIONS = [
  { value: '', label: 'По умолчанию' },
  { value: '1M', label: '1 Мбит/с' },
  { value: '2M', label: '2 Мбит/с' },
  { value: '4M', label: '4 Мбит/с' },
  { value: '8M', label: '8 Мбит/с' },
  { value: '12M', label: '12 Мбит/с' },
  { value: '16M', label: '16 Мбит/с' },
  { value: '20M', label: '20 Мбит/с' },
  { value: '25M', label: '25 Мбит/с' },
  { value: '50M', label: '50 Мбит/с' },
  { value: '100M', label: '100 Мбит/с' },
  { value: MANUAL_VALUE, label: 'Ручной…' },
]

const FPS_OPTIONS = [
  { value: '', label: 'По умолчанию' },
  { value: '10', label: '10' },
  { value: '15', label: '15' },
  { value: '20', label: '20' },
  { value: '24', label: '24' },
  { value: '25', label: '25' },
  { value: '30', label: '30' },
  { value: '48', label: '48' },
  { value: '50', label: '50' },
  { value: '60', label: '60' },
  { value: '72', label: '72' },
  { value: '90', label: '90' },
  { value: '100', label: '100' },
  { value: '120', label: '120' },
  { value: '144', label: '144' },
  { value: '165', label: '165' },
  { value: '185', label: '185' },
  { value: '240', label: '240' },
  { value: MANUAL_VALUE, label: 'Ручной…' },
]

const VIDEO_CODEC_OPTIONS = [
  { value: '', label: 'По умолчанию (h264)' },
  { value: 'h264', label: 'H.264' },
  { value: 'h265', label: 'H.265' },
  { value: 'av1', label: 'AV1' },
]

const CAPTURE_ORIENTATION_OPTIONS = [
  { value: '', label: 'Авто' },
  { value: '0', label: '0°' },
  { value: '90', label: '90°' },
  { value: '180', label: '180°' },
  { value: '270', label: '270°' },
  { value: 'flip0', label: 'Перевёрнутый 0° (flip0)' },
  { value: 'flip90', label: 'Перевёрнутый 90° (flip90)' },
  { value: 'flip180', label: 'Перевёрнутый 180° (flip180)' },
  { value: 'flip270', label: 'Перевёрнутый 270° (flip270)' },
]

const AUDIO_SOURCE_OPTIONS = [
  { value: 'output', label: 'Вывод устройства' },
  { value: 'playback', label: 'Воспроизведение (forward)' },
  { value: 'mic', label: 'Микрофон устройства' },
]

const AUDIO_CODEC_OPTIONS = [
  { value: '', label: 'По умолчанию (opus)' },
  { value: 'opus', label: 'Opus' },
  { value: 'aac', label: 'AAC' },
  { value: 'flac', label: 'FLAC' },
  { value: 'pcm', label: 'PCM (raw)' },
]

const KEYBOARD_OPTIONS = [
  { value: 'sdk', label: 'SDK (стандартная)' },
  { value: 'uhid', label: 'UHID (физическая HID)' },
  { value: 'aoa', label: 'AOA (только USB)' },
]

const MOUSE_OPTIONS = [
  { value: 'sdk', label: 'SDK (стандартная)' },
  { value: 'uhid', label: 'UHID (физическая HID)' },
  { value: 'aoa', label: 'AOA (только USB)' },
]

const REC_FORMAT_OPTIONS = [
  { value: 'mp4', label: 'MP4' },
  { value: 'mkv', label: 'MKV' },
]

const REC_AUDIO_SOURCE_OPTIONS = [
  { value: '', label: 'Как в зеркале (по умолчанию)' },
  { value: 'mic', label: 'Микрофон' },
  { value: 'output', label: 'Вывод устройства' },
]

const ND_RES_PRESET_OPTIONS = [
  { value: '', label: 'Авто (под экран ПК)' },
  { value: '1920x1080', label: '1920×1080' },
  { value: '1280x720', label: '1280×720' },
  { value: '2560x1440', label: '2560×1440' },
  { value: '1600x900', label: '1600×900' },
  { value: '3840x2160', label: '3840×2160' },
  { value: MANUAL_VALUE, label: 'Ручной…' },
]

const ND_DPI_OPTIONS = [
  { value: '', label: 'Не указывать' },
  { value: '160', label: '160' },
  { value: '240', label: '240' },
  { value: '320', label: '320' },
  { value: '420', label: '420' },
  { value: '480', label: '480' },
  { value: '560', label: '560' },
  { value: MANUAL_VALUE, label: 'Ручной…' },
]

const TIME_LIMIT_OPTIONS = [
  { value: '', label: 'Без ограничения' },
  { value: '30', label: '30 сек' },
  { value: '60', label: '60 сек' },
  { value: '300', label: '5 мин' },
  { value: '600', label: '10 мин' },
  { value: '1800', label: '30 мин' },
  { value: '3600', label: '1 час' },
  { value: MANUAL_VALUE, label: 'Ручной…' },
]

const CROP_RE = /^\d+x\d+:\d+,\d+$/
const ND_RES_RE = /^\d+x\d+$/
const DPI_RE = /^\d+$/
const TIME_LIMIT_RE = /^\d+$/
const MAX_SIZE_RE = /^\d+$/
const BITRATE_RE = /^\d+[MKmk]?$/

function stampName(ext: string) {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `rec_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(
    d.getHours(),
  )}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`
}

export default function Scrcpy({ serial = '' }: PagePropsLike) {
  const [available, setAvailable] = useState<boolean | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  // Изображение
  const [shotStatus, setShotStatus] = useState('')

  const takeShot = async () => {
    if (!serial) return
    setShotStatus('Снимок...')
    try {
      const p = (await Screenshot(serial)) as unknown
      setShotStatus(typeof p === 'string' && p ? `Сохранён: ${p}` : 'Скриншот сохранён')
    } catch (e) {
      setShotStatus(`Ошибка: ${String(e)}`)
    }
  }

  const openShots = async () => {
    try {
      await OpenShotsFolder()
    } catch {
      /* ignore */
    }
  }

  // Дисплей
  const [displayMode, setDisplayMode] = usePersistedState<'main' | 'known' | 'virtual'>(
    'phonny-scrcpy-displayMode',
    'main',
  )
  const [displays, setDisplays] = useState<DisplayEntry[]>([])
  const [displaysBusy, setDisplaysBusy] = useState(false)
  const [displayId, setDisplayId] = usePersistedState('phonny-scrcpy-displayId', '')
  const [ndResPreset, setNdResPreset] = usePersistedState('phonny-scrcpy-ndResPreset', '')
  const [ndResManual, setNdResManual] = usePersistedState('phonny-scrcpy-ndResManual', '')
  const [ndDpiPreset, setNdDpiPreset] = usePersistedState('phonny-scrcpy-ndDpiPreset', '')
  const [ndDpiManual, setNdDpiManual] = usePersistedState('phonny-scrcpy-ndDpiManual', '')

  // Видео
  const [maxSizePreset, setMaxSizePreset] = usePersistedState('phonny-scrcpy-maxSizePreset', '')
  const [maxSizeManual, setMaxSizeManual] = usePersistedState('phonny-scrcpy-maxSizeManual', '')
  const [bitratePreset, setBitratePreset] = usePersistedState('phonny-scrcpy-bitratePreset', '8M')
  const [bitrateManual, setBitrateManual] = usePersistedState('phonny-scrcpy-bitrateManual', '')
  const [fpsPreset, setFpsPreset] = usePersistedState('phonny-scrcpy-fpsPreset', '')
  const [fpsManual, setFpsManual] = usePersistedState('phonny-scrcpy-fpsManual', '')
  const [codec, setCodec] = usePersistedState('phonny-scrcpy-codec', '')
  const [captureOrientation, setCaptureOrientation] = usePersistedState('phonny-scrcpy-captureOrientation', '')
  const [crop, setCrop] = usePersistedState('phonny-scrcpy-crop', '')

  // Аудио
  const [audioOn, setAudioOn] = usePersistedState('phonny-scrcpy-audioOn', true)
  const [audioSource, setAudioSource] = usePersistedState('phonny-scrcpy-audioSource', 'output')
  const [audioDup, setAudioDup] = usePersistedState('phonny-scrcpy-audioDup', false)
  const [audioCodec, setAudioCodec] = usePersistedState('phonny-scrcpy-audioCodec', '')

  // Поведение
  const [stayAwake, setStayAwake] = usePersistedState('phonny-scrcpy-stayAwake', false)
  const [screenOff, setScreenOff] = usePersistedState('phonny-scrcpy-screenOff', false)
  const [alwaysOnTop, setAlwaysOnTop] = usePersistedState('phonny-scrcpy-alwaysOnTop', false)
  const [fullscreen, setFullscreen] = usePersistedState('phonny-scrcpy-fullscreen', false)
  const [borderless, setBorderless] = usePersistedState('phonny-scrcpy-borderless', false)
  const [powerOffOnClose, setPowerOffOnClose] = usePersistedState('phonny-scrcpy-powerOffOnClose', false)
  const [disableScreensaver, setDisableScreensaver] = usePersistedState('phonny-scrcpy-disableScreensaver', false)
  const [showTouches, setShowTouches] = usePersistedState('phonny-scrcpy-showTouches', false)
  const [timeLimitPreset, setTimeLimitPreset] = usePersistedState('phonny-scrcpy-timeLimitPreset', '')
  const [timeLimitManual, setTimeLimitManual] = usePersistedState('phonny-scrcpy-timeLimitManual', '')
  const [keyboard, setKeyboard] = usePersistedState('phonny-scrcpy-keyboard', 'sdk')
  const [mouse, setMouse] = usePersistedState('phonny-scrcpy-mouse', 'sdk')

  // Запись
  const [record, setRecord] = usePersistedState('phonny-scrcpy-record', false)
  const [recFormat, setRecFormat] = usePersistedState('phonny-scrcpy-recFormat', 'mp4')
  const [noVideoPlayback, setNoVideoPlayback] = usePersistedState('phonny-scrcpy-noVideoPlayback', false)
  const [recAudioSource, setRecAudioSource] = usePersistedState('phonny-scrcpy-recAudioSource', '')

  // Свёрнутость групп
  const [openAudio, setOpenAudio] = useState(true)
  const [openBehavior, setOpenBehavior] = useState(true)
  const [openRecord, setOpenRecord] = useState(true)

  const checkAvailable = useCallback(async () => {
    try {
      const res = (await ScrcpyAvailable()) as unknown
      setAvailable(Boolean(res))
    } catch {
      setAvailable(false)
    }
  }, [])

  useEffect(() => {
    void checkAvailable()
  }, [checkAvailable])

  // Установка scrcpy: скачивание с GitHub или указание готовой папки.
  const [installBusy, setInstallBusy] = useState(false)

  const installScrcpy = async () => {
    if (installBusy) return
    setInstallBusy(true)
    setStatus('Скачивание scrcpy с GitHub (может занять до минуты)…')
    try {
      const res = (await InstallScrcpy()) as unknown
      const text = typeof res === 'string' ? res : ''
      if (text) {
        setStatus(text)
      } else {
        setStatus('scrcpy установлен в bin\\scrcpy')
        await checkAvailable()
      }
    } catch (e) {
      setStatus(
        `Не удалось скачать scrcpy (корп-сеть?) — используй «Указать папку» или «Страница загрузки». ${String(e)}`,
      )
    } finally {
      setInstallBusy(false)
    }
  }

  const pickScrcpyDir = async () => {
    const dir = await PickDirectory('Папка со scrcpy (scrcpy.exe)')
    if (!dir) return
    setInstallBusy(true)
    setStatus('Копирование scrcpy…')
    try {
      const res = (await UseScrcpyFrom(dir)) as unknown
      const text = typeof res === 'string' ? res : ''
      if (text) {
        setStatus(text)
      } else {
        setStatus('scrcpy скопирован в bin\\scrcpy')
        await checkAvailable()
      }
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    } finally {
      setInstallBusy(false)
    }
  }

  const refreshDisplays = useCallback(async () => {
    if (!serial) return
    setDisplaysBusy(true)
    try {
      const res = (await ScrcpyListDisplays(serial)) as unknown
      if (Array.isArray(res)) {
        const list: DisplayEntry[] = []
        for (const it of res as Record<string, unknown>[]) {
          if (!it || typeof it !== 'object') continue
          list.push({
            index: String(it.index ?? ''),
            size: String(it.size ?? ''),
            id: String(it.id ?? it.index ?? ''),
          })
        }
        setDisplays(list)
        if (list.length === 0) {
          setStatus(
            'Дисплеи не определены — можно ввести номер вручную или продолжить с основным экраном',
          )
        }
      }
    } catch {
      setDisplays([])
      setStatus('Не удалось определить дисплеи — доступен ручной ввод номера')
    } finally {
      setDisplaysBusy(false)
    }
  }, [serial])

  const ndResManualMode = ndResPreset === MANUAL_VALUE
  const ndDpiManualMode = ndDpiPreset === MANUAL_VALUE
  const timeLimitManualMode = timeLimitPreset === MANUAL_VALUE
  const maxSizeManualMode = maxSizePreset === MANUAL_VALUE
  const bitrateManualMode = bitratePreset === MANUAL_VALUE
  const fpsManualMode = fpsPreset === MANUAL_VALUE

  const buildArgs = () => {
    const parts: string[] = []
    if (displayMode === 'virtual') {
      const res = (ndResManualMode ? ndResManual : ndResPreset).trim()
      const dpi = (ndDpiManualMode ? ndDpiManual : ndDpiPreset).trim()
      if (res && DPI_RE.test(dpi)) parts.push(`--new-display=${res}/${dpi}`)
      else if (res) parts.push(`--new-display=${res}`)
      else if (DPI_RE.test(dpi)) parts.push(`--new-display=/${dpi}`)
      else parts.push('--new-display')
    } else if (displayMode === 'known' && displayId.trim()) {
      parts.push(`--display-id=${displayId.trim()}`)
    }
    // Авто-ориентация на доп. экране: вертикальный дисплей поворачиваем
    // в горизонталь (90°), горизонтальный не трогаем.
    if (!captureOrientation && displayMode === 'known' && displayId.trim()) {
      const sel = displays.find((d) => String(d.index) === displayId.trim())
      const m = sel ? /^(\d+)x(\d+)$/.exec(sel.size.trim()) : null
      if (m && Number(m[2]) > Number(m[1])) parts.push('--capture-orientation=90')
    }
    const maxSizeVal = (maxSizeManualMode ? maxSizeManual : maxSizePreset).trim()
    if (maxSizeVal && MAX_SIZE_RE.test(maxSizeVal))
      parts.push(`--max-size=${maxSizeVal}`)
    const bitrateVal = (bitrateManualMode ? bitrateManual : bitratePreset)
      .trim()
      .replace(/[mk]$/, (m) => m.toUpperCase())
    if (bitrateVal && BITRATE_RE.test(bitrateVal))
      parts.push(`--video-bit-rate=${bitrateVal}`)
    const fpsVal = (fpsManualMode ? fpsManual : fpsPreset).trim()
    if (fpsVal && /^\d+$/.test(fpsVal)) parts.push(`--max-fps=${fpsVal}`)
    if (codec) parts.push(`--video-codec=${codec}`)
    if (captureOrientation)
      parts.push(`--capture-orientation=${captureOrientation}`)
    const cropVal = crop.trim()
    if (cropVal && CROP_RE.test(cropVal)) parts.push(`--crop=${cropVal}`)
    if (!audioOn) {
      parts.push('--no-audio')
    } else {
      if (audioSource !== 'output') parts.push(`--audio-source=${audioSource}`)
      if (audioDup) parts.push('--audio-dup')
      if (audioCodec) parts.push(`--audio-codec=${audioCodec}`)
    }
    if (stayAwake) parts.push('-w')
    if (screenOff) parts.push('-S')
    if (alwaysOnTop) parts.push('--always-on-top')
    if (fullscreen) parts.push('-f')
    if (borderless) parts.push('--window-borderless')
    if (powerOffOnClose) parts.push('--power-off-on-close')
    if (disableScreensaver) parts.push('--disable-screensaver')
    if (showTouches) parts.push('--show-touches')
    const tl = (timeLimitManualMode ? timeLimitManual : timeLimitPreset).trim()
    if (tl && TIME_LIMIT_RE.test(tl)) parts.push(`--time-limit=${tl}`)
    if (keyboard !== 'sdk') parts.push(`--keyboard=${keyboard}`)
    if (mouse !== 'sdk') parts.push(`--mouse=${mouse}`)
    if (record) {
      parts.push(`--record-format=${recFormat}`)
      if (noVideoPlayback) parts.push('--no-video-playback')
      if (recAudioSource) {
        for (let i = parts.length - 1; i >= 0; i--) {
          if (parts[i].startsWith('--audio-source=')) parts.splice(i, 1)
        }
        parts.push(`--audio-source=${recAudioSource}`)
      }
    }
    return parts.join(' ')
  }

  const args = buildArgs()

  const canLaunch = Boolean(serial) && available === true && !busy

  const launch = async () => {
    if (!canLaunch) return
    if (!serial) {
      setStatus('Устройство не выбрано')
      return
    }
    setBusy(true)
    setStatus(record ? 'Запуск записи...' : 'Запуск...')
    try {
      if (record) {
        const res = (await ScrcpyRecord(
          serial,
          stampName(recFormat),
          args,
        )) as unknown
        const text = typeof res === 'string' ? res : ''
        setStatus(
          text
            ? `Запись: ${text}`
            : 'Не удалось запустить запись',
        )
      } else {
        const res = (await ScrcpyLaunchEx(serial, args)) as unknown
        const text = typeof res === 'string' ? res : ''
        setStatus(text || 'Scrcpy запущен')
      }
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const openRecordings = async () => {
    try {
      const res = (await OpenRecordings()) as unknown
      const text = typeof res === 'string' ? res : ''
      if (text) setStatus(text)
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    }
  }

  const displayOptions = [
    { value: 'main', label: 'Основной экран' },
    { value: 'known', label: 'Дисплей устройства' },
    { value: 'virtual', label: 'Виртуальный экран' },
  ]

  const knownDisplayOptions = [
    { value: '', label: '— выберите дисплей —' },
    ...displays.map((d) => ({
      value: d.index,
      label: `Дисплей №${d.index} — ${d.size} (id=${d.id})`,
    })),
  ]

  return (
    <div className="scrcpy">
      <Card variant="filled">
        <div className="scrcpyCard">
          <div className="pageToolbar" style={{ padding: 0 }}>
            <span className="scrcpyTitle">Scrcpy</span>
            <span className="scrcpyHint">зеркало экрана Android</span>
            {available === false ? (
              <span className="scrcpyWarn">
                scrcpy.exe не найден (bin\scrcpy рядом с приложением)
              </span>
            ) : null}
            {available === null ? (
              <span className="scrcpyWarn">Проверка scrcpy…</span>
            ) : null}
          </div>
          {!serial ? (
            <p className="scrcpyWarn">
              Устройство не выбрано — выберите его на вкладке «Устройство»
            </p>
          ) : null}
        </div>
      </Card>

      {available === false ? (
        <Card variant="filled">
          <div className="scrcpyCard">
            <span className="scrcpyTitle">scrcpy не найден</span>
            <p className="scrcpyWarn">
              scrcpy.exe не найден (bin\scrcpy рядом с приложением).
              Установите автоматически или укажите папку с распакованным
              scrcpy.
            </p>
            <div className="scrcpyRow">
              <Button
                variant="filled"
                icon="download"
                busy={installBusy}
                onClick={() => void installScrcpy()}
              >
                Установить (скачать)
              </Button>
              <Button
                variant="tonal"
                icon="folderOpen"
                disabled={installBusy}
                onClick={() => void pickScrcpyDir()}
              >
                Указать папку…
              </Button>
              <Button
                variant="tonal"
                icon="openInNew"
                disabled={installBusy}
                onClick={() =>
                  OpenInBrowser('https://github.com/Genymobile/scrcpy/releases')
                }
              >
                Страница загрузки
              </Button>
            </div>
            {status ? <p className="scrcpyStatus">{status}</p> : null}
          </div>
        </Card>
      ) : null}

      <Card variant="filled">
        <div className="scrcpyCard">
          <span className="scrcpySubtitle">Дисплей</span>
          <div className="scrcpyGrid">
            <Select
              label="Источник"
              value={displayMode}
              onChange={(v) => setDisplayMode(v as typeof displayMode)}
              options={displayOptions}
              ariaLabel="Источник изображения"
            />
          </div>
          {displayMode === 'virtual' ? (
            <div className="scrcpyGrid">
              <div className="scrcpyManualRow">
                <Select
                  label="Разрешение виртуального экрана"
                  value={ndResPreset}
                  onChange={setNdResPreset}
                  options={ND_RES_PRESET_OPTIONS}
                  ariaLabel="Разрешение виртуального экрана"
                />
                {ndResManualMode ? (
                  <TextField
                    label="Разрешение вручную"
                    value={ndResManual}
                    onChange={setNdResManual}
                    placeholder="напр. 1920x1080"
                    hint="Формат ШxВ; пусто — под экран ПК"
                    error={
                      ndResManual.trim() && !ND_RES_RE.test(ndResManual.trim())
                        ? 'Ожидается ШxВ, например 1920x1080'
                        : undefined
                    }
                    ariaLabel="Разрешение виртуального экрана вручную"
                  />
                ) : null}
              </div>
              <div className="scrcpyManualRow">
                <Select
                  label="DPI виртуального экрана"
                  value={ndDpiPreset}
                  onChange={setNdDpiPreset}
                  options={ND_DPI_OPTIONS}
                  ariaLabel="DPI виртуального экрана"
                />
                {ndDpiManualMode ? (
                  <TextField
                    label="DPI вручную"
                    value={ndDpiManual}
                    onChange={setNdDpiManual}
                    placeholder="напр. 160"
                    hint="Дописывается к разрешению через «/»; при «Авто» — --new-display=/dpi"
                    error={
                      ndDpiManual.trim() && !DPI_RE.test(ndDpiManual.trim())
                        ? 'Ожидается число, например 160'
                        : undefined
                    }
                    ariaLabel="DPI виртуального экрана вручную"
                  />
                ) : null}
              </div>
            </div>
          ) : null}
          {displayMode === 'known' ? (
            <>
              <div className="scrcpyGrid">
                <Select
                  label="Дисплей устройства"
                  value={
                    displays.some((d) => d.index === displayId) ? displayId : ''
                  }
                  onChange={setDisplayId}
                  options={knownDisplayOptions}
                  disabled={displays.length === 0}
                  ariaLabel="Номер дисплея"
                />
              </div>
              <div className="scrcpyRow">
                <Button
                  variant="tonal"
                  size="small"
                  icon="monitor"
                  busy={displaysBusy}
                  disabled={!serial}
                  onClick={() => void refreshDisplays()}
                >
                  Определить дисплеи
                </Button>
                {displays.length === 0 ? (
                  <TextField
                    className="scrcpyNarrow"
                    label="Номер дисплея вручную"
                    value={displayId}
                    onChange={setDisplayId}
                    placeholder="0"
                    ariaLabel="Номер дисплея вручную"
                  />
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      </Card>

      <Card variant="filled">
        <div className="scrcpyCard">
          <span className="scrcpySubtitle">Видео</span>
          <div className="scrcpyGrid">
            <div className="scrcpyManualRow">
              <Select
                label="Макс. размер"
                value={maxSizePreset}
                onChange={setMaxSizePreset}
                options={MAX_SIZE_OPTIONS}
                ariaLabel="Максимальный размер стороны"
              />
              {maxSizeManualMode ? (
                <TextField
                  label="Макс. размер вручную"
                  value={maxSizeManual}
                  onChange={setMaxSizeManual}
                  placeholder="напр. 1440"
                  hint="Число пикселей по большей стороне; пусто — без ограничения"
                  error={
                    maxSizeManual.trim() && !MAX_SIZE_RE.test(maxSizeManual.trim())
                      ? 'Ожидается число, например 1440'
                      : undefined
                  }
                  ariaLabel="Максимальный размер стороны вручную"
                />
              ) : null}
            </div>
            <div className="scrcpyManualRow">
              <Select
                label="Битрейт"
                value={bitratePreset}
                onChange={setBitratePreset}
                options={BITRATE_OPTIONS}
                ariaLabel="Битрейт видео"
              />
              {bitrateManualMode ? (
                <TextField
                  label="Битрейт вручную"
                  value={bitrateManual}
                  onChange={setBitrateManual}
                  placeholder="напр. 15M"
                  hint="Число бит/с или число с суффиксом M/K (15M = 15 Мбит/с)"
                  error={
                    bitrateManual.trim() && !BITRATE_RE.test(bitrateManual.trim())
                      ? 'Ожидается число или число+M/K, например 15M'
                      : undefined
                  }
                  ariaLabel="Битрейт видео вручную"
                />
              ) : null}
            </div>
            <div className="scrcpyManualRow">
              <Select
                label="FPS"
                value={fpsPreset}
                onChange={setFpsPreset}
                options={FPS_OPTIONS}
                ariaLabel="Максимальный FPS"
              />
              {fpsManualMode ? (
                <TextField
                  label="FPS вручную"
                  value={fpsManual}
                  onChange={setFpsManual}
                  placeholder="напр. 90"
                  hint="Число кадров в секунду; пусто — по умолчанию"
                  error={
                    fpsManual.trim() && !/^\d+$/.test(fpsManual.trim())
                      ? 'Ожидается число, например 90'
                      : undefined
                  }
                  ariaLabel="Максимальный FPS вручную"
                />
              ) : null}
            </div>
            <Select
              label="Кодек"
              value={codec}
              onChange={setCodec}
              options={VIDEO_CODEC_OPTIONS}
              ariaLabel="Видеокодек"
            />
            <Select
              label="Поворот захвата"
              value={captureOrientation}
              onChange={setCaptureOrientation}
              options={CAPTURE_ORIENTATION_OPTIONS}
              ariaLabel="Поворот захвата"
            />
            <TextField
              label="Обрезка"
              value={crop}
              onChange={setCrop}
              placeholder="1920x1080:0,0 (необязательно)"
              hint="Формат ШxВ:X,Y; пусто — без обрезки"
              error={
                crop.trim() && !CROP_RE.test(crop.trim())
                  ? 'Ожидается ШxВ:X,Y, например 1920x1080:0,0'
                  : undefined
              }
              ariaLabel="Обрезка изображения"
            />
          </div>
        </div>
      </Card>

      <Card variant="filled">
        <Expansion
          header="Аудио"
          icon="volume_up"
          open={openAudio}
          onToggle={setOpenAudio}
        >
          <div className="scrcpyExpansionBody">
            <div className="scrcpyChecksWrap">
              <label className="scrcpyCheck">
                <Checkbox
                  checked={audioOn}
                  onChange={setAudioOn}
                />
                <span className="scrcpyCheckLabel">Выводить звук на ПК</span>
                <code className="scrcpyArg">
                  {audioOn ? '' : '--no-audio'}
                </code>
              </label>
              <label className="scrcpyCheck" data-disabled={!audioOn || undefined}>
                <Checkbox
                  checked={audioDup}
                  onChange={setAudioDup}
                  disabled={!audioOn}
                />
                <span className="scrcpyCheckLabel">
                  Дублировать звук (вывод + микрофон)
                </span>
                <code className="scrcpyArg">
                  {audioDup ? '--audio-dup' : ''}
                </code>
              </label>
            </div>
            <div className="scrcpyGrid">
              <Select
                label="Источник звука"
                value={audioSource}
                onChange={setAudioSource}
                options={AUDIO_SOURCE_OPTIONS}
                disabled={!audioOn}
                ariaLabel="Источник звука"
              />
              <Select
                label="Аудио-кодек"
                value={audioCodec}
                onChange={setAudioCodec}
                options={AUDIO_CODEC_OPTIONS}
                disabled={!audioOn}
                ariaLabel="Аудио-кодек"
              />
            </div>
          </div>
        </Expansion>
      </Card>

      <Card variant="filled">
        <Expansion
          header="Поведение"
          icon="tune"
          open={openBehavior}
          onToggle={setOpenBehavior}
        >
          <div className="scrcpyExpansionBody">
            <div className="scrcpyChecksWrap">
              <label className="scrcpyCheck">
                <Checkbox checked={stayAwake} onChange={setStayAwake} />
                <span className="scrcpyCheckLabel">
                  Не давать устройству засыпать
                </span>
                <code className="scrcpyArg">{stayAwake ? '-w' : ''}</code>
              </label>
              <label className="scrcpyCheck">
                <Checkbox checked={screenOff} onChange={setScreenOff} />
                <span className="scrcpyCheckLabel">
                  Гасить экран устройства
                </span>
                <code className="scrcpyArg">{screenOff ? '-S' : ''}</code>
              </label>
              <label className="scrcpyCheck">
                <Checkbox checked={alwaysOnTop} onChange={setAlwaysOnTop} />
                <span className="scrcpyCheckLabel">Поверх всех окон</span>
                <code className="scrcpyArg">
                  {alwaysOnTop ? '--always-on-top' : ''}
                </code>
              </label>
              <label className="scrcpyCheck">
                <Checkbox checked={fullscreen} onChange={setFullscreen} />
                <span className="scrcpyCheckLabel">Полный экран</span>
                <code className="scrcpyArg">{fullscreen ? '-f' : ''}</code>
              </label>
              <label className="scrcpyCheck">
                <Checkbox checked={borderless} onChange={setBorderless} />
                <span className="scrcpyCheckLabel">Без рамки окна</span>
                <code className="scrcpyArg">
                  {borderless ? '--window-borderless' : ''}
                </code>
              </label>
              <label className="scrcpyCheck">
                <Checkbox
                  checked={powerOffOnClose}
                  onChange={setPowerOffOnClose}
                />
                <span className="scrcpyCheckLabel">
                  Гасить экран при закрытии
                </span>
                <code className="scrcpyArg">
                  {powerOffOnClose ? '--power-off-on-close' : ''}
                </code>
              </label>
              <label className="scrcpyCheck">
                <Checkbox
                  checked={disableScreensaver}
                  onChange={setDisableScreensaver}
                />
                <span className="scrcpyCheckLabel">
                  Отключить заставку ПК
                </span>
                <code className="scrcpyArg">
                  {disableScreensaver ? '--disable-screensaver' : ''}
                </code>
              </label>
              <label className="scrcpyCheck">
                <Checkbox checked={showTouches} onChange={setShowTouches} />
                <span className="scrcpyCheckLabel">Показывать касания</span>
                <code className="scrcpyArg">
                  {showTouches ? '--show-touches' : ''}
                </code>
              </label>
            </div>
            <div className="scrcpyGrid">
              <div className="scrcpyManualRow">
                <Select
                  label="Таймер авто-закрытия"
                  value={timeLimitPreset}
                  onChange={setTimeLimitPreset}
                  options={TIME_LIMIT_OPTIONS}
                  ariaLabel="Таймер авто-закрытия"
                />
                {timeLimitManualMode ? (
                  <TextField
                    label="Таймер вручную, сек"
                    value={timeLimitManual}
                    onChange={setTimeLimitManual}
                    placeholder="напр. 90"
                    hint="Число секунд; пусто — без таймера"
                    error={
                      timeLimitManual.trim() &&
                      !TIME_LIMIT_RE.test(timeLimitManual.trim())
                        ? 'Ожидается число секунд, например 90'
                        : undefined
                    }
                    ariaLabel="Таймер авто-закрытия в секундах вручную"
                  />
                ) : null}
              </div>
              <Select
                label="Клавиатура"
                value={keyboard}
                onChange={setKeyboard}
                options={KEYBOARD_OPTIONS}
                ariaLabel="Режим клавиатуры"
              />
              <Select
                label="Мышь"
                value={mouse}
                onChange={setMouse}
                options={MOUSE_OPTIONS}
                ariaLabel="Режим мыши"
              />
            </div>
          </div>
        </Expansion>
      </Card>

      <Card variant="filled">
        <Expansion
          header="Запись"
          icon="videocam"
          open={openRecord}
          onToggle={setOpenRecord}
        >
          <div className="scrcpyExpansionBody">
            <div className="scrcpyChecksWrap">
              <label className="scrcpyCheck">
                <Checkbox
                  checked={record}
                  onChange={(v) => {
                    setRecord(v)
                    if (!v) setNoVideoPlayback(false)
                  }}
                />
                <span className="scrcpyCheckLabel">
                  Записывать в файл (recordings\…)
                </span>
                <code className="scrcpyArg">
                  {record ? '--record-format=' + recFormat : ''}
                </code>
              </label>
              <label
                className="scrcpyCheck"
                data-disabled={!record || undefined}
              >
                <Checkbox
                  checked={noVideoPlayback}
                  onChange={setNoVideoPlayback}
                  disabled={!record}
                />
                <span className="scrcpyCheckLabel">
                  Запись без окна зеркала
                </span>
                <code className="scrcpyArg">
                  {record && noVideoPlayback ? '--no-video-playback' : ''}
                </code>
              </label>
            </div>
            <div className="scrcpyRow">
              <Select
                className="scrcpyNarrow"
                label="Формат записи"
                value={recFormat}
                onChange={setRecFormat}
                options={REC_FORMAT_OPTIONS}
                disabled={!record}
                ariaLabel="Формат записи"
              />
              <Select
                className="scrcpyNarrow"
                label="Источник звука записи"
                value={recAudioSource}
                onChange={setRecAudioSource}
                options={REC_AUDIO_SOURCE_OPTIONS}
                disabled={!record}
                ariaLabel="Источник звука записи"
              />
              <Button
                variant="tonal"
                icon="folder_open"
                onClick={() => void openRecordings()}
              >
                Открыть папку записей
              </Button>
            </div>
          </div>
        </Expansion>
      </Card>

      <Card variant="filled">
        <div className="scrcpyCard">
          <span className="scrcpyTitle">Изображение</span>
          <span className="scrcpySubtitle">Вывод изображения с устройства</span>
          <div className="scrcpyFields">
            <Button
              variant="tonal"
              icon="camera"
              disabled={!serial}
              onClick={() => void takeShot()}
            >
              Скриншот
            </Button>
            <Button
              variant="tonal"
              icon="folderOpen"
              onClick={() => void openShots()}
            >
              Открыть папку скриншотов
            </Button>
          </div>
          {shotStatus ? <p className="scrcpyStatus">{shotStatus}</p> : null}
        </div>
      </Card>

      <Card variant="filled">
        <div className="scrcpyCard">
          <span className="scrcpySubtitle">Запуск</span>
          <p className="scrcpyArgsPreview">
            <code>{args || 'scrcpy (аргументы не выбраны)'}</code>
          </p>
          <div className="scrcpyLaunch">
            <Button
              variant="filled"
              size="small"
              icon={record ? 'videocam' : 'screen_share'}
              busy={busy}
              disabled={!canLaunch}
              onClick={() => void launch()}
            >
              {record ? 'Запустить запись' : 'Запустить'}
            </Button>
            {status ? <p className="scrcpyStatus">{status}</p> : null}
          </div>
        </div>
      </Card>
    </div>
  )
}
