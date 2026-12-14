import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  RamInfo,
  RamKill,
  RamProcesses,
} from '../wailsjs/go/main/Analytics'
import {
  ApkClear,
  ApkDisable,
  ApkEnable,
  ApkExtract,
  ApkGrant,
  ApkInstall,
  ApkLaunch,
  ApkList,
  ApkPermissions,
  ApkRevoke,
  ApkStop,
  ApkUninstall,
} from '../wailsjs/go/main/Tools'
import { AppIcon, AppLabel } from '../wailsjs/go/main/Icons'
import { askConfirm } from '../utils/dialog'
import { checkIconsReady, ensureIcons, onIconsUpdated } from '../utils/iconsExport'
import { MaterialSymbol } from '../components/MaterialSymbol'
import { Button, Card, IconButton, Segmented, TextField } from '../ui/M3'
import '../styles/apps.css'

type AppEntry = { name: string; disabled?: string; label?: string }

type PermEntry = { name: string; granted?: string }

type RamInfoEntry = Record<string, any>

type ProcEntry = { name?: string; pid?: number | string; pss_kb?: number | string }

const RAM_POLL_MS = 15000
const RAM_TOP_N = 50

function formatMbToGb(mb: number): string {
  return `${(mb / 1024).toFixed(1)} ГБ`
}

