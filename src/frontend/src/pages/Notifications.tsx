import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { NotificationsCopyAll, NotificationsDump } from '../wailsjs/go/main/Notifications'
import { AppIcon, AppLabel } from '../wailsjs/go/main/Icons'
import { checkIconsReady, ensureIcons, onIconsUpdated } from '../utils/iconsExport'
import { Button, TextField } from '../ui/M3'
import '../styles/notifications.css'

type Note = { pkg: string; title: string; text: string; when: string }

const ICON_CHUNK = 32

export default function Notifications({ serial = '' }: { serial?: string }) {
  const [items, setItems] = useState<Note[]>([])
  const [filter, setFilter] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const [icons, setIcons] = useState<Record<string, string>>({})
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [iconsReady, setIconsReady] = useState(true)
  const [iconsBusy, setIconsBusy] = useState(false)
  const knownRef = useRef<Set<string>>(new Set())
  const busyRef = useRef(false)
  const itemsRef = useRef<Note[]>([])

  const loadIcons = useCallback(async (notes: Note[]) => {
    const pkgs = Array.from(new Set(notes.map((n) => n.pkg).filter(Boolean))).filter(
      (p) => !knownRef.current.has(p),
    )
    if (pkgs.length === 0) return
    pkgs.forEach((p) => knownRef.current.add(p))
    // Один батч по всем новым pkg, внутри — чанки по 32 параллельно.
    const chunks: string[][] = []
    for (let i = 0; i < pkgs.length; i += ICON_CHUNK) {
      chunks.push(pkgs.slice(i, i + ICON_CHUNK))
    }
    const iconEntries: (readonly [string, string])[] = []
    const labelEntries: (readonly [string, string])[] = []
    await Promise.all(
      chunks.map(async (chunk) => {
        const [ic, lb] = await Promise.all([
          Promise.all(chunk.map(async (p) => [p, String((await AppIcon(p)) ?? '')] as const)),
          Promise.all(chunk.map(async (p) => [p, String((await AppLabel(p)) ?? '')] as const)),
        ])
        iconEntries.push(...ic)
        labelEntries.push(...lb)
      }),
    )
    setIcons((prev) => ({ ...prev, ...Object.fromEntries(iconEntries) }))
    setLabels((prev) => ({ ...prev, ...Object.fromEntries(labelEntries) }))
  }, [])

  const load = useCallback(async () => {
    if (!serial || busyRef.current) return
    busyRef.current = true
    setLoading(true)
    try {
      const res = await NotificationsDump(serial)
      const notes: Note[] = Array.isArray(res)
        ? res
            .filter((n) => n && typeof n === 'object')
            .map((n) => ({
              pkg: String(n.pkg ?? ''),
              title: String(n.title ?? ''),
              text: String(n.text ?? ''),
              when: String(n.when ?? ''),
            }))
        : []
      setItems(notes)
      itemsRef.current = notes
      void loadIcons(notes)
      setStatus(
        `Уведомлений: ${notes.length} · обновлено ${new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}`,
      )
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    } finally {
      busyRef.current = false
      setLoading(false)
    }
  }, [serial])

  useEffect(() => {
    if (!serial) {
      setItems([])
      setStatus('')
      return
    }
    void load()
    const timer = setInterval(() => void load(), 10000)
    return () => clearInterval(timer)
  }, [load])

  // После экспорта иконок (в любой вкладке) — сбросить локальные кэши
  // и перезагрузить иконки/названия для текущих уведомлений.
  const resetIconCaches = useCallback(() => {
    knownRef.current.clear()
    setIcons({})
    setLabels({})
    setIconsReady(true)
    void loadIcons(itemsRef.current)
  }, [loadIcons])

  useEffect(() => onIconsUpdated(resetIconCaches), [resetIconCaches])

  // Статус готовности иконок при монтировании.
  useEffect(() => {
    let alive = true
    checkIconsReady()
      .then((r) => {
        if (alive) setIconsReady(r)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const exportIcons = async () => {
    if (iconsBusy) return
    setIconsBusy(true)
    try {
      await ensureIcons(serial, setStatus)
      setIconsReady(await checkIconsReady().catch(() => false))
    } finally {
      setIconsBusy(false)
    }
  }

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (!q) return items
    return items.filter((n) => `${n.pkg} ${n.title} ${n.text}`.toLowerCase().includes(q))
  }, [items, filter])

  const copyAll = async () => {
    try {
      const res = await NotificationsCopyAll(serial)
      const text = typeof res === 'string' ? res : String(res ?? '')
      await navigator.clipboard.writeText(text)
      setStatus(text ? 'Дамп скопирован в буфер обмена.' : 'Дамп пуст — копировать нечего.')
    } catch (e) {
      setStatus(`Не удалось скопировать: ${String(e)}`)
    }
  }

  return (
    <div className="page ntPage">
      <div className="ntToolbar">
        <Button variant="tonal" icon="refresh" busy={loading} onClick={() => void load()}>
          Обновить
        </Button>
        <TextField
          value={filter}
          onChange={setFilter}
          placeholder="Фильтр по приложению/тексту…"
          className="ntSearch"
          ariaLabel="Фильтр уведомлений"
          spellCheck={false}
        />
        <Button variant="tonal" onClick={() => void copyAll()}>
          Копировать всё
        </Button>
        {serial && !iconsReady ? (
          <>
            <span className="ntIconsBadge">Иконки не загружены</span>
            <Button
              variant="tonal"
              icon="palette"
              busy={iconsBusy}
              onClick={() => void exportIcons()}
            >
              Экспортировать
            </Button>
          </>
        ) : null}
      </div>
      {status ? <p className="ntStatus">{status}</p> : null}
      <div className="ntList">
        {!serial ? (
          <p className="ntEmpty">Устройство не выбрано</p>
        ) : shown.length === 0 ? (
          <p className="ntEmpty">Нет уведомлений</p>
        ) : (
          shown.map((n, i) => {
            const icon = icons[n.pkg]
            const label = labels[n.pkg]
            return (
              <div className="ntItem" key={`${n.pkg}-${i}`}>
                {icon ? (
                  <img className="ntIcon" src={icon} alt="" draggable={false} />
                ) : (
                  <span className="ntIcon ntIconFallback" aria-hidden="true">
                    {(n.pkg[0] || '?').toUpperCase()}
                  </span>
                )}
                <div className="ntMain">
                  <span className="ntPkg">{label || n.pkg}</span>
                  <span className="ntTitle">{n.title}</span>
                  {n.text ? <span className="ntText">{n.text}</span> : null}
                </div>
                {n.when ? <span className="ntWhen">{n.when}</span> : null}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
