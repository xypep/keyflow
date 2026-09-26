export interface KeyFlowEngine {
  call: (method: string, params?: Record<string, unknown>) => Promise<unknown>
  onEvent: (callback: (event: string, data: unknown) => void) => () => void
  getStatus: () => Promise<{ running: boolean }>
}

export interface KeyFlowApp {
  getVersion: () => Promise<string>
  onSaveBeforeQuit?: (callback: () => void) => () => void
  readyToQuit?: () => void
  setAutoLaunch?: (enabled: boolean) => void
  openDevTools?: () => void
  closeDevTools?: () => void
  selectFolder?: () => Promise<string | null>
  openExternal?: (url: string) => void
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
  dialog: KeyFlowDialog
  app: KeyFlowApp
}

declare global {
  interface Window {
    keyflow: KeyFlowAPI
  }
}
