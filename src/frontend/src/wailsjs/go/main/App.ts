// Заглушки-мосты к Go-бэку: в рантайме wails инжектит window.go.main.App
const call = (name: string, ...args: unknown[]) =>
  (window as any).go?.main?.App?.[name]?.(...args)

export const Ping = () => call('Ping')
export const Devices = () => call('Devices')
export const GetToggleStates = (serial: string) => call('GetToggleStates', serial)
export const GetDeviceInfo = (serial: string) => call('GetDeviceInfo', serial)
export const Shell = (serial: string, cmd: string) => call('Shell', serial, cmd)
export const Screenshot = (serial: string) => call('Screenshot', serial)
export const SetWifi = (serial: string, on: boolean) => call('SetWifi', serial, on)
export const SetData = (serial: string, on: boolean) => call('SetData', serial, on)
export const SetBluetooth = (serial: string, on: boolean) => call('SetBluetooth', serial, on)
export const SetNightMode = (serial: string, on: boolean) => call('SetNightMode', serial, on)
export const SetStayAwake = (serial: string, on: boolean) => call('SetStayAwake', serial, on)
export const SetAirplane = (serial: string, on: boolean) => call('SetAirplane', serial, on)
export const SetBrightness = (serial: string, value: number) => call('SetBrightness', serial, value)
export const SetRotation = (serial: string, mode: number) => call('SetRotation', serial, mode)
export const SetNfc = (serial: string, on: boolean) => call('SetNfc', serial, on)
export const SetLocation = (serial: string, on: boolean) => call('SetLocation', serial, on)
export const SetDataRoaming = (serial: string, on: boolean) => call('SetDataRoaming', serial, on)
export const SetBatterySaver = (serial: string, on: boolean) =>
  call('SetBatterySaver', serial, on)
export const SetAod = (serial: string, on: boolean) => call('SetAod', serial, on)
export const SetHotspot = (serial: string, on: boolean) => call('SetHotspot', serial, on)
export const SetScreenTimeout = (serial: string, ms: number) =>
  call('SetScreenTimeout', serial, ms)
export const SetFontScale = (serial: string, scale: string) =>
  call('SetFontScale', serial, scale)
export const ApplyProfile = (serial: string, profile: string) =>
  call('ApplyProfile', serial, profile)
export const OpenURL = (serial: string, url: string) => call('OpenURL', serial, url)
export const StartLogcat = (serial: string) => call('StartLogcat', serial)
export const StopLogcat = () => call('StopLogcat')
export const EventsOn = (name: string, cb: (data: any) => void) => {
  const w = window as any
  if (w.runtime?.EventsOn) return w.runtime.EventsOn(name, cb)
  return () => {}
}
export const OpenAppFolder = () => call('OpenAppFolder')
export const ClearAppData = () => call('ClearAppData')
export const ResetIcons = () => call('ResetIcons')
