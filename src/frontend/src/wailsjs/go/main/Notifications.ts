// Заглушки-мосты к Go-бэку: в рантайме wails инжектит window.go.main.App
const call = (name: string, ...args: unknown[]) =>
  (window as any).go?.main?.App?.[name]?.(...args)

export const NotificationsDump = (serial: string) => call('NotificationsDump', serial)
export const NotificationsCopyAll = (serial: string) => call('NotificationsCopyAll', serial)
