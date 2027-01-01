import { useEffect, useState } from 'react'
import { useArmedTriggers, useEngineState } from '../../hooks/useTriggerState'
import { PAGES } from '../../models/pages'
import { newMacro } from '../../services/runtime'
import { useMacroStore } from '../../store/macroStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useResolvedTheme, useUiStore } from '../../store/uiStore'
import { plural } from '../../utils/format'
import { Button, Icon, Keys, Logo, openMenu } from '../ui'

export function TitleBar() {
  const { page, engine, go } = useUiStore()
  const macroName = useMacroStore((s) => s.macros.find((m) => m.id === s.selectedMacroId)?.name)
  const armed = useArmedTriggers().size
  const state = useEngineState(engine === 'connected')
  const theme = useSettingsStore((s) => s.theme)
  const setSetting = useSettingsStore((s) => s.setSetting)
  const resolved = useResolvedTheme()
  const loading = page === 'loading'

  const appMenu = (e: React.MouseEvent) => openMenu(e.currentTarget, [
    { label: 'New macro', icon: 'plus', keys: 'Ctrl+N', onSelect: () => newMacro() },
    { label: 'Import…', icon: 'import', keys: 'Ctrl+O', onSelect: () => go('import') },
    { label: 'Command palette', icon: 'command', keys: 'Ctrl+K', onSelect: () => useUiStore.setState({ paletteOpen: true }) },
    { separator: true },
    { label: 'Replay start animation', icon: 'sparkles', onSelect: () => go('loading') },
    { label: 'Settings', icon: 'gear', keys: 'Ctrl+,', onSelect: () => go('settings') },
  ], { width: 232 })

  const themeMenu = (e: React.MouseEvent) => openMenu(e.currentTarget, ([
    ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'Like Windows', 'monitor'],
  ] as const).map(([value, label, icon]) => ({
    label, icon, checked: theme === value, onSelect: () => setSetting('theme', value),
  })), { placement: 'bottom-end', width: 170 })

  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar-brand" data-tauri-drag-region>
        <button type="button" className="btn btn-ghost btn-sm app-menu" aria-label="App menu" aria-haspopup="menu" disabled={loading} onClick={appMenu}>
          <span id="brand-logo"><Logo size={20} /></span>
          <span className="brand-name">KeyFlow</span>
          <Icon name="chevron-down" size={12} />
        </button>
        <span className="brand-ver">v{__APP_VERSION__}</span>
        <span className="titlebar-back-sep" aria-hidden="true" />
      </div>
      <div className="titlebar-drag" data-tauri-drag-region>
        {!loading && <>
          <div className="titlebar-crumb" data-tauri-drag-region><b>{page === 'editor' ? macroName ?? 'Editor' : PAGES[page].title}</b></div>
          <button type="button" className="titlebar-search" aria-label="Search and commands (Ctrl+K)" onClick={() => useUiStore.setState({ paletteOpen: true })}>
            <Icon name="search" />
            <span>Search macros, screens, actions</span>
            <Keys keys="Ctrl+K" />
          </button>
          <span className={`engine-pill ${state.tone === 'running' ? 'is-running' : state.tone === 'paused' ? 'is-paused' : ''}`} role="status">
            <span className={`dot ${DOTS[state.tone]}`} />
            <span className="t-trunc">{state.title}{state.tone === 'ok' && ` · ${plural(armed, 'trigger')} armed`}</span>
          </span>
        </>}
      </div>
      <div className="titlebar-tools">
        <Button variant="ghost" size="sm" icon={resolved === 'dark' ? 'moon' : 'sun'} tip="Theme" tipKeys="Ctrl+Shift+L" aria-haspopup="menu" onClick={themeMenu} />
      </div>
      <WindowControls />
    </header>
  )
}

export const DOTS = { ok: 'dot-success', running: 'dot-accent', paused: 'dot-warning', offline: 'dot-danger' }

function WindowControls() {
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    const controls = window.keyflow?.window
    if (!controls) return
    const update = () => void controls.isMaximized().then(setMaximized, () => {})
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  const controls = window.keyflow?.window
  return (
    <div className="wincontrols" role="group" aria-label="Window">
      <button type="button" className="winbtn" aria-label="Minimize" onClick={() => void controls?.minimize()}>
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5.5h10" /></svg>
      </button>
      <button type="button" className="winbtn" aria-label={maximized ? 'Restore' : 'Maximize'} onClick={() => void controls?.toggleMaximize()}>
        <svg viewBox="0 0 10 10" aria-hidden="true">
          {maximized ? <path d="M2.5 2.5v-2h7v7h-2M.5 2.5h7v7h-7z" /> : <rect x=".5" y=".5" width="9" height="9" rx="1" />}
        </svg>
      </button>
      <button type="button" className="winbtn is-close" aria-label="Close" onClick={() => void controls?.close()}>
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M.5.5l9 9M9.5.5l-9 9" /></svg>
      </button>
    </div>
  )
}
