import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import {
  ApplyProfile,
  Devices,
  GetDeviceInfo,
  SetAod,
  SetAirplane,
  SetBatterySaver,
  SetBluetooth,
  SetBrightness,
  SetData,
  SetDataRoaming,
  SetFontScale,
  SetHotspot,
  SetLocation,
  SetNightMode,
  SetNfc,
  SetRotation,
  SetScreenTimeout,
  SetStayAwake,
  GetToggleStates,
  SetWifi,
} from '../wailsjs/go/main/App'
import { GetExtendedInfo } from '../wailsjs/go/main/Device'
import { BatteryStats } from '../wailsjs/go/main/Analytics'
import { Button, Card, IconButton, Segmented, Select, Slider } from '../ui/M3'
import '../styles/device.css'

type Info = Record<string, any>


const ROTATION_OPTIONS = [
  { value: '-1', label: 'Авто' },
  { value: '0', label: '0°' },
  { value: '1', label: '90°' },
  { value: '2', label: '180°' },
  { value: '3', label: '270°' },
]

const SCREEN_TIMEOUT_OPTIONS = [
  { value: '15000', label: '15 сек' },
  { value: '30000', label: '30 сек' },
  { value: '60000', label: '1 мин' },
  { value: '120000', label: '2 мин' },
  { value: '300000', label: '5 мин' },
  { value: '600000', label: '10 мин' },
  { value: '2147483647', label: 'Никогда' },
]

const FONT_SCALE_OPTIONS = [
  { value: '0.85', label: '0.85×' },
  { value: '1.0', label: '1.0×' },
  { value: '1.1', label: '1.1×' },
  { value: '1.2', label: '1.2×' },
  { value: '1.3', label: '1.3×' },
]

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="statusRow">
      <span className="statusRowLabel">{label}</span>
      <span className="statusRowValue">
        <strong>{value ?? '—'}</strong>
      </span>
    </div>
  )
}

