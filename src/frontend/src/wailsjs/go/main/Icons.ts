// Заглушки-мосты к Go-бэку: в рантайме wails инжектит window.go.main.App
const call = (name: string, ...args: unknown[]) =>
  (window as any).go?.main?.App?.[name]?.(...args)

export const AppIcon = (pkg: string) => call('AppIcon', pkg)
export const AppLabel = (pkg: string) => call('AppLabel', pkg)
export const AppIconsReady = () => call('AppIconsReady')
