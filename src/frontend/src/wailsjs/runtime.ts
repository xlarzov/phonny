// Wails JS runtime: управление окном (window.runtime инжектится Wails)
const rt = () => (window as unknown as Record<string, (...a: unknown[]) => void>).runtime

export const Quit = () => rt()?.Quit()
export const WindowMinimise = () => rt()?.WindowMinimise()
export const WindowToggleMaximise = () => rt()?.WindowToggleMaximise()
export const WindowIsMaximised = (): Promise<boolean> =>
  ((window as unknown as Record<string, () => Promise<boolean>>).runtime?.WindowIsMaximised?.() ??
    Promise.resolve(false))

// Нативные системные диалоги (Go runtime.MessageDialog / FileFilter и т.д.)
type RuntimeEx = {
  MessageDialog?: (o: {
    type?: string
    title?: string
    message?: string
    buttons?: string[]
  }) => Promise<string>
  OpenDirectoryDialog?: (o: { title?: string }) => Promise<string>
  BrowserOpenURL?: (url: string) => void
}

const rex = (): RuntimeEx | undefined =>
  (window as unknown as { runtime?: RuntimeEx }).runtime

// Вопрос да/нет — нативное окно Windows, resolves true при «Да».
export const AskConfirm = (title: string, message: string): Promise<boolean> => {
  const r = rex()
  if (r?.MessageDialog) {
    return r
      .MessageDialog({
        type: 'question',
        title,
        message,
        buttons: ['Да', 'Нет'],
      })
      .then((a) => a === 'Да' || a.toLowerCase() === 'yes')
      .catch(() => false)
  }
  return Promise.resolve(window.confirm(message))
}

// Информационное нативное окно.
export const ShowInfo = (title: string, message: string): void => {
  const r = rex()
  if (r?.MessageDialog) {
    void r
      .MessageDialog({ type: 'info', title, message, buttons: ['ОК'] })
      .catch(() => {})
    return
  }
  window.alert(message)
}

export const PickDirectory = (title: string): Promise<string> =>
  rex()?.OpenDirectoryDialog?.({ title }) ?? Promise.resolve('')

export const OpenInBrowser = (url: string): void => {
  rex()?.BrowserOpenURL?.(url)
}
