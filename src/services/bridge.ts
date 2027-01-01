import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { KeyFlowAPI, KeyFlowDialog } from '../types/keyflow'

type Handler = (event: string, data: unknown) => void

/** The app rejects with plain texts, callers expect an Error. */
async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args)
  } catch (err) {
    throw err instanceof Error ? err : new Error(String(err))
  }
}

/** Fetch events from the app until the page closes. */
async function readEvents(dispatch: Handler) {
  // A reloaded page takes over from the old one
  const reader = Date.now() * 1000 + Math.floor(Math.random() * 1000)
  for (;;) {
    try {
      for (const [event, data] of await call<[string, unknown][]>('next_events', { reader })) {
        dispatch(event, data)
      }
    } catch (err) {
      console.error('[Bridge] Reading events failed:', err)
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
}

/** Provide `window.keyflow`. Outside of the app, in a plain browser, it stays undefined. */
export function installBridge(): void {
  if (!isTauri()) return

  const handlers = new Set<Handler>()
  const onEvent = (handler: Handler) => {
    handlers.add(handler)
    return () => { handlers.delete(handler) }
  }
  const dialog = (kind: 'openFile' | 'openFolder' | 'saveFile', options?: Parameters<KeyFlowDialog['openFile']>[0]) =>
    call<{ cancelled: boolean; path: string }>('file_dialog', { kind, options })

  const appWindow = getCurrentWindow()

  const api: KeyFlowAPI = {
    engine: {
      call: (method, params) => call('engine_call', { method, params }),
      onEvent,
    },
    storage: {
      load: () => call('storage_load'),
      read: (name) => call('storage_read', { name }),
      write: (name, data) => call('storage_write', { name, data }),
    },
    dialog: {
      openFile: (options) => dialog('openFile', options),
      openFolder: (options) => dialog('openFolder', options),
      saveFile: (options) => dialog('saveFile', options),
      openProgram: () => dialog('openFile', {
        title: 'Select Program',
        filters: [
          { name: 'Programs', extensions: ['exe', 'bat', 'cmd', 'ps1', 'lnk'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      }),
    },
    app: {
      onSaveBeforeQuit: (callback) => onEvent((event) => {
        if (event === 'app:save-before-quit') callback()
      }),
      readyToQuit: () => call('ready_to_quit'),
      setAutoLaunch: (enabled) => call('set_auto_launch', { enabled }),
      getAutoLaunch: () => call('get_auto_launch'),
      openExternal: (url) => call('open_external', { url }),
      onFileOpened: (callback) => onEvent((event) => {
        if (event === 'app:file-opened') callback()
      }),
      takeOpenedFile: () => call('take_opened_file'),
      readOpenedFile: (id) => call('read_opened_file', { id }),
      trashOpenedFile: (id) => call('trash_opened_file', { id }),
    },
    window: {
      minimize: () => appWindow.minimize(),
      toggleMaximize: () => appWindow.toggleMaximize(),
      close: () => appWindow.close(),
      isMaximized: () => appWindow.isMaximized(),
      setTrayBehaviour: (onClose, onMinimize) => call('set_tray_behaviour', { onClose, onMinimize }),
    },
  }
  window.keyflow = api

  void readEvents((event, data) => {
    for (const handler of [...handlers]) {
      try {
        handler(event, data)
      } catch (err) {
        console.error(`[Bridge] A handler of ${event} failed:`, err)
      }
    }
  })
}
