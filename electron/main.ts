import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron'
import path from 'path'
import { rustBridge } from './ipc-bridge'
import { executeJavaScript } from './js-executor'
import { createTray, destroyTray } from './tray'

let mainWindow: BrowserWindow | null = null
let isQuitting = false

const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'KeyFlow',
    backgroundColor: '#1e1e1e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  })

  if (VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(VITE_DEV_SERVER_URL)
    // Only open DevTools if --devtools flag is passed
    if (process.argv.includes('--devtools')) {
      mainWindow.webContents.openDevTools()
    }
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  // Minimize to tray instead of closing
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// IPC handlers for engine communication
function setupIpcHandlers() {
  ipcMain.handle('engine:call', async (_event, method: string, params?: Record<string, unknown>) => {
    try {
      return await rustBridge.call(method, params)
    } catch (err) {
      console.error('[IPC] Engine call failed:', method, err)
      throw err
    }
  })

  ipcMain.handle('engine:status', () => {
    return { running: rustBridge.isRunning }
  })

  ipcMain.handle('app:version', () => {
    return app.getVersion()
  })

  ipcMain.on('app:open-external', (_event, url: string) => {
    if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
      shell.openExternal(url)
    }
  })

  // JavaScript execution handler
  ipcMain.handle('js:execute', async (_event, script: string, variables: Record<string, string>, timeout: number) => {
    try {
      return executeJavaScript(script, { variables, timeout })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { error: message, result: '', variables, logs: [] }
    }
  })

  // Start with Windows toggle
  ipcMain.handle('app:setAutoLaunch', (_event, enabled: boolean) => {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: process.execPath,
    })
    return { enabled }
  })

  ipcMain.handle('app:getAutoLaunch', () => {
    const settings = app.getLoginItemSettings()
    return { enabled: settings.openAtLogin }
  })

  // File/folder picker dialogs for action config UIs
  ipcMain.handle('dialog:openFile', async (_event, options?: {
    title?: string
    filters?: { name: string; extensions: string[] }[]
    defaultPath?: string
  }) => {
    if (!mainWindow) return { cancelled: true, path: '' }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: options?.title || 'Select File',
      filters: options?.filters || [{ name: 'All Files', extensions: ['*'] }],
      defaultPath: options?.defaultPath || undefined,
      properties: ['openFile'],
    })
    return {
      cancelled: result.canceled,
      path: result.filePaths[0] || '',
    }
  })

  ipcMain.handle('dialog:openFolder', async (_event, options?: {
    title?: string
    defaultPath?: string
  }) => {
    if (!mainWindow) return { cancelled: true, path: '' }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: options?.title || 'Select Folder',
      defaultPath: options?.defaultPath || undefined,
      properties: ['openDirectory'],
    })
    return {
      cancelled: result.canceled,
      path: result.filePaths[0] || '',
    }
  })

  ipcMain.handle('dialog:saveFile', async (_event, options?: {
    title?: string
    filters?: { name: string; extensions: string[] }[]
    defaultPath?: string
  }) => {
    if (!mainWindow) return { cancelled: true, path: '' }
    const result = await dialog.showSaveDialog(mainWindow, {
      title: options?.title || 'Save File',
      filters: options?.filters || [{ name: 'All Files', extensions: ['*'] }],
      defaultPath: options?.defaultPath || undefined,
    })
    return {
      cancelled: result.canceled,
      path: result.filePath || '',
    }
  })

  ipcMain.handle('dialog:openProgram', async () => {
    if (!mainWindow) return { cancelled: true, path: '' }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Program',
      filters: [
        { name: 'Programs', extensions: ['exe', 'bat', 'cmd', 'ps1', 'lnk'] },
        { name: 'All Files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    })
    return {
      cancelled: result.canceled,
      path: result.filePaths[0] || '',
    }
  })

  // Renderer signals that auto-save is complete — proceed with quit
  ipcMain.on('app:ready-to-quit', () => {
    destroyTray()
    rustBridge.stop()
    app.exit(0)
  })

  // Forward engine events to the renderer (with prompt interception)
  rustBridge.on('engine-event', async (event: { event: string; data: unknown }) => {
    // Intercept prompt_request events — show dialog and send response back to engine
    if (event.event === 'prompt_request') {
      const d = event.data as Record<string, unknown>
      const promptType = d.type as string
      const title = (d.title as string) || 'KeyFlow'
      const message = (d.message as string) || ''

      try {
        if (promptType === 'list') {
          const items = (d.items as string[]) || []
          // Show a message box with list selection (buttons = items)
          if (mainWindow && !mainWindow.isDestroyed()) {
            const result = await dialog.showMessageBox(mainWindow, {
              type: 'question',
              title,
              message,
              buttons: items.length > 0 ? items : ['OK'],
              cancelId: -1,
            })
            if (result.response >= 0 && result.response < items.length) {
              await rustBridge.call('prompt_response', { value: items[result.response], cancelled: false })
            } else {
              await rustBridge.call('prompt_response', { value: '', cancelled: true })
            }
          }
        } else {
          // Input prompt — use a renderer-side dialog via IPC
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('engine:event', 'prompt_request', event.data)
            // The renderer will call engine:call prompt_response when done
          }
        }
      } catch (err) {
        console.error('[IPC] Prompt handling failed:', err)
        await rustBridge.call('prompt_response', { value: '', cancelled: true })
      }
      return
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('engine:event', event.event, event.data)
    }
  })

  // Handle trigger_fired events — tell the renderer which macro to execute
  rustBridge.on('trigger_fired', (data: unknown) => {
    const d = data as Record<string, unknown>
    console.log('[IPC] Trigger fired:', d.trigger_type, 'macro:', d.macro_id)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('engine:event', 'trigger_fired', data)
    }
  })
}

app.whenReady().then(() => {
  setupIpcHandlers()
  rustBridge.start()
  createWindow()
  createTray(() => mainWindow)

  // On macOS, re-create window when dock icon is clicked
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  // Don't quit when window is hidden to tray
  if (isQuitting) {
    rustBridge.stop()
  }
})

app.on('before-quit', async (e) => {
  if (!isQuitting) {
    e.preventDefault()
    isQuitting = true

    // Ask renderer to save all macros before quitting
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('app:save-before-quit')
      // Give renderer up to 3 seconds to save, then quit anyway
      setTimeout(() => {
        destroyTray()
        rustBridge.stop()
        app.exit(0)
      }, 3000)
    } else {
      destroyTray()
      rustBridge.stop()
      app.exit(0)
    }
  }
})
