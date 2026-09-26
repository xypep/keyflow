import { Tray, Menu, nativeImage, app, BrowserWindow } from 'electron'
import path from 'path'

let tray: Tray | null = null

/**
 * Create system tray icon with context menu.
 * Supports show/hide window, enable/disable macros, and quit.
 */
export function createTray(getMainWindow: () => BrowserWindow | null) {
  // Create a simple 16x16 icon programmatically (blue square with K)
  // In production, replace with a proper .ico file
  const icon = nativeImage.createEmpty()

  tray = new Tray(icon.isEmpty() ? createDefaultIcon() : icon)
  tray.setToolTip('KeyFlow - Windows Automation')

  const updateMenu = () => {
    const win = getMainWindow()
    const isVisible = win ? win.isVisible() : false

    const contextMenu = Menu.buildFromTemplate([
      {
        label: isVisible ? 'Hide KeyFlow' : 'Show KeyFlow',
        click: () => {
          const w = getMainWindow()
          if (!w) return
          if (w.isVisible()) {
            w.hide()
          } else {
            w.show()
            w.focus()
          }
          updateMenu()
        },
      },
      { type: 'separator' },
      {
        label: 'Quit KeyFlow',
        click: () => {
          app.quit()
        },
      },
    ])

    tray?.setContextMenu(contextMenu)
  }

  updateMenu()

  // Double-click tray icon to show/hide
  tray.on('double-click', () => {
    const win = getMainWindow()
    if (!win) return
    if (win.isVisible()) {
      win.hide()
    } else {
      win.show()
      win.focus()
    }
    updateMenu()
  })

  return tray
}

/**
 * Create a simple default icon (blue 16x16 square).
 * In production you'd use a real .ico file.
 */
function createDefaultIcon(): Electron.NativeImage {
  // Create a 16x16 RGBA buffer (blue square)
  const size = 16
  const buf = Buffer.alloc(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    buf[i * 4] = 0x00     // R
    buf[i * 4 + 1] = 0x7a // G
    buf[i * 4 + 2] = 0xcc // B
    buf[i * 4 + 3] = 0xff // A
  }
  return nativeImage.createFromBuffer(buf, { width: size, height: size })
}

export function destroyTray() {
  if (tray) {
    tray.destroy()
    tray = null
  }
}
