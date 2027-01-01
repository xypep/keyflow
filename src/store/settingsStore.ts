import { create } from 'zustand'
import { getDocument, setDocument } from '../services/storage'

export interface Settings {
  // General
  autoLaunch: boolean
  minimizeToTray: boolean
  closeToTray: boolean
  /** Files opened from the downloads folder go to the recycle bin after the import */
  trashImported: boolean

  // Appearance
  theme: 'light' | 'dark' | 'system'
  sidebar: 'expanded' | 'collapsed'
  density: 'comfortable' | 'compact'
  reduceMotion: boolean

  // Integrations
  telegramBotToken: string
}

interface SettingsStore extends Settings {
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void
  resetAll: () => void
}

/** Minimizing into the tray surprises, so it has to be switched on. */
const defaults: Settings = {
  autoLaunch: false,
  minimizeToTray: false,
  closeToTray: true,
  trashImported: true,
  theme: 'system',
  sidebar: 'expanded',
  density: 'comfortable',
  reduceMotion: false,
  telegramBotToken: '',
}

/** Only what belongs to the settings, older files contain more. */
function pickSettings(source: Partial<Settings>): Settings {
  return Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, source[key as keyof Settings] ?? value]),
  ) as unknown as Settings
}

/** Before the redesign minimizing to the tray was stored as on, but did nothing. */
function loadSettings(): Settings {
  const stored = getDocument<Partial<Settings>>('settings') ?? {}
  return pickSettings(stored.theme ? stored : { ...stored, minimizeToTray: undefined })
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  ...loadSettings(),

  setSetting: (key, value) => {
    set({ [key]: value } as Partial<SettingsStore>)
    setDocument('settings', pickSettings(get()))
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
