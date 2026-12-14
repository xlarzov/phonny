import { useCallback, useEffect, useRef, useState } from 'react'

import { MaterialSymbol } from '../components/MaterialSymbol'
import { askConfirm } from '../utils/dialog'
import { Button, Card, Checkbox } from '../ui/M3'
import {
  FsDelete,
  FsDeleteMany,
  FsList,
  FsMkdir,
  FsOpenFolder,
  FsPull,
  FsPush,
  FsRename,
  FsStorage,
} from '../wailsjs/go/main/Files'
import '../styles/files.css'

type FsItem = { name: string; type: string; size: string }
type FsStorageInfo = Record<string, string>

const ROOT = '/sdcard'

/** LRU-кэш листингов (stale-while-revalidate): ключ = serial + путь. */
const listingCache = new Map<string, FsItem[]>()
const LISTING_CACHE_LIMIT = 50

const cacheKey = (serial: string, path: string) => serial + '\u0000' + path

const cacheGet = (key: string): FsItem[] | undefined => {
  const v = listingCache.get(key)
  if (v === undefined) return undefined
  listingCache.delete(key)
  listingCache.set(key, v)
  return v
}

const cachePut = (key: string, list: FsItem[]) => {
  listingCache.delete(key)
  listingCache.set(key, list)
  while (listingCache.size > LISTING_CACHE_LIMIT) {
    const oldest = listingCache.keys().next().value
    if (oldest === undefined) break
    listingCache.delete(oldest)
  }
}

const joinPath = (dir: string, name: string) =>
  (dir.endsWith('/') ? dir.slice(0, -1) : dir) + '/' + name

/** "107G" / "45G" / "300M" → человекочитаемое («107 ГБ», «300 МБ»). */
const fmtDfSize = (v: string) => {
  const m = /^([\d.]+)([GMKT])$/i.exec(String(v ?? '').trim())
  if (!m) return v
  const unit = m[2].toUpperCase()
  return `${m[1]} ${unit === 'G' ? 'ГБ' : unit === 'M' ? 'МБ' : unit === 'K' ? 'КБ' : 'Б'}`
}

const parentOf = (path: string) => {
  const p = path.replace(/\/+$/, '')
  const i = p.lastIndexOf('/')
  return i <= 0 ? ROOT : p.slice(0, i) || ROOT
}