function formatPss(kb: number): string {
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} МБ`
  return `${kb} КБ`
}

const APP_FILTERS = [
  { value: 'user', label: 'Пользовательские' },
  { value: 'system', label: 'Системные' },
  { value: 'all', label: 'Все' },
  { value: 'disabled', label: 'Отключённые' },
] as const

type AppFilter = (typeof APP_FILTERS)[number]['value']

const VISIBLE_PAGE = 150

const ICON_CHUNK = 32
const ICON_PARALLEL = 3

// Пул из до ICON_PARALLEL воркеров поверх чанков имён. processChunk
// возвращает false, чтобы остановить пул (alive-защита).
async function runChunksInParallel(
  names: string[],
  processChunk: (chunk: string[]) => Promise<boolean>,
): Promise<void> {
  const chunks: string[][] = []
  for (let i = 0; i < names.length; i += ICON_CHUNK) {
    chunks.push(names.slice(i, i + ICON_CHUNK))
  }
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(ICON_PARALLEL, chunks.length) }, async () => {
      while (next < chunks.length) {
        const chunk = chunks[next++]
        const ok = await processChunk(chunk)
        if (!ok) return
      }
    }),
  )
}

export default function Apps({ serial = '' }: { serial?: string }) {
  // --- Приложения ---
  const [appFilter, setAppFilter] = useState<AppFilter>('user')
  const [appSearch, setAppSearch] = useState('')
  const [apps, setApps] = useState<AppEntry[] | null>(null)
  const [appsStatus, setAppsStatus] = useState('')
  const [appsBusy, setAppsBusy] = useState(false)

  const loadApps = async (filter: AppFilter) => {
    if (appsBusy) return
    if (!serial) {
      setAppsStatus('Устройство не выбрано')
      return
    }
    setAppsBusy(true)
    setAppsStatus('Загрузка...')
    try {
      const raw = (await ApkList(serial, filter)) as AppEntry[] | undefined
      const list = Array.isArray(raw) ? raw : []
      setApps(list)
      setAppsStatus(list.length ? `Найдено: ${list.length}` : 'Список пуст')
    } catch (e) {
      setAppsStatus(`Ошибка: ${String(e)}`)
    } finally {
      setAppsBusy(false)
    }
  }

  const visibleApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase()
    if (!apps) return null
    if (!q) return apps
    return apps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.label || '').toLowerCase().includes(q),
    )
  }, [apps, appSearch])

  // Дешёвая «псевдовиртуализация»: рендерим первые VISIBLE_PAGE строк,
  // остальное — по кнопке «Показать все».
  const [visibleLimit, setVisibleLimit] = useState(VISIBLE_PAGE)
  const displayedApps = useMemo(
    () => (visibleApps ? visibleApps.slice(0, visibleLimit) : null),
    [visibleApps, visibleLimit],
  )
  const resetVisibleLimit = useCallback(
    () => setVisibleLimit(VISIBLE_PAGE),
    [],
  )

  // Иконки и имена — батчами по видимым (AppIcon/AppLabel кэшируются в Go).
  const [icons, setIcons] = useState<Record<string, string>>({})
  const [labels, setLabels] = useState<Record<string, string>>({})
  // Счётчик сбросов кэша: после экспорта заставляет батч-загрузку
  // иконок (Приложения и ОЗУ) отработать заново. Объявлен ДО эффектов,
  // которые используют его в deps (иначе TDZ).
  const [iconsEpoch, setIconsEpoch] = useState(0)
  const fetchedRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (!displayedApps) return
    const todo = displayedApps
      .map((a) => a.name)
      .filter((n) => !fetchedRef.current.has(n))
    if (!todo.length) return
    todo.forEach((n) => fetchedRef.current.add(n))
    let alive = true
    void runChunksInParallel(todo, async (chunk) => {
      const [iconRes, labelRes] = await Promise.all([
        Promise.all(chunk.map((p) => Promise.resolve(AppIcon(p)).catch(() => ''))),
        Promise.all(chunk.map((p) => Promise.resolve(AppLabel(p)).catch(() => ''))),
      ])
      if (!alive) return false
      setIcons((prev) => {
        const next = { ...prev }
        chunk.forEach((p, j) => {
          next[p] = typeof iconRes[j] === 'string' ? iconRes[j] : ''
        })
        return next
      })
      setLabels((prev) => {
        const next = { ...prev }
        chunk.forEach((p, j) => {
          next[p] = typeof labelRes[j] === 'string' ? labelRes[j] : ''
        })
        return next
      })
      return true
    })
    return () => {
      alive = false
    }
  }, [displayedApps, iconsEpoch])

  const appAction = async (
    fn: (s: string, pkg: string) => Promise<unknown>,
    pkg: string,
    ok: string,
    confirmText?: string,
  ) => {
    if (!serial) {
      setAppsStatus('Устройство не выбрано')
      return
    }
    if (confirmText && !(await askConfirm('Приложения', confirmText))) return
    setAppsStatus(`${pkg}: выполняю...`)
    try {
      const res = await fn(serial, pkg)
      const err = typeof res === 'string' ? res.trim() : ''
      if (err) {
        setAppsStatus(`Ошибка: ${pkg}: ${err}`)
      } else {
        setAppsStatus(`${pkg}: ${ok}`)
        void loadApps(appFilter)
      }
    } catch (e) {
      setAppsStatus(`Ошибка: ${String(e)}`)
    }
  }

  const installApk = async () => {
    if (appsBusy) return
    if (!serial) {
      setAppsStatus('Устройство не выбрано')
      return
    }
    setAppsBusy(true)
    setAppsStatus('Установка...')
    try {
      const res = (await ApkInstall(serial)) as unknown
      const text = typeof res === 'string' ? res.trim() : ''
      setAppsStatus(text || 'Установка отменена')
    } catch (e) {
      setAppsStatus(`Ошибка: ${String(e)}`)
    } finally {
      setAppsBusy(false)
    }
  }

  // --- Экспорт иконок (хелпер iconexport) ---
  const [iconsBusy, setIconsBusy] = useState(false)
  const [iconsStatus, setIconsStatus] = useState('')
  // Готовы ли иконки (labels.txt + PNG в папке icons) — для бейджа.
  const [iconsReady, setIconsReady] = useState(true)

  const resetIconCaches = useCallback(() => {
    fetchedRef.current.clear()
    setIcons({})
    setLabels({})
    setIconsEpoch((e) => e + 1)
    setIconsReady(true)
  }, [])

  // После экспорта (в любой вкладке) — сбросить локальные кэши иконок.
  useEffect(() => onIconsUpdated(resetIconCaches), [resetIconCaches])

  // Статус готовности иконок при смене устройства.
  useEffect(() => {
    if (!serial) return
    let alive = true
    checkIconsReady()
      .then((r) => {
        if (alive) setIconsReady(r)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [serial])

  // Авто-экспорт иконок при первом открытии вкладки «Приложения»:
  // одна попытка на устройство за сессию (даже при ошибке).
  const autoExportTriedRef = useRef('')
  const appFilterRef = useRef(appFilter)
  appFilterRef.current = appFilter
  useEffect(() => {
    if (!serial) return
    if (autoExportTriedRef.current === serial) return
    autoExportTriedRef.current = serial
    let alive = true
    const run = async () => {
      setIconsBusy(true)
      try {
        const ok = await ensureIcons(serial, (t) => {
          if (alive) setIconsStatus(t)
        })
        if (ok && alive) void loadApps(appFilterRef.current)
      } finally {
        if (alive) setIconsBusy(false)
      }
    }
    void run()
    return () => {
      alive = false
    }
  }, [serial])

  const exportIcons = async () => {
    if (iconsBusy) return
    setIconsBusy(true)
    try {
      await ensureIcons(serial, setIconsStatus)
    } finally {
      setIconsBusy(false)
    }
  }

  // --- Извлечение APK ---
  const [extractPkg, setExtractPkg] = useState('')

  const extractApk = async (pkg: string) => {
    if (extractPkg) return
    if (!serial) {
      setAppsStatus('Устройство не выбрано')
      return
    }
    setExtractPkg(pkg)
    try {
      const res = (await ApkExtract(serial, pkg)) as unknown
      const text = typeof res === 'string' ? res.trim() : ''
      setAppsStatus(
        text.startsWith('Ошибка') || text.startsWith('Не удалось')
          ? `Ошибка: ${text}`
          : `APK сохранён: ${text || pkg}`,
      )
    } catch (e) {
      setAppsStatus(`Ошибка: ${String(e)}`)
    } finally {
      setExtractPkg('')
    }
  }

  // --- Разрешения ---
  const [permPkg, setPermPkg] = useState('')
  const [perms, setPerms] = useState<PermEntry[] | null>(null)
  const [permBusy, setPermBusy] = useState(false)
  const [permStatus, setPermStatus] = useState('')

  const loadPerms = async (pkg: string) => {
    const p = pkg.trim()
    if (permBusy || !p) return
    if (!serial) {
      setPermStatus('Устройство не выбрано')
      return
    }
    setPermBusy(true)
    setPermStatus('Загрузка...')
    try {
      const raw = (await ApkPermissions(serial, p)) as PermEntry[] | undefined
      const list = Array.isArray(raw) ? raw : []
      setPerms(list)
      setPermStatus(list.length ? `Разрешений: ${list.length}` : 'Список пуст')
    } catch (e) {
      setPermStatus(`Ошибка: ${String(e)}`)
    } finally {
      setPermBusy(false)
    }
  }

  const permToggle = async (perm: string, grant: boolean) => {
    const p = permPkg.trim()
    if (permBusy || !p) return
    if (!serial) {
      setPermStatus('Устройство не выбрано')
      return
    }
    setPermBusy(true)
    setPermStatus(`${perm}: ${grant ? 'разрешаю' : 'запрещаю'}...`)
    try {
      const fn = grant ? ApkGrant : ApkRevoke
      const res = (await fn(serial, p, perm)) as unknown
      const err = typeof res === 'string' ? res.trim() : ''
      if (err) {
        setPermStatus(`Ошибка: ${err}`)
      } else {
        setPermStatus('')
        await loadPerms(p)
      }
    } catch (e) {
      setPermStatus(`Ошибка: ${String(e)}`)
    } finally {
      setPermBusy(false)
    }
  }

  // --- Оперативная память (перенесено из «Анализа») ---
  const [ram, setRam] = useState<RamInfoEntry | null>(null)
  const [procs, setProcs] = useState<ProcEntry[]>([])
  const [ramBusy, setRamBusy] = useState(false)
  const [ramSearch, setRamSearch] = useState('')
  const ramBusyRef = useRef(false)

  const refreshRam = useCallback(async () => {
    if (!serial || ramBusyRef.current) return
    ramBusyRef.current = true
    setRamBusy(true)
    try {
      const [info, procsRaw] = await Promise.all([
        RamInfo(serial),
        RamProcesses(serial),
      ])
      setRam((info as RamInfoEntry) ?? null)
      setProcs(Array.isArray(procsRaw) ? (procsRaw as ProcEntry[]) : [])
    } catch {
      setRam(null)
      setProcs([])
    } finally {
      ramBusyRef.current = false
      setRamBusy(false)
    }
  }, [serial])

  useEffect(() => {
    if (!serial) return
    void refreshRam()
    const id = setInterval(() => void refreshRam(), RAM_POLL_MS)
    return () => clearInterval(id)
  }, [serial, refreshRam])

  const killProc = useCallback(
    async (name: string) => {
      if (!serial || !name) return
      if (!(await askConfirm('Приложения', `Остановить процесс?\n\n${name}`)))
        return
      try {
        const res = await RamKill(serial, name)
        const err = typeof res === 'string' ? res.trim() : ''
        if (err) setAppsStatus(`Ошибка: ${name}: ${err}`)
        else setAppsStatus(`${name}: остановлено`)
      } catch (e) {
        setAppsStatus(`Ошибка: ${String(e)}`)
      }
      void refreshRam()
    },
    [serial, refreshRam],
  )

  const totalMb = Number(ram?.ram_total_mb ?? 0) || 0
  const usedMb = Number(ram?.ram_used_mb ?? 0) || 0
  const usedPct = totalMb > 0 ? Math.min(100, (usedMb / totalMb) * 100) : 0

  const visibleProcs = useMemo(() => {
    const q = ramSearch.trim().toLowerCase()
    const sorted = [...procs].sort(
      (a, b) => (Number(b.pss_kb) || 0) - (Number(a.pss_kb) || 0),
    )
    const filtered = q
      ? sorted.filter((p) => String(p.name ?? '').toLowerCase().includes(q))
      : sorted
    return filtered.slice(0, RAM_TOP_N)
  }, [procs, ramSearch])

  // Иконки для процессов (AppIcon кэшируется в Go; pkg = имя процесса).
  useEffect(() => {
    const names = visibleProcs
      .map((p) => String(p.name ?? ''))
      .filter((n) => n && !fetchedRef.current.has(n))
    if (!names.length) return
    names.forEach((n) => fetchedRef.current.add(n))
    let alive = true
    void runChunksInParallel(names, async (chunk) => {
      const iconRes = await Promise.all(
        chunk.map((p) => Promise.resolve(AppIcon(p)).catch(() => '')),
      )
      if (!alive) return false
      setIcons((prev) => {
        const next = { ...prev }
        chunk.forEach((p, j) => {
          next[p] = typeof iconRes[j] === 'string' ? iconRes[j] : ''
        })
        return next
      })
      return true
    })
    return () => {
      alive = false
    }
  }, [visibleProcs, iconsEpoch])

  return (
    <div className="apps">
      <Card variant="filled">
        <div className="apCard">
          <div className="apHeader">
            <span className="apTitle">Оперативная память</span>
            <span className="apHint">процессы по PSS (топ-50)</span>
          </div>
          {ram ? (
            <>
              <div className="apBar">
                <div
                  className="apBarFill"
                  style={{ width: `${usedPct}%` }}
                />
              </div>
              <div className="apRamSummary">
                Использовано {formatMbToGb(usedMb)} из{' '}
                {formatMbToGb(totalMb)} ({Math.round(usedPct)}%)
              </div>
            </>
          ) : (
            <div className="muted">Данные не загружены</div>
          )}
          <div className="apRow">
            <TextField
              value={ramSearch}
              onChange={setRamSearch}
              label="Поиск"
              placeholder="имя процесса"
              mono
              ariaLabel="Поиск по процессам"
            />
            <Button
              variant="filled"
              icon="refresh"
              busy={ramBusy}
              onClick={() => void refreshRam()}
            >
              Обновить
            </Button>
            <span className="muted">обновление каждые 15 с</span>
          </div>
          <div className="apList">
            {visibleProcs.length === 0 ? (
              <div className="apEmpty">
                {procs.length
                  ? 'Ничего не найдено по запросу.'
                  : 'Список процессов пуст.'}
              </div>
            ) : (
              visibleProcs.map((p, i) => {
                const name = String(p.name ?? '')
                const icon = icons[name]
                const initial = name.charAt(0).toUpperCase()
                return (
                  <div className="apItem" key={`${name}-${p.pid ?? i}`}>
                    <span className="apIcon" aria-hidden="true">
                      {icon ? (
                        <img src={icon} alt="" width="34" height="34" />
                      ) : (
                        <span className="apIconFallback">{initial}</span>
                      )}
                    </span>
                    <span className="apMeta">
                      <span className="apName" title={name}>
                        {name || '(без имени)'}
                      </span>
                      <span className="apPkgRow">
                        <span className="apPkg">pid {p.pid ?? '—'}</span>
                      </span>
                    </span>
                    <span className="apProcPss">
                      {formatPss(Number(p.pss_kb) || 0)}
                    </span>
                    <IconButton
                      className="apActionBtn"
                      variant="standard"
                      icon="pause"
                      label="Остановить процесс"
                      onClick={() => void killProc(name)}
                    />
                  </div>
                )
              })
            )}
          </div>
        </div>
      </Card>

      <Card variant="filled">
        <div className="apCard">
          <div className="apHeader">
            <span className="apTitle">Приложения</span>
            <span className="apHint">пакеты на устройстве (user 0)</span>
            {serial && !iconsReady ? (
              <span className="apIconBadgeRow">
                <span className="apBadge">Иконки не загружены</span>
                <Button
                  variant="text"
                  icon="palette"
                  busy={iconsBusy}
                  onClick={() => void exportIcons()}
                >
                  Экспортировать
                </Button>
              </span>
            ) : null}
          </div>
          <div className="apRow">
            <Segmented<AppFilter>
              value={appFilter}
              options={APP_FILTERS.map((f) => ({
                value: f.value,
                label: f.label,
                disabled: appsBusy,
              }))}
              onChange={(next) => {
                setAppFilter(next)
                setApps(null)
                setAppsStatus('')
                resetVisibleLimit()
                void loadApps(next)
              }}
              ariaLabel="Фильтр приложений"
            />
            <Button
              variant="tonal"
              icon="palette"
              busy={iconsBusy}
              onClick={() => void exportIcons()}
            >
              Экспорт иконок и названий
            </Button>
          </div>
          {iconsStatus ? <p className="apStatus">{iconsStatus}</p> : null}
          <div className="apRow">
            <TextField
              value={appSearch}
              onChange={(v) => {
                setAppSearch(v)
                resetVisibleLimit()
              }}
              label="Поиск"
              placeholder="имя пакета или приложения"
              mono
              ariaLabel="Поиск по приложению"
            />
            <Button
              variant="filled"
              icon="refresh"
              busy={appsBusy}
              onClick={() => void loadApps(appFilter)}
            >
              Обновить
            </Button>
            <Button
              variant="tonal"
              icon="upload"
              busy={appsBusy}
              onClick={() => void installApk()}
            >
              Установить APK…
            </Button>
            {appsStatus ? <span className="muted">{appsStatus}</span> : null}
          </div>
          <div className="apLegend" aria-hidden="true">
            <span className="apLegendItem">
              <MaterialSymbol name="play" />
              Запустить
            </span>
            <span className="apLegendItem">
              <MaterialSymbol name="pause" />
              Остановить
            </span>
            <span className="apLegendItem">
              <MaterialSymbol name="power" />
              Отключить
            </span>
            <span className="apLegendItem">
              <MaterialSymbol name="check" />
              Включить
            </span>
            <span className="apLegendItem">
              <MaterialSymbol name="data" />
              Очистить данные
            </span>
            <span className="apLegendItem">
              <MaterialSymbol name="delete" />
              Удалить
            </span>
            <span className="apLegendItem">
              <MaterialSymbol name="download" />
              Извлечь APK
            </span>
          </div>
          <div className="apList">
            {displayedApps === null ? (
              <div className="apEmpty">
                Выберите фильтр или нажмите «Обновить».
              </div>
            ) : displayedApps.length === 0 ? (
              <div className="apEmpty">
                {apps && apps.length
                  ? 'Ничего не найдено по запросу.'
                  : 'Список пуст.'}
              </div>
            ) : (
              <>
                {displayedApps.map((app) => {
                const disabled = app.disabled === '1'
                const icon = icons[app.name]
                const label = app.label || labels[app.name] || ''
                const initial = (label || app.name).charAt(0).toUpperCase()
                return (
                  <div className="apItem" key={app.name}>
                    <span className="apIcon" aria-hidden="true">
                      {icon ? (
                        <img src={icon} alt="" width="34" height="34" />
                      ) : (
                        <span className="apIconFallback">{initial}</span>
                      )}
                    </span>
                    <span className="apMeta">
                      <span
                        className="apName apNameClickable"
                        title={`${app.name} — клик: подставить в «Разрешения»`}
                        role="button"
                        tabIndex={0}
                        onClick={() => setPermPkg(app.name)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setPermPkg(app.name)
                          }
                        }}
                      >
                        {label || app.name}
                      </span>
                      <span className="apPkgRow">
                        <span className="apPkg">{app.name}</span>
                        {disabled ? (
                          <span className="apBadge">отключено</span>
                        ) : null}
                      </span>
                    </span>
                    <span className="apActions">
                      <IconButton
                        className="apActionBtn"
                        variant="standard"
                        icon="play"
                        label="Запустить"
                        disabled={disabled}
                        onClick={() =>
                          void appAction(ApkLaunch, app.name, 'запущено')
                        }
                      />
                      <IconButton
                        className="apActionBtn"
                        variant="standard"
                        icon="pause"
                        label="Остановить"
                        onClick={() =>
                          void appAction(ApkStop, app.name, 'остановлено')
                        }
                      />
                      {disabled ? (
                        <IconButton
                          className="apActionBtn"
                          variant="standard"
                          icon="check"
                          label="Включить"
                          toggle
                          selected
                          onClick={() =>
                            void appAction(ApkEnable, app.name, 'включено')
                          }
                        />
                      ) : (
                        <IconButton
                          className="apActionBtn"
                          variant="standard"
                          icon="power"
                          label="Отключить"
                          onClick={() =>
                            void appAction(
                              ApkDisable,
                              app.name,
                              'отключено (заморожено)',
                            )
                          }
                        />
                      )}
                      <IconButton
                        className="apActionBtn"
                        variant="standard"
                        icon="data"
                        label="Очистить данные"
                        onClick={() =>
                          void appAction(
                            ApkClear,
                            app.name,
                            'данные очищены',
                            `Очистить все данные ${app.name}?`,
                          )
                        }
                      />
                      <IconButton
                        className="apActionBtn"
                        variant="standard"
                        icon="delete"
                        label="Удалить"
                        onClick={() =>
                          void appAction(
                            ApkUninstall,
                            app.name,
                            'удалено для текущего пользователя',
                            `Удалить ${app.name} для текущего пользователя (user 0)?`,
                          )
                        }
                      />
                      <IconButton
                        className="apActionBtn"
                        variant="standard"
                        icon="download"
                        label="Извлечь APK"
                        disabled={extractPkg === app.name}
                        onClick={() => void extractApk(app.name)}
                      />
                     </span>
                   </div>
                 )
               })
                }
                {visibleApps && displayedApps && visibleApps.length > displayedApps.length ? (
                  <Button
                    variant="tonal"
                    onClick={() => setVisibleLimit(Number.MAX_SAFE_INTEGER)}
                  >
                    Показать все ({visibleApps.length - displayedApps.length} скрыто)
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </div>
      </Card>

      <Card variant="filled">
        <div className="apCard">
          <div className="apHeader">
            <span className="apTitle">Разрешения</span>
            <span className="apHint">pm grant / pm revoke</span>
          </div>
          <div className="apRow">
            <TextField
              value={permPkg}
              onChange={setPermPkg}
              label="Пакет"
              placeholder="имя пакета (клик по приложению в списке)"
              mono
              ariaLabel="Пакет для разрешений"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void loadPerms(permPkg)
                }
              }}
            />
            <Button
              variant="filled"
              icon="key"
              busy={permBusy}
              onClick={() => void loadPerms(permPkg)}
            >
              Показать разрешения
            </Button>
            {permStatus ? (
              <span className="muted">{permStatus}</span>
            ) : null}
          </div>
          <div className="apList">
            {perms === null ? (
              <div className="apEmpty">
                Укажите пакет и нажмите «Показать разрешения».
              </div>
            ) : perms.length === 0 ? (
              <div className="apEmpty">Список пуст.</div>
            ) : (
              perms.map((p) => {
                const granted = p.granted === '1'
                const revoked = p.granted === '0'
                return (
                  <div className="apItem" key={p.name}>
                    <span className="apPermName" title={p.name}>
                      {p.name}
                    </span>
                    {revoked ? (
                      <span className="apBadge apPermDenied">запрещено</span>
                    ) : granted ? (
                      <span className="apBadge apPermGranted">разрешено</span>
                    ) : null}
                    {granted ? (
                      <Button
                        variant="text"
                        icon="close"
                        disabled={permBusy}
                        onClick={() => void permToggle(p.name, false)}
                      >
                        Запретить
                      </Button>
                    ) : (
                      <Button
                        variant="text"
                        icon="check"
                        disabled={permBusy}
                        onClick={() => void permToggle(p.name, true)}
                      >
                        Разрешить
                      </Button>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </Card>
    </div>
  )
}
