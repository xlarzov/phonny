// Единая точка экспорта иконок приложений (хелпер iconexport на телефоне).
// Все вкладки (Приложения, Уведомления, ОЗУ) НЕ экспортируют сами, а
// подписываются на onIconsUpdated и после экспорта перезагружают иконки.
import { AppIconsReady } from '../wailsjs/go/main/Icons'
import { IconsExport } from '../wailsjs/go/main/Tools'
import { askConfirm } from './dialog'

export type IconsStatusFn = (text: string) => void

// Подписчики на «иконки обновлены» (сброс локальных кэшей + перезагрузка).
const listeners = new Set<() => void>()

export const onIconsUpdated = (fn: () => void): (() => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

const notifyIconsUpdated = () => {
  listeners.forEach((fn) => {
    try {
      fn()
    } catch {
      // слушатель не должен ломать остальных
    }
  })
}

export const checkIconsReady = async (): Promise<boolean> =>
  (await AppIconsReady()) === true

// Пошаговый статус из Go (событие "icons:progress" → текущий колбэк).
type WailsRuntimeEvents = {
  runtime?: {
    EventsOn?: (name: string, cb: (...data: unknown[]) => void) => void
  }
}

let progressBound = false
let currentStatus: IconsStatusFn | null = null
// Идентификаторы запусков: статус-колбэк получает только активный запуск,
// «хвостовые» события/вызовы завершившегося запуска не перезаписывают чужой UI.
let runCounter = 0
let activeRunId = 0

const bindProgress = (onStatus: IconsStatusFn) => {
  currentStatus = onStatus
  if (progressBound) return
  const rt = (window as unknown as WailsRuntimeEvents).runtime
  if (rt?.EventsOn) {
    progressBound = true
    rt.EventsOn('icons:progress', (...data: unknown[]) => {
      // События имеют смысл только пока экспорт реально выполняется;
      // иначе это «хвост» завершившегося запуска — молча отбрасываем.
      if (!running) return
      const msg = data.length === 1 ? data[0] : data.join(' ')
      if (typeof msg === 'string' && currentStatus) currentStatus(msg)
    })
  }
}

let running = false

// ensureIcons: проверка готовности → (опционально) подтверждение →
// IconsExport со статусами → уведомление всех вкладок.
// Возвращает true, если иконки готовы.
export async function ensureIcons(
  serial: string,
  onStatus?: IconsStatusFn,
  opts: { ask?: boolean } = {},
): Promise<boolean> {
  if (running) {
    onStatus?.('Экспорт иконок уже выполняется...')
    return false
  }
  if (!serial) {
    onStatus?.('Устройство не выбрано')
    return false
  }
  running = true
  // Статус доставляется только активному запуску: если после нас кто-то
  // начал новый запуск (activeRunId сменился), наш статус игнорируется.
  const myRunId = ++runCounter
  activeRunId = myRunId
  const status: IconsStatusFn = (text) => {
    if (myRunId !== activeRunId) return
    onStatus?.(text)
  }
  const ask = opts.ask !== false
  try {
    bindProgress(status)
    status('Проверяю локальный кэш иконок...')
    if (await checkIconsReady()) {
      status('Иконки уже загружены')
      notifyIconsUpdated()
      return true
    }
    if (ask) {
      const ok = await askConfirm(
        'Иконки приложений',
        'Для иконок нужно установить хелпер на телефон (~1.5 мин). Установить?',
      )
      if (!ok) {
        status(
          'Загрузка иконок отложена — нажмите «Экспортировать», чтобы повторить.',
        )
        return false
      }
    }
    status('Экспорт иконок: устанавливаю хелпер на телефон...')
    const res = String((await IconsExport(serial)) ?? '').trim()
    if (res && res !== 'ok') {
      status(`Ошибка экспорта иконок: ${res}`)
      return false
    }
    status('Иконки загружены')
    notifyIconsUpdated()
    return true
  } catch (e) {
    status(`Ошибка экспорта иконок: ${String(e)}`)
    return false
  } finally {
    running = false
  }
}
