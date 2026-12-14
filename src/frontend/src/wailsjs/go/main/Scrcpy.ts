// Заглушки-мосты к Go-бэку: в рантайме wails инжектит window.go.main.App
const call = (name: string, ...args: unknown[]) =>
  (window as any).go?.main?.App?.[name]?.(...args)

export const ScrcpyAvailable = () => call('ScrcpyAvailable')
export const ScrcpyLaunchEx = (serial: string, args: string) =>
  call('ScrcpyLaunchEx', serial, args)
export const ScrcpyRecord = (serial: string, path: string, args: string) =>
  call('ScrcpyRecord', serial, path, args)
export const OpenRecordings = () => call('OpenRecordings')
export const ScrcpyListDisplays = (serial: string) =>
  call('ScrcpyListDisplays', serial)
export const OpenShotsFolder = () => call('OpenShotsFolder')
export const InstallScrcpy = () => call('InstallScrcpy')
export const UseScrcpyFrom = (srcDir: string) => call('UseScrcpyFrom', srcDir)