export default function Files({ serial }: { serial: string }) {
  const [currentPath, setCurrentPath] = useState(ROOT)
  const [items, setItems] = useState<FsItem[]>([])
  // пути, которому принадлежит показанный список
  const [itemsPath, setItemsPath] = useState(ROOT)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [selected, setSelected] = useState<FsItem | null>(null)
  const [canOpen, setCanOpen] = useState(false)
  const [storage, setStorage] = useState<FsStorageInfo | null>(null)

  // Режим мультивыбора
  const [checked, setChecked] = useState<Set<string>>(() => new Set())

  // История навигации (как в браузере)
  const pathRef = useRef(ROOT)
  const backStack = useRef<string[]>([])
  const forwardStack = useRef<string[]>([])
  const [canBack, setCanBack] = useState(false)
  const [canForward, setCanForward] = useState(false)
  const reqSeq = useRef(0)

  const syncNav = useCallback(() => {
    setCanBack(backStack.current.length > 0)
    setCanForward(forwardStack.current.length > 0)
  }, [])

  /**
   * Переход в target. pushHistory — положить предыдущий путь в «Назад».
   * Оптимистично меняем путь, мгновенно показываем кэш (если есть),
   * затем обновляем список в фоне (stale-while-revalidate).
   */
  const load = useCallback(
    async (target: string, pushHistory: boolean) => {
      const prev = pathRef.current
      if (pushHistory && target !== prev) {
        backStack.current.push(prev)
        forwardStack.current = []
      }
      pathRef.current = target
      setCurrentPath(target)
      setChecked(new Set())
      setSelected(null)
      syncNav()
      if (!serial) {
        setItems([])
        setStatus('')
        return
      }
      const key = cacheKey(serial, target)
      const cached = cacheGet(key)
      if (cached) setItems(cached)
      else setItems([]) // не показываем чужие (устаревшие) строки чужой папки
      setItemsPath(target)
      setBusy(true)
      const seq = ++reqSeq.current
      try {
        const raw = (await FsList(serial, target)) as FsItem[] | undefined
        if (seq !== reqSeq.current) return
        const list = Array.isArray(raw) ? raw : []
        if (pathRef.current !== target) return // ушли с пути, пока грузилось
        cachePut(key, list)
        setItems(list)
        setCanOpen(false)
        setStatus(`${target} · записей: ${list.length}`)
      } catch (e) {
        if (seq !== reqSeq.current) return
        setStatus(`Ошибка: ${String(e)}`)
      } finally {
        if (seq === reqSeq.current) setBusy(false)
      }
    },
    [serial, syncNav],
  )

  useEffect(() => {
    void load(ROOT, false)
  }, [load])

  const loadStorage = useCallback(async () => {
    if (!serial) {
      setStorage(null)
      return
    }
    try {
      const raw = (await FsStorage(serial)) as FsStorageInfo | undefined
      setStorage(raw ?? null)
    } catch {
      setStorage(null)
    }
  }, [serial])

  useEffect(() => {
    void loadStorage()
  }, [loadStorage])

  const goBack = () => {
    const prev = backStack.current.pop()
    if (prev === undefined) return
    forwardStack.current.push(pathRef.current)
    void load(prev, false)
  }

  const goForward = () => {
    const fwd = forwardStack.current.pop()
    if (fwd === undefined) return
    backStack.current.push(pathRef.current)
    void load(fwd, false)
  }

  const crumbs = [{ label: 'sdcard', path: ROOT }]
  if (currentPath !== ROOT) {
    const rest = currentPath.slice(ROOT.length).replace(/^\//, '')
    let acc = ROOT
    for (const seg of rest.split('/').filter(Boolean)) {
      acc = `${acc}/${seg}`
      crumbs.push({ label: seg, path: acc })
    }
  }

  const targetPath = selected ? joinPath(pathRef.current, selected.name) : ''

  const toggleChecked = (name: string) => {
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }


  const checkedItems = items.filter((it) => checked.has(it.name))
  const checkedFiles = checkedItems.filter((it) => it.type !== 'dir')
  const allSelected = items.length > 0 && checked.size === items.length

  const mkdir = async () => {
    if (!serial || busy) return
    const name = window.prompt('Имя новой папки')
    if (!name) return
    setBusy(true)
    setStatus('Создаю папку...')
    try {
      const err = await FsMkdir(serial, pathRef.current, name)
      if (err) setStatus(`Ошибка: ${err}`)
      else {
        setStatus(`Папка создана: ${name}`)
        await load(pathRef.current, false)
      }
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const pull = async (item: FsItem) => {
    if (!serial || busy) return
    setBusy(true)
    setStatus(`Скачиваю ${item.name}...`)
    try {
      const res = await FsPull(serial, joinPath(pathRef.current, item.name))
      if (res) {
        setStatus(`Сохранено: ${res}`)
        setCanOpen(true)
      } else setStatus(`Не удалось скачать: ${item.name}`)
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const upload = async () => {
    if (!serial || busy) return
    setBusy(true)
    setStatus('Выберите файл...')
    try {
      const res = await FsPush(serial, pathRef.current)
      if (res) {
        setStatus(`Загружено: ${res}`)
        await load(pathRef.current, false)
        void loadStorage()
      } else setStatus('')
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!serial || !selected || busy) return
    const ok = await askConfirm(
      'Удаление',
      `Удалить «${selected.name}»? Это действие необратимо.`,
    )
    if (!ok) return
    setBusy(true)
    setStatus(`Удаляю ${selected.name}...`)
    try {
      const err = await FsDelete(serial, targetPath)
      if (err) setStatus(`Ошибка: ${err}`)
      else {
        setStatus(`Удалено: ${selected.name}`)
        await load(pathRef.current, false)
        void loadStorage()
      }
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const rename = async () => {
    if (!serial || !selected || busy) return
    const name = window.prompt('Новое имя', selected.name)
    if (!name || name === selected.name) return
    setBusy(true)
    setStatus(`Переименовываю ${selected.name}...`)
    try {
      const err = await FsRename(serial, targetPath, name)
      if (err) setStatus(`Ошибка: ${err}`)
      else {
        setStatus(`Переименовано: ${selected.name} → ${name}`)
        await load(pathRef.current, false)
      }
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const openFolder = async () => {
    try {
      const err = await FsOpenFolder()
      if (err) setStatus(`Ошибка: ${err}`)
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    }
  }

  const removeMany = async () => {
    if (!serial || busy || checked.size === 0) return
    const n = checked.size
    const ok = await askConfirm(
      'Удаление',
      `Удалить выбранные объекты (${n})? Это действие необратимо.`,
    )
    if (!ok) return
    setBusy(true)
    setStatus(`Удаляю ${n} объект(ов)...`)
    try {
      const paths = checkedItems.map((it) => joinPath(pathRef.current, it.name))
      const err = await FsDeleteMany(serial, paths)
      if (err) setStatus(`Ошибка: ${err}`)
      else setStatus(`Удалено: ${n}`)
      setChecked(new Set())
      await load(pathRef.current, false)
      void loadStorage()
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const pullMany = async () => {
    if (!serial || busy || checkedFiles.length === 0) return
    const files = checkedFiles
    const skippedDirs = checked.size - files.length
    setBusy(true)
    setStatus(`Скачиваю ${files.length} файл(ов)...`)
    let done = 0
    try {
      for (const it of files) {
        try {
          const res = await FsPull(serial, joinPath(pathRef.current, it.name))
          if (res) done++
        } catch {
          // неудачный файл пропускаем, качаем остальные
        }
      }
      const parts = [`Скачано ${done} файл(ов)`]
      if (skippedDirs > 0) parts.push(`папки пропущены (${skippedDirs})`)
      setStatus(parts.join(' · '))
      if (done > 0) setCanOpen(true)
    } finally {
      setBusy(false)
    }
  }

  const onRowClick = (item: FsItem) => {
    // pathRef.current — авторитетный путь (state может отставать при быстрых кликах)
    if (item.type === 'dir') {
      const target = joinPath(pathRef.current, item.name)
      if (target === pathRef.current) return
      void load(target, true)
    } else {
      setSelected((prev) => (prev?.name === item.name ? null : item))
    }
  }

  return (
    <div className="files">
      <Card variant="filled">
        {storage && storage.total !== '—' ? (
          <div className="filesStorage">
            <div className="filesStorageBar">
              <div
                className="filesStorageFill"
                style={{
                  width: `${Math.min(100, Math.max(0, Number(storage.percent) || 0))}%`,
                }}
              />
            </div>
            <div className="filesStorageLabel">
              {fmtDfSize(storage.used)} из {fmtDfSize(storage.total)} занято,
              свободно {fmtDfSize(storage.free)}
              {storage.percent !== '—' ? ` (${storage.percent}%)` : ''}
            </div>
          </div>
        ) : null}
        <div className="filesPathbar">
          <Button
            variant="tonal"
            icon="chevron"
            disabled={!canBack || busy}
            onClick={goBack}
          >
            Назад
          </Button>
          <Button
            variant="tonal"
            icon="arrowForward"
            disabled={!canForward || busy}
            onClick={goForward}
          >
            Вперёд
          </Button>
          <Button
            variant="tonal"
            icon="arrowUp"
            disabled={pathRef.current === ROOT}
            onClick={() => void load(parentOf(pathRef.current), true)}
          >
            Вверх
          </Button>
          <div className="filesCrumbs">
            {crumbs.map((c, i) => (
              <span key={c.path} className="filesCrumbItem">
                {i > 0 ? <span className="filesCrumbSep">/</span> : null}
                <button
                  type="button"
                  className="filesCrumb"
                  data-current={i === crumbs.length - 1 || undefined}
                  onClick={() => void load(c.path, true)}
                >
                  {c.label}
                </button>
              </span>
            ))}
          </div>
        </div>
        <div className="filesToolbar">
          <span className="filesSelCount">
            {checked.size > 0 ? `Выбрано: ${checked.size}` : ''}
          </span>
          <Button
            variant="tonal"
            icon="refresh"
            busy={busy}
            onClick={() => void load(pathRef.current, false)}
          >
            Обновить
          </Button>
          <Button
            variant="tonal"
            icon={allSelected ? 'close' : 'check'}
            disabled={busy || items.length === 0}
            onClick={() =>
              allSelected ? setChecked(new Set()) : setChecked(new Set(items.map((it) => it.name)))
            }
          >
            {allSelected ? 'Снять все' : 'Выбрать все'}
          </Button>
          <Button
            variant="tonal"
            icon="download"
            disabled={busy || checkedFiles.length === 0}
            onClick={() => void pullMany()}
          >
            Скачать ({checkedFiles.length})
          </Button>
          <Button
            variant="tonal"
            icon="delete"
            disabled={busy || checked.size === 0}
            onClick={() => void removeMany()}
          >
            Удалить ({checked.size})
          </Button>
          <Button
            variant="tonal"
            icon="add"
            disabled={busy}
            onClick={() => void mkdir()}
          >
            Создать папку
          </Button>
          <Button
            variant="tonal"
            icon="download"
            disabled={busy || !selected}
            onClick={() => selected && void pull(selected)}
          >
            Скачать
          </Button>
          <Button
            variant="tonal"
            icon="upload"
            disabled={busy}
            onClick={() => void upload()}
          >
            Загрузить
          </Button>
          <Button
            variant="tonal"
            icon="delete"
            disabled={busy || !selected}
            onClick={() => void remove()}
          >
            Удалить
          </Button>
          <Button
            variant="tonal"
            icon="edit"
            disabled={busy || !selected}
            onClick={() => void rename()}
          >
            Переименовать
          </Button>
        </div>
        <div className="filesStatus">
          <span className="filesStatusText">{status}</span>
          {canOpen ? (
            <Button
              variant="text"
              icon="openInNew"
              onClick={() => void openFolder()}
            >
              Открыть папку
            </Button>
          ) : null}
        </div>
      </Card>

      {!serial ? (
        <div className="filesEmpty">Устройство не выбрано</div>
      ) : busy && items.length === 0 ? (
        <div className="filesEmpty">Загрузка…</div>
      ) : items.length === 0 ? (
        <div className="filesEmpty">Пусто</div>
      ) : (
        <div className="filesList">
          {items.map((item) => {
            const isChecked = checked.has(item.name)
            return (
              <div
                key={item.name}
                className="fsRow"
                data-type={item.type}
                data-clickable={item.type === 'dir' || undefined}
                data-selected={
                  (isChecked || selected?.name === item.name) || undefined
                }
                role="button"
                tabIndex={0}
                onClick={() => onRowClick(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onRowClick(item)
                  }
                }}
                onDoubleClick={() => {
                  if (item.type === 'file') void pull(item)
                }}
              >
                <span
                  className="fsRowCheck"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Checkbox
                    checked={isChecked}
                    onChange={() => toggleChecked(item.name)}
                    label={`Выбрать ${item.name}`}
                  />
                </span>
                <span className="fsRowIcon">
                  <MaterialSymbol
                    name={item.type === 'dir' ? 'folder' : 'textFields'}
                  />
                </span>
                <span className="fsRowName">{item.name}</span>
                <span className="fsRowSize">{item.size}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
