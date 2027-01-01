import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import type { OpenedFile } from '../types/keyflow'
import { useSettingsStore } from './settingsStore'

export type Page =
  | 'loading' | 'dashboard' | 'macros' | 'editor' | 'agent' | 'insights'
  | 'test' | 'recorder' | 'templates' | 'import' | 'settings'

export type EditorTab = 'properties' | 'triggers' | 'variables' | 'history'

interface UiStore {
  page: Page
  /** Where "Back" in the macro editor leads */
  editorFrom: Page
  editorTab: EditorTab
  settingsSection: string
  insightsTab: 'usage' | 'log' | 'profiler'
  paletteOpen: boolean
  engine: 'starting' | 'connected' | 'offline'
  emergencyKey: string
  /** Opened in Windows, waits for the import page */
  openedFile: OpenedFile | null
  go: (page: Page, more?: Partial<Pick<UiStore, 'editorTab' | 'settingsSection' | 'insightsTab'>>) => void
}

export const useUiStore = create<UiStore>((set) => ({
  page: 'loading',
  editorFrom: 'macros',
  editorTab: 'properties',
  settingsSection: 'general',
  insightsTab: 'usage',
  paletteOpen: false,
  engine: 'starting',
  emergencyKey: '',
  openedFile: null,
  go: (page, more) => set((state) => ({
    page,
    paletteOpen: false,
    ...(page === 'editor' && state.page !== 'editor' ? { editorFrom: state.page } : {}),
    ...more,
  })),
}))

// ── Appearance ──

const darkQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null

function resolvedTheme(): 'light' | 'dark' {
  const { theme } = useSettingsStore.getState()
  return theme === 'system' ? (darkQuery?.matches ? 'dark' : 'light') : theme
}

/** Light or dark as it is shown now */
export function useResolvedTheme(): 'light' | 'dark' {
  return useSyncExternalStore((changed) => {
    const unsubscribe = useSettingsStore.subscribe(changed)
    darkQuery?.addEventListener('change', changed)
    return () => {
      unsubscribe()
      darkQuery?.removeEventListener('change', changed)
    }
  }, resolvedTheme)
}

export function toggleTheme() {
  useSettingsStore.getState().setSetting('theme', resolvedTheme() === 'dark' ? 'light' : 'dark')
}

function applyAppearance() {
  const { sidebar, density, reduceMotion } = useSettingsStore.getState()
  const root = document.documentElement
  root.classList.toggle('dark', resolvedTheme() === 'dark')
  root.classList.toggle('reduce-motion', reduceMotion)
  root.dataset.sidebar = sidebar
  root.dataset.density = density
}

/** Keep the page in line with the settings and with Windows. */
export function startAppearance() {
  applyAppearance()
  useSettingsStore.subscribe(applyAppearance)
  darkQuery?.addEventListener('change', applyAppearance)
}
