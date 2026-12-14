import { useState } from 'react'
import { Button, Dialog } from '../ui/M3'

// Сервис внутриоконных подтверждений в стиле приложения (M3).
// Монтируется один раз в App; askConfirm/showInfo из utils/dialog
// используют его, если он смонтирован, иначе — нативные окна Windows.

type ConfirmRequest = {
  title: string
  message: string
  resolve: (ok: boolean) => void
}

type InfoRequest = { title: string; message: string }

type DialogApi = {
  confirm: (title: string, message: string) => Promise<boolean>
  info: (title: string, message: string) => void
}

let api: DialogApi | null = null

// Живой экземпляр сервиса (null → фолбэк на нативные окна).
export const dialogApi = (): DialogApi | null => api

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null)
  const [infoReq, setInfoReq] = useState<InfoRequest | null>(null)
  // Цепочка ожидающих: следующее окно откроется после закрытия текущего.
  const [pending, setPending] = useState<Array<() => void>>([])

  const enqueue = (open: () => void) => {
    setPending((prev) => [...prev, open])
  }

  const dequeue = () => {
    setPending((prev) => {
      if (!prev.length) return prev
      const [next, ...rest] = prev
      next()
      return rest
    })
  }

  api = {
    confirm: (title, message) =>
      new Promise<boolean>((resolve) => {
        const open = () => setConfirmReq({ title, message, resolve })
        if (confirmReq || infoReq) enqueue(open)
        else open()
      }),
    info: (title, message) => {
      const open = () => setInfoReq({ title, message })
      if (confirmReq || infoReq) enqueue(open)
      else open()
    },
  }

  const closeConfirm = (ok: boolean) => {
    confirmReq?.resolve(ok)
    setConfirmReq(null)
    dequeue()
  }

  return (
    <>
      {children}
      <Dialog
        open={confirmReq !== null}
        onClose={() => closeConfirm(false)}
        title={confirmReq?.title}
        disableClose={true}
        actions={
          <>
            <Button variant="text" onClick={() => closeConfirm(false)}>
              Отмена
            </Button>
            <Button variant="filled" onClick={() => closeConfirm(true)}>
              ОК
            </Button>
          </>
        }
      >
        <p className="confirmMessage">{confirmReq?.message}</p>
      </Dialog>
      <Dialog
        open={infoReq !== null}
        onClose={() => {
          setInfoReq(null)
          dequeue()
        }}
        title={infoReq?.title}
        actions={
          <Button
            variant="filled"
            onClick={() => {
              setInfoReq(null)
              dequeue()
            }}
          >
            ОК
          </Button>
        }
      >
        <p className="confirmMessage">{infoReq?.message}</p>
      </Dialog>
    </>
  )
}
