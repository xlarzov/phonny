// Единая точка подтверждений: внутриоконный M3-диалог (ConfirmProvider),
// если сервис смонтирован; иначе — нативные окна Windows (Go ConfirmDialog/InfoDialog).
const call = (name: string, ...args: unknown[]): unknown =>
  (window as unknown as { go?: { main?: { App?: Record<string, (...a: unknown[]) => unknown> } } })
    .go?.main?.App?.[name]?.(...args)

import { dialogApi } from '../components/ConfirmProvider'

export const askConfirm = async (title: string, message: string): Promise<boolean> => {
  const svc = dialogApi()
  if (svc) return svc.confirm(title, message)
  try {
    const res = call('ConfirmDialog', title, message)
    if (typeof res === 'boolean') return res
    if (res instanceof Promise) return Boolean(await res)
  } catch {
    /* ниже fallback */
  }
  return window.confirm(message)
}

export const showInfo = (title: string, message: string): void => {
  const svc = dialogApi()
  if (svc) {
    svc.info(title, message)
    return
  }
  try {
    const res = call('InfoDialog', title, message)
    if (res instanceof Promise) {
      void res.catch(() => window.alert(message))
      return
    }
  } catch {
    /* ниже fallback */
  }
  window.alert(message)
}