function InfoCard({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  return (
    <Card variant="filled" className="deviceGridCard">
      <h3 className="deviceCardTitle">{title}</h3>
      <div className="statusCard">
        {rows.map(([label, value]) => (
          <Row key={label} label={label} value={value} />
        ))}
      </div>
    </Card>
  )
}

function RefreshIconButton({
  label,
  disabled,
  onClick,
}: {
  label: string
  disabled?: boolean
  onClick: () => Promise<void> | void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <IconButton
      icon="refresh"
      label={label}
      disabled={disabled || busy}
      className={busy ? 'deviceRefreshBusy' : undefined}
      onClick={() => {
        if (busy) return
        setBusy(true)
        Promise.resolve(onClick()).finally(() => setBusy(false))
      }}
    />
  )
}

const DEVICE_STATE_TEXT: Record<string, string> = {
  unauthorized: 'не авторизовано: подтверди отладку на экране телефона',
  offline: 'offline',
  recovery: 'recovery',
  sideload: 'sideload',
}

function deviceStateText(state: string): string {
  return DEVICE_STATE_TEXT[state] ?? state
}

// shallowEqual — сравнение по полям, чтобы не дёргать ре-рендер каждые 2с
function shallowEqual(a: Info | null, b: Info | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  return ka.every((k) => a[k] === b[k])
}

export default function Device({
  serial = '',
  onSerialChange,
}: {
  serial?: string
  onSerialChange?: (s: string | ((prev: string) => string)) => void
}) {
  const [deviceList, setDeviceList] = useState<string[]>([])
  const [deviceStates, setDeviceStates] = useState<Record<string, string>>({})
  const [info, setInfo] = useState<Info | null>(null)
  const [extInfo, setExtInfo] = useState<Info | null>(null)
  const [battery, setBattery] = useState<Info | null>(null)
  const [shotStatus, setShotStatus] = useState('')
  const [profileBusy, setProfileBusy] = useState('')
  const [brightness, setBrightness] = useState(128)
  const brightnessTimer = useRef(0)
  const [rotation, setRotation] = useState('-1')
    const [toggles, setToggles] = useState<Record<string, boolean>>({
    wifi: false,
    data: false,
    bt: false,
    night: false,
    awake: false,
    plane: false,
    roaming: false,
    nfc: false,
    hotspot: false,
    saver: false,
    aod: false,
    location: false,
  })
  const [screenTimeout, setScreenTimeout] = useState('30000')
  const [fontScale, setFontScale] = useState('1.0')
  // Мгновенное обновление инфы при появлении нового устройства
  const knownSerialsRef = useRef<Set<string>>(new Set())
  const serialRef = useRef(serial)
  serialRef.current = serial

  const devicesBusyRef = useRef(false)

  const refreshDevices = useCallback(async () => {
    if (devicesBusyRef.current) return
    devicesBusyRef.current = true
    try {
      const raw = (await Devices()) as
        | Array<{ serial: string; state: string; model: string }>
        | string[]
        | undefined
      const arr: string[] = Array.isArray(raw)
        ? raw
            .map((d) => (typeof d === 'string' ? d : d?.serial))
            .filter((s): s is string => typeof s === 'string')
        : []
      const states: Record<string, string> = {}
      if (Array.isArray(raw)) {
        for (const d of raw) {
          if (typeof d !== 'string' && d?.serial) states[d.serial] = d.state || 'device'
        }
      }
      setDeviceList((prev) =>
        prev.length === arr.length && prev.every((s, i) => s === arr[i]) ? prev : arr,
      )
      setDeviceStates((prev) => {
        const pk = Object.keys(prev)
        const nk = Object.keys(states)
        if (pk.length === nk.length && pk.every((k) => prev[k] === states[k])) return prev
        return states
      })
      const fresh = arr.find((s) => !knownSerialsRef.current.has(s))
      knownSerialsRef.current = new Set(arr)
      onSerialChange?.((prev) => (arr.includes(prev) ? prev : arr[0] ?? ''))
      if (fresh) {
        // новое устройство — тянем инфу сразу, не ждём интервалы
        void (async () => {
          try {
            const raw = (await GetDeviceInfo(fresh)) as Info
            setInfo((prev) => (shallowEqual(prev, raw) ? prev : raw))
          } catch {
            setInfo((prev) => (prev === null ? prev : null))
          }
          try {
            const raw = (await GetExtendedInfo(fresh)) as Info
            setExtInfo((prev) => (shallowEqual(prev, raw) ? prev : raw))
          } catch {
            setExtInfo((prev) => (prev === null ? prev : null))
          }
        })()
      }
    } catch {
      setDeviceList((prev) => (prev.length ? [] : prev))
      setDeviceStates((prev) => (Object.keys(prev).length ? {} : prev))
      if (!serialRef.current) setShotStatus('adb недоступен')
    } finally {
      devicesBusyRef.current = false
    }
  }, [])

  const infoBusyRef = useRef(false)

  const refreshInfo = useCallback(async () => {
    if (infoBusyRef.current) return
    if (!serial) {
      setInfo((prev) => (prev === null ? prev : null))
      return
    }
    infoBusyRef.current = true
    try {
      const raw = (await GetDeviceInfo(serial)) as Info
      setInfo((prev) => (shallowEqual(prev, raw) ? prev : raw))
    } catch {
      setInfo((prev) => (prev === null ? prev : null))
    } finally {
      infoBusyRef.current = false
    }
  }, [serial])

  const extBusyRef = useRef(false)

  const refreshExt = useCallback(async () => {
    if (extBusyRef.current) return
    if (!serial) {
      setExtInfo((prev) => (prev === null ? prev : null))
      return
    }
    extBusyRef.current = true
    try {
      const raw = (await GetExtendedInfo(serial)) as Info
      setExtInfo((prev) => (shallowEqual(prev, raw) ? prev : raw))
    } catch {
      setExtInfo((prev) => (prev === null ? prev : null))
    } finally {
      extBusyRef.current = false
    }
  }, [serial])

  const batteryBusyRef = useRef(false)

  const refreshBattery = useCallback(async () => {
    if (!serial || batteryBusyRef.current) return
    batteryBusyRef.current = true
    try {
      const raw = ((await BatteryStats(serial)) as Info) ?? null
      setBattery((prev) => (shallowEqual(prev, raw) ? prev : raw))
    } catch {
      setBattery((prev) => (prev === null ? prev : null))
    } finally {
      batteryBusyRef.current = false
    }
  }, [serial])

  const togglesBusyRef = useRef(false)

  const refreshToggles = useCallback(async () => {
    if (togglesBusyRef.current) return
    if (!serial) return
    togglesBusyRef.current = true
    try {
      const res = (await GetToggleStates(serial)) as Record<string, string>
      if (!res) return
      const next = {
        wifi: res.wifi === '1',
        data: res.data === '1',
        bt: res.bt === '1',
        night: res.night === '1',
        awake: res.awake === '1',
        plane: res.plane === '1',
        roaming: res.roaming === '1',
        nfc: res.nfc === '1',
        saver: res.saver === '1',
        aod: res.aod === '1',
        location: res.location === '1',
      }
      setToggles((t) =>
        t.wifi === next.wifi &&
        t.data === next.data &&
        t.bt === next.bt &&
        t.night === next.night &&
        t.awake === next.awake &&
        t.plane === next.plane &&
        t.roaming === next.roaming &&
        t.nfc === next.nfc &&
        t.saver === next.saver &&
        t.aod === next.aod &&
        t.location === next.location
          ? t
          : { ...t, ...next },
      )
    } catch {
      /* устройство недоступно — оставляем как есть до следующего опроса */
    } finally {
      togglesBusyRef.current = false
    }
  }, [serial])

  // Единый тик-воркер: одна цепочка setTimeout вместо 4 независимых setInterval.
  // За тик последовательно, с малыми сдвигами: Devices → Info → Toggles → Ext.
  // BatteryStats (тяжёлый dumpsys) — раз в 15 тиков (~30с). Ручные кнопки
  // «Обновить» работают как раньше, мгновенно.
  useEffect(() => {
    let stopped = false
    let timer = 0
    const delay = (ms: number) =>
      new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, ms)
      })
    const worker = async () => {
      // при смене устройства — батарея сразу
      void refreshBattery()
      let tick = 0
      while (!stopped) {
        tick++
        try {
          await refreshDevices()
          if (stopped) return
          await delay(400)
          await refreshInfo()
          if (stopped) return
          await delay(400)
          await refreshToggles()
          if (stopped) return
          await delay(400)
          await refreshExt()
          if (stopped) return
          if (tick % 15 === 0) {
            await delay(400)
            if (stopped) return
            await refreshBattery()
          }
        } catch {
          /* ошибки внутри refresh* уже обработаны */
        }
        await delay(2000)
      }
    }
    void worker()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshDevices, refreshInfo, refreshToggles, refreshExt, refreshBattery])
  const flip = async (key: string, fn: (s: string, on: boolean) => Promise<unknown>) => {
    if (!serial) return
    const next = !toggles[key]
    setToggles((t) => ({ ...t, [key]: next }))
    try {
      const res = await fn(serial, next)
      const text = typeof res === 'string' ? res : ''
      if (text) setShotStatus(text)
      // тумблер не откатываем — реальное состояние придёт из GetToggleStates
      void refreshToggles()
    } catch {
      setToggles((t) => ({ ...t, [key]: !next }))
    }
  }

  const changeBrightness = async (value: number) => {
    setBrightness(value)
    if (!serial) return
    // дебаунс: шлём adb-команду через 250мс после последнего движения слайдера
    window.clearTimeout(brightnessTimer.current)
    brightnessTimer.current = window.setTimeout(async () => {
      try {
        await SetBrightness(serial, value)
        setShotStatus(`Яркость: ${value}`)
      } catch (e) {
        setShotStatus(`Ошибка: ${String(e)}`)
      }
    }, 250)
  }

  const changeRotation = async (next: string) => {
    setRotation(next)
    if (!serial) return
    try {
      await SetRotation(serial, Number(next))
    } catch {
      /* без сети adb просто остаёмся на выбранном значении */
    }
  }

  const changeScreenTimeout = async (next: string) => {
    setScreenTimeout(next)
    if (!serial) return
    try {
      await SetScreenTimeout(serial, Number(next))
      setShotStatus(
        next === '2147483647'
          ? 'Таймаут экрана: никогда'
          : `Таймаут экрана: ${Math.round(Number(next) / 1000)} с`,
      )
    } catch (e) {
      setShotStatus(`Ошибка: ${String(e)}`)
    }
  }

  const changeFontScale = async (next: string) => {
    setFontScale(next)
    if (!serial) return
    try {
      await SetFontScale(serial, next)
      setShotStatus(`Масштаб шрифта: ${next}×`)
    } catch (e) {
      setShotStatus(`Ошибка: ${String(e)}`)
    }
  }

  const applyProfile = async (name: string, label: string) => {
    if (!serial) return
    setProfileBusy(name)
    setShotStatus(`Профиль «${label}»: применение...`)
    try {
      const res = (await ApplyProfile(serial, name)) as unknown
      const text = typeof res === 'string' ? res : ''
      setShotStatus(text ? `Ошибка: ${text}` : `Профиль применён: ${label}`)
    } catch (e) {
      setShotStatus(`Ошибка: ${String(e)}`)
    } finally {
      setProfileBusy('')
    }
  }

  return (
    <div className="device">
      <Card variant="filled">
        <div className="pageToolbar" style={{ padding: 0 }}>
          <Select
            label="Устройство"
            value={serial}
            onChange={(s) => onSerialChange?.(s)}
            options={
              deviceList.length
                ? deviceList.map((s) => {
                    const st = deviceStates[s]
                    return {
                      value: s,
                      label: st && st !== 'device' ? `${s} — ${deviceStateText(st)}` : s,
                    }
                  })
                : [{ value: '', label: 'Нет подключённых устройств' }]
            }
            className="statusSelect"
          />
          {serial && deviceStates[serial] && deviceStates[serial] !== 'device' ? (
            <span className="deviceStateBadge">
              {deviceStateText(deviceStates[serial])}
            </span>
          ) : null}
          <Button
            variant="tonal"
            icon="refresh"
            onClick={() => void refreshDevices()}
          >
            Обновить
          </Button>

          {shotStatus ? <span className="muted">{shotStatus}</span> : null}
        </div>
      </Card>

      <Card variant="filled">
        <div className="pageToolbar" style={{ padding: 0 }}>
          <h3 className="deviceCardTitle">Профили</h3>
          <RefreshIconButton
            label="Обновить состояние тумблеров"
            disabled={!serial}
            onClick={() => void refreshToggles()}
          />
        </div>
        <div className="pageToolbar deviceToggles">
          <Button
            variant="tonal"
            icon="moon"
            busy={profileBusy === 'night'}
            disabled={!serial || profileBusy !== ''}
            onClick={() => void applyProfile('night', 'Ночной')}
          >
            Ночной
          </Button>
          <span className="muted">тусклый, тёмная тема, AOD</span>
          <Button
            variant="tonal"
            icon="corp"
            busy={profileBusy === 'work'}
            disabled={!serial || profileBusy !== ''}
            onClick={() => void applyProfile('work', 'Рабочий')}
          >
            Рабочий
          </Button>
          <span className="muted">стандартные настройки</span>
          <Button
            variant="tonal"
            icon="speed"
            busy={profileBusy === 'game'}
            disabled={!serial || profileBusy !== ''}
            onClick={() => void applyProfile('game', 'Игровой')}
          >
            Игровой
          </Button>
          <span className="muted">максимум яркости, без анимаций, экран не гаснет</span>
        </div>
      </Card>

      <Card variant="filled">
        <div className="pageToolbar" style={{ padding: 0 }}>
          <h3 className="deviceCardTitle">Сеть и связь</h3>
          <RefreshIconButton
            label="Обновить состояние сети"
            disabled={!serial}
            onClick={() => void refreshToggles()}
          />
        </div>
        <div className="pageToolbar deviceToggles">
          <Button
            variant="tonal"
            toggle
            selected={toggles.wifi}
            icon="wifi"
            disabled={!serial}
            onClick={() => void flip('wifi', SetWifi)}
          >
            Wi-Fi
          </Button>
          <Button
            variant="tonal"
            toggle
            selected={toggles.data}
            icon="data"
            disabled={!serial}
            onClick={() => void flip('data', SetData)}
          >
            Сотовая связь
          </Button>
          <Button
            variant="tonal"
            toggle
            selected={toggles.bt}
            icon="lan"
            disabled={!serial}
            onClick={() => void flip('bt', SetBluetooth)}
          >
            Bluetooth
          </Button>
          <Button
            variant="tonal"
            toggle
            selected={toggles.plane}
            icon="public"
            disabled={!serial}
            onClick={() => void flip('plane', SetAirplane)}
          >
            Аэропорт
          </Button>
          <Button
            variant="tonal"
            toggle
            selected={toggles.roaming}
            icon="sim_card"
            disabled={!serial}
            onClick={() => void flip('roaming', SetDataRoaming)}
          >
            Роуминг данных
          </Button>
          <Button
            variant="tonal"
            toggle
            selected={toggles.nfc}
            icon="nfc"
            disabled={!serial}
            onClick={() => void flip('nfc', SetNfc)}
          >
            NFC
          </Button>
          <Button
            variant="tonal"
            toggle
            selected={toggles.hotspot}
            icon="wifi_tethering"
            disabled={!serial}
            onClick={() => void flip('hotspot', SetHotspot)}
          >
            Точка доступа
          </Button>
        </div>
      </Card>

      <Card variant="filled">
        <div className="pageToolbar" style={{ padding: 0 }}>
          <h3 className="deviceCardTitle">Система</h3>
          <RefreshIconButton
            label="Обновить состояние системы"
            disabled={!serial}
            onClick={() => void refreshToggles()}
          />
        </div>
        <div className="pageToolbar deviceToggles">
          <Button
            variant="tonal"
            toggle
            selected={toggles.night}
            icon="moon"
            disabled={!serial}
            onClick={() => void flip('night', SetNightMode)}
          >
            Тёмная тема
          </Button>
          <Button
            variant="tonal"
            toggle
            selected={toggles.awake}
            icon="check"
            disabled={!serial}
            onClick={() => void flip('awake', SetStayAwake)}
          >
            Не спать
          </Button>
          <Button
            variant="tonal"
            toggle
            selected={toggles.saver}
            icon="battery_saver"
            disabled={!serial}
            onClick={() => void flip('saver', SetBatterySaver)}
          >
            Энергосбережение
          </Button>
          <Button
            variant="tonal"
            toggle
            selected={toggles.aod}
            icon="bedtime"
            disabled={!serial}
            onClick={() => void flip('aod', SetAod)}
          >
            Always-On Display
          </Button>
          <Button
            variant="tonal"
            toggle
            selected={toggles.location}
            icon="location_on"
            disabled={!serial}
            onClick={() => void flip('location', SetLocation)}
          >
            Геолокация
          </Button>
        </div>
      </Card>

      <Card variant="filled">
        <div className="pageToolbar" style={{ padding: 0 }}>
          <h3 className="deviceCardTitle">Экран</h3>
          <RefreshIconButton
            label="Обновить состояние устройства"
            disabled={!serial}
            onClick={() => void refreshInfo()}
          />
        </div>
        <div className="pageToolbar">
          <span className="muted">Яркость: {brightness}</span>
          <Slider
            ariaLabel="Яркость"
            min={1}
            max={255}
            value={brightness}
            disabled={!serial}
            style={{ flex: 1 }}
            onChange={(v) => void changeBrightness(v)}
          />

        </div>
        <div className="pageToolbar">
          <span className="muted">Поворот экрана</span>
          <Segmented
            value={rotation}
            onChange={(v) => void changeRotation(v)}
            options={ROTATION_OPTIONS}
            ariaLabel="Поворот экрана"
          />
        </div>
        <div className="deviceSelectGrid">
          <div className="deviceSelectCell">
            <span className="muted">Таймаут экрана</span>
            <Select
              value={screenTimeout}
              onChange={(v) => void changeScreenTimeout(v)}
              options={SCREEN_TIMEOUT_OPTIONS}
              ariaLabel="Таймаут экрана"
            />
          </div>
          <div className="deviceSelectCell">
            <span className="muted">Масштаб шрифта</span>
            <Select
              value={fontScale}
              onChange={(v) => void changeFontScale(v)}
              options={FONT_SCALE_OPTIONS}
              ariaLabel="Масштаб шрифта"
            />
          </div>
        </div>
      </Card>

      <div className="deviceInfoDivider">
        <span className="deviceInfoDividerLabel">Информация</span>
        <RefreshIconButton
          label="Обновить подробную информацию"
          disabled={!serial}
          onClick={() => void refreshExt()}
        />
      </div>

      <Card variant="filled" className="deviceStateCard">
        <div className="pageToolbar" style={{ padding: 0 }}>
          <h3 className="deviceCardTitle">Состояние</h3>
          <RefreshIconButton
            label="Обновить состояние"
            disabled={!serial}
            onClick={() => void refreshInfo()}
          />
        </div>
        <div className="statusCard">
          <Row label="Модель" value={info?.model ?? '—'} />
          <Row label="Бренд" value={info?.brand ?? '—'} />
          <Row label="Android" value={info?.android ?? '—'} />
          <Row label="Батарея" value={info?.battery ? `${info.battery}%` : undefined} />
          <Row label="Температура" value={info?.temp} />
          <Row label="Здоровье" value={info?.health} />
          <Row label="Зарядка" value={info?.charging} />
          <Row label="Uptime" value={info?.uptime} />
          <Row label="IP" value={info?.ip} />
        </div>
      </Card>

      <Card variant="filled" className="deviceStateCard">
        <div className="pageToolbar" style={{ padding: 0 }}>
          <h3 className="deviceCardTitle">Батарея</h3>
          <RefreshIconButton
            label="Обновить батарею"
            disabled={!serial}
            onClick={() => void refreshBattery()}
          />
        </div>
        <div className="statusCard">
          <Row
            label="Заряд"
            value={
              battery?.level && battery.level !== '—' ? `${battery.level}%` : undefined
            }
          />
          <Row label="Температура" value={battery?.temp} />
          <Row label="Ёмкость (расч.)" value={battery?.capacity_mah} />
          <Row label="Экран" value={battery?.screen} />
          <Row label="Wi-Fi" value={battery?.wifi} />
          <Row label="Простой" value={battery?.idle} />
        </div>
      </Card>

      {serial ? (
        <div className="deviceGrid">
          <InfoCard
            title="Экран — подробно"
            rows={[
              ['Разрешение', extInfo?.screen ?? '—'],
              ['Частота', extInfo?.refresh ?? '—'],
            ]}
          />
          <InfoCard
            title="Батарея — подробно"
            rows={[
              ['Ток заряда', extInfo?.battery_current ?? '—'],
              ['Напряжение', extInfo?.battery_voltage ?? '—'],
            ]}
          />
          <InfoCard
            title="Система — подробно"
            rows={[
              ['Android', extInfo?.android ?? '—'],
              ['SDK', extInfo?.sdk ?? '—'],
              ['Патч безопасности', extInfo?.patch ?? '—'],
              ['Ядро', extInfo?.kernel ?? '—'],
              ['Ядра CPU', extInfo?.cores ?? '—'],
              ['Процессор', extInfo?.cpu ?? '—'],
              ['Локаль', extInfo?.locale ?? '—'],
              ['Часовой пояс', extInfo?.timezone ?? '—'],
            ]}
          />
          <InfoCard
            title="Память — подробно"
            rows={[
              ['ОЗУ всего', extInfo?.ram_total ?? '—'],
              ['ОЗУ свободно', extInfo?.ram_free ?? '—'],
              ['Встроенная память', extInfo?.storage_internal ?? '—'],
            ]}
          />
          <InfoCard
            title="Сеть — подробно"
            rows={[
              ['Wi-Fi', extInfo?.wifi_state ?? '—'],
              ['Bluetooth', extInfo?.bt_state ?? '—'],
              ['Устройство', extInfo?.phone_type ?? '—'],
            ]}
          />
        </div>
      ) : (
        <div className="deviceEmpty">Устройство не выбрано</div>
      )}
    </div>
  )
}
