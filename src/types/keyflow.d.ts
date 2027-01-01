export interface KeyFlowEngine {
  call: (method: string, params?: Record<string, unknown>) => Promise<unknown>
  onEvent: (callback: (event: string, data: unknown) => void) => () => void
}

/** JSON files in the user's data folder */
export interface KeyFlowStorage {
  load: () => Promise<{ documents: Record<string, unknown>; errors: string[] }>
  read: (name: string) => Promise<unknown>
  write: (name: string, data: unknown) => Promise<void>
}

/** The page never gets the path */
export interface OpenedFile {
  id: number
  name: string
  inDownloads: boolean
}

export interface KeyFlowApp {
  onSaveBeforeQuit: (callback: () => void) => () => void
  readyToQuit: () => Promise<void>
  /** Resolves to the state Windows really has afterwards */
  setAutoLaunch: (enabled: boolean) => Promise<boolean>
  getAutoLaunch: () => Promise<boolean>
  openExternal: (url: string) => Promise<void>
  /** A .keyflow file was opened in Windows, ask for it with `takeOpenedFile` */
  onFileOpened: (callback: () => void) => () => void
  /** Each file is returned once */
  takeOpenedFile: () => Promise<OpenedFile | null>
  readOpenedFile: (id: number) => Promise<ArrayBuffer>
  /** Into the recycle bin. Only from the downloads folder, and fails where there is no bin. */
  trashOpenedFile: (id: number) => Promise<void>
}

/** The window has no frame of its own, the page draws the buttons. */
export interface KeyFlowWindow {
  minimize: () => Promise<void>
  toggleMaximize: () => Promise<void>
  close: () => Promise<void>
  isMaximized: () => Promise<boolean>
  /** Whether these buttons hide the window in the tray */
  setTrayBehaviour: (onClose: boolean, onMinimize: boolean) => Promise<void>
}

export interface KeyFlowDialog {
  openFile: (options?: {
    title?: string
    filters?: { name: string; extensions: string[] }[]
    defaultPath?: string
  }) => Promise<{ cancelled: boolean; path: string }>
  openFolder: (options?: {
    title?: string
    defaultPath?: string
  }) => Promise<{ cancelled: boolean; path: string }>
  saveFile: (options?: {
    title?: string
    filters?: { name: string; extensions: string[] }[]
    defaultPath?: string
  }) => Promise<{ cancelled: boolean; path: string }>
  openProgram: () => Promise<{ cancelled: boolean; path: string }>
}

export interface KeyFlowAPI {
  engine: KeyFlowEngine
  storage: KeyFlowStorage
  dialog: KeyFlowDialog
  app: KeyFlowApp
  window: KeyFlowWindow
}

declare global {
  interface Window {
    keyflow: KeyFlowAPI
  }
}
