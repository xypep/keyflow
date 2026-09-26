import { create } from 'zustand'

const STORAGE_KEY = 'keyflow_settings'

interface Settings {
  // General
  autoLaunch: boolean
  minimizeToTray: boolean
  closeToTray: boolean

  // Storage
  macroSavePath: string

  // Development
  devToolsOpen: boolean

  // Integrations
  telegramBotToken: string
}

interface SettingsStore extends Settings {
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void
  resetAll: () => void
}

const defaults: Settings = {
  autoLaunch: false,
  minimizeToTray: true,
  closeToTray: true,
  macroSavePath: '',
  devToolsOpen: false,
  telegramBotToken: '',
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return { ...defaults, ...parsed }
    }
  } catch { /* ignore */ }
  return { ...defaults }
}

function saveSettings(s: Settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  ...loadSettings(),

  setSetting: (key, value) => {
    set({ [key]: value } as Partial<SettingsStore>)
    const state = get()
    const toSave: Settings = {
      autoLaunch: state.autoLaunch,
      minimizeToTray: state.minimizeToTray,
      closeToTray: state.closeToTray,
      macroSavePath: state.macroSavePath,
      devToolsOpen: state.devToolsOpen,
      telegramBotToken: state.telegramBotToken,
    }
    saveSettings(toSave)

    // Side effects
    if (key === 'autoLaunch' && window.keyflow?.app) {
      window.keyflow.app.setAutoLaunch?.(value as boolean)
    }
    if (key === 'devToolsOpen' && window.keyflow?.app) {
      if (value) {
        window.keyflow.app.openDevTools?.()
      } else {
        window.keyflow.app.closeDevTools?.()
      }
    }
  },

  resetAll: () => {
    set(defaults)
    saveSettings(defaults)
  },
}))
