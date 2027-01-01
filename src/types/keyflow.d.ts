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

export interface KeyFlowApp {
  onSaveBeforeQuit: (callback: () => void) => () => void
  readyToQuit: () => Promise<void>
  /** Resolves to the state Windows really has afterwards */
  setAutoLaunch: (enabled: boolean) => Promise<boolean>
  getAutoLaunch: () => Promise<boolean>
  openExternal: (url: string) => Promise<void>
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
}

declare global {
  interface Window {
    keyflow: KeyFlowAPI
  }
}
