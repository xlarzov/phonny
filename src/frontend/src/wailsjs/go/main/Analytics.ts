// Заглушки-мосты к Go-бэку: в рантайме wails инжектит window.go.main.App
const call = (name: string, ...args: unknown[]) =>
  (window as any).go?.main?.App?.[name]?.(...args)

export const RamInfo = (serial: string) => call('RamInfo', serial)
export const RamProcesses = (serial: string) => call('RamProcesses', serial)
export const RamKill = (serial: string, pkg: string) => call('RamKill', serial, pkg)
export const BatteryStats = (serial: string) => call('BatteryStats', serial)
