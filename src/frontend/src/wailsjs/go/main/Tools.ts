// Мостик-обёртки к Go-методам: в рантайме wails создаёт window.go.main.App
const call = (name: string, ...args: unknown[]) =>
  (window as any).go?.main?.App?.[name]?.(...args)

export const WifiAdbEnable = (serial: string) => call('WifiAdbEnable', serial)
export const WifiAdbConnect = (serial: string, ipPort: string) =>
  call('WifiAdbConnect', serial, ipPort)
export const WifiAdbDisconnect = () => call('WifiAdbDisconnect')

// --- Приложения (AppControl) ---
export const ApkList = (serial: string, filter: string) => call('ApkList', serial, filter)
export const ApkLaunch = (serial: string, pkg: string) => call('ApkLaunch', serial, pkg)
export const ApkStop = (serial: string, pkg: string) => call('ApkStop', serial, pkg)
export const ApkDisable = (serial: string, pkg: string) => call('ApkDisable', serial, pkg)
export const ApkEnable = (serial: string, pkg: string) => call('ApkEnable', serial, pkg)
export const ApkClear = (serial: string, pkg: string) => call('ApkClear', serial, pkg)
export const ApkUninstall = (serial: string, pkg: string) =>
  call('ApkUninstall', serial, pkg)
export const ApkInstall = (serial: string) => call('ApkInstall', serial)

// --- Разрешения приложений ---
export const ApkPermissions = (serial: string, pkg: string) =>
  call('ApkPermissions', serial, pkg)
export const ApkGrant = (serial: string, pkg: string, perm: string) =>
  call('ApkGrant', serial, pkg, perm)
export const ApkRevoke = (serial: string, pkg: string, perm: string) =>
  call('ApkRevoke', serial, pkg, perm)
export const ApkExtract = (serial: string, pkg: string) => call('ApkExtract', serial, pkg)

// --- Экспорт иконок и названий приложений (хелпер iconexport) ---
export const IconsExport = (serial: string) => call('IconsExport', serial)

// --- Утилиты устройства (QuickActions) ---
export const MediaKeyAll = (serial: string, key: string) => call('MediaKeyAll', serial, key)
export const SetClipboard = (serial: string, text: string) =>
  call('SetClipboard', serial, text)
export const WmSizeSet = (serial: string, spec: string) => call('WmSizeSet', serial, spec)
export const WmDensitySet = (serial: string, dpi: string) =>
  call('WmDensitySet', serial, dpi)
export const FastbootDevices = () => call('FastbootDevices')

// --- Запись экрана (screenrecord, без зеркала) ---
export const ScreenRecStartEx = (serial: string, args: string) =>
  call('ScreenRecStartEx', serial, args)
export const ScreenRecStop = () => call('ScreenRecStop')

// --- Интернет с ПК (USB, gnirehtet) ---
export const GnirehtetStart = (serial: string) => call('GnirehtetStart', serial)
export const GnirehtetStop = () => call('GnirehtetStop')
export const GnirehtetStatus = () => call('GnirehtetStatus')
export const InstallGnirehtet = () => call('InstallGnirehtet')
export const UseGnirehtetFrom = (srcDir: string) => call('UseGnirehtetFrom', srcDir)

// --- Интернет на ПК с телефона (USB-модем) ---
export const UsbTethering = (serial: string, on: boolean) =>
  call('UsbTethering', serial, on)
