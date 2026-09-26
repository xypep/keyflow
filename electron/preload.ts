import { contextBridge, ipcRenderer } from 'electron'

// Expose a safe API to the renderer process
contextBridge.exposeInMainWorld('keyflow', {
  // Call the Rust engine via the main process
  engine: {
    call: (method: string, params?: Record<string, unknown>): Promise<unknown> => {
      return ipcRenderer.invoke('engine:call', method, params)
    },
    onEvent: (callback: (event: string, data: unknown) => void): (() => void) => {
      const handler = (_event: Electron.IpcRendererEvent, engineEvent: string, data: unknown) => {
        callback(engineEvent, data)
      }
      ipcRenderer.on('engine:event', handler)
      return () => ipcRenderer.removeListener('engine:event', handler)
    },
    getStatus: (): Promise<{ running: boolean }> => {
      return ipcRenderer.invoke('engine:status')
    },
  },
  // JavaScript execution
  js: {
    execute: (script: string, variables: Record<string, string>, timeout: number): Promise<{
      result: string
      variables: Record<string, string>
      logs: string[]
      error?: string
    }> => {
      return ipcRenderer.invoke('js:execute', script, variables, timeout)
    },
  },
  // File/folder dialogs
  dialog: {
    openFile: (options?: {
      title?: string
      filters?: { name: string; extensions: string[] }[]
      defaultPath?: string
    }): Promise<{ cancelled: boolean; path: string }> => {
      return ipcRenderer.invoke('dialog:openFile', options)
    },
    openFolder: (options?: {
      title?: string
      defaultPath?: string
    }): Promise<{ cancelled: boolean; path: string }> => {
      return ipcRenderer.invoke('dialog:openFolder', options)
    },
    saveFile: (options?: {
      title?: string
      filters?: { name: string; extensions: string[] }[]
      defaultPath?: string
    }): Promise<{ cancelled: boolean; path: string }> => {
      return ipcRenderer.invoke('dialog:saveFile', options)
    },
    openProgram: (): Promise<{ cancelled: boolean; path: string }> => {
      return ipcRenderer.invoke('dialog:openProgram')
    },
  },
  // App info
  app: {
    getVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
    openExternal: (url: string): void => {
      ipcRenderer.send('app:open-external', url)
    },
    onSaveBeforeQuit: (callback: () => void): (() => void) => {
      const handler = () => callback()
      ipcRenderer.on('app:save-before-quit', handler)
      return () => ipcRenderer.removeListener('app:save-before-quit', handler)
    },
    readyToQuit: (): void => {
      ipcRenderer.send('app:ready-to-quit')
    },
  },
})
