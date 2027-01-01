import { create } from 'zustand'
import { getDocument, setDocument } from '../services/storage'

interface Settings {
  // General
  autoLaunch: boolean
  minimizeToTray: boolean
  closeToTray: boolean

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
  devToolsOpen: false,
  telegramBotToken: '',
}

function loadSettings(): Settings {
  return { ...defaults, ...getDocument<Partial<Settings>>('settings') }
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
      devToolsOpen: state.devToolsOpen,
      telegramBotToken: state.telegramBotToken,
    }
    setDocument('settings', toSave)

    if (key === 'autoLaunch') applyAutoLaunch(value as boolean)
  },

  resetAll: () => {
    set(defaults)
    applyAutoLaunch(defaults.autoLaunch)
    setDocument('settings', defaults)
  },
}))

/** Windows has the last word, the switch shows what it really does. */
function applyAutoLaunch(enabled: boolean) {
  const app = window.keyflow?.app
  if (!app) return
  app.setAutoLaunch(enabled)
    .catch((err) => {
      console.error('[Settings] Start with Windows could not be changed:', err)
      return app.getAutoLaunch()
    })
    .then((autoLaunch) => useSettingsStore.setState({ autoLaunch }))
    .catch((err) => console.error('[Settings] Start with Windows is unknown:', err))
}
