// Заглушки-мосты к Go-бэку: в рантайме wails инжектит window.go.main.App
const call = (name: string, ...args: unknown[]) =>
  (window as any).go?.main?.App?.[name]?.(...args)

export const FsList = (serial: string, path: string) => call('FsList', serial, path)
export const FsMkdir = (serial: string, path: string, name: string) => call('FsMkdir', serial, path, name)
export const FsDelete = (serial: string, path: string) => call('FsDelete', serial, path)
export const FsDeleteMany = (serial: string, paths: string[]) => call('FsDeleteMany', serial, paths)
export const FsRename = (serial: string, oldPath: string, newName: string) => call('FsRename', serial, oldPath, newName)
export const FsPull = (serial: string, remotePath: string) => call('FsPull', serial, remotePath)
export const FsPush = (serial: string, remoteDir: string) => call('FsPush', serial, remoteDir)
export const FsStorage = (serial: string) => call('FsStorage', serial)
export const FsOpenFolder = () => call('FsOpenFolder')
