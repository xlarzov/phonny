// Заглушки-мосты к Go-бэку: в рантайме wails инжектит window.go.main.App
const call = (name: string, ...args: unknown[]) =>
  (window as any).go?.main?.App?.[name]?.(...args)

export const DumpLogcat = (serial: string) => call('DumpLogcat', serial)
export const OpenLogsFolder = () => call('OpenLogsFolder')
