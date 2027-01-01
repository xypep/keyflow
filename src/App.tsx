import { useEffect, type ComponentType } from 'react'
import { PromptDialog } from './components/common/PromptDialog'
import { StorageNotice } from './components/common/StorageNotice'
import { CommandPalette } from './components/shell/CommandPalette'
import { Sidebar, toggleSidebar } from './components/shell/Sidebar'
import { TitleBar } from './components/shell/TitleBar'
import { Overlays } from './components/ui'
import { Agent } from './pages/Agent'
import { Dashboard } from './pages/Dashboard'
import { Editor } from './pages/Editor'
import { Import } from './pages/Import'
import { Insights } from './pages/Insights'
import { Loading } from './pages/Loading'
import { Macros } from './pages/Macros'
import { Recorder, RecordingPill } from './pages/Recorder'
import { Settings } from './pages/Settings'
import { Templates } from './pages/Templates'
import { TestWindow } from './pages/TestWindow'
import { connectEngine, newMacro, startRuntime } from './services/runtime'
import { useRecorderStore } from './store/recorderStore'
import { toggleTheme, useUiStore, type Page } from './store/uiStore'

const VIEWS: Record<Page, ComponentType> = {
  loading: Loading, dashboard: Dashboard, macros: Macros, editor: Editor, agent: Agent, insights: Insights,
  test: TestWindow, recorder: Recorder, templates: Templates, import: Import, settings: Settings,
}

const go = (page: Page) => () => useUiStore.getState().go(page)

/** Work on every page. Ctrl+letter, or a function key */
const SHORTCUTS: Record<string, () => void> = {
  'Ctrl+b': toggleSidebar,
  'Ctrl+k': () => useUiStore.setState((s) => ({ paletteOpen: !s.paletteOpen })),
  'Ctrl+Shift+l': toggleTheme,
  'Ctrl+1': go('dashboard'),
  'Ctrl+2': go('macros'),
  'Ctrl+3': go('agent'),
  'Ctrl+n': () => newMacro(),
  'Ctrl+o': go('import'),
  'Ctrl+,': go('settings'),
  F9: () => {
    go('recorder')()
    useRecorderStore.getState().toggle()
  },
}

function onShortcut(e: KeyboardEvent) {
  if (e.defaultPrevented || e.altKey || e.metaKey) return
  const action = SHORTCUTS[`${e.ctrlKey ? 'Ctrl+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.key.length === 1 ? e.key.toLowerCase() : e.key}`]
  if (!action) return
  e.preventDefault()
  if (!e.repeat) action()
}

function App() {
  const page = useUiStore((s) => s.page)
  const View = VIEWS[page]

  useEffect(() => {
    window.addEventListener('keydown', onShortcut)
    return () => window.removeEventListener('keydown', onShortcut)
  }, [])

  useEffect(() => {
    if (!window.keyflow) {
      // In a plain browser, for looking at the pages
      useUiStore.setState({ engine: 'offline' })
      return
    }
    const stop = startRuntime()
    void connectEngine()
    return stop
  }, [])

  return (
    <div className="app" data-layout={page === 'loading' ? 'full' : page === 'editor' ? 'focus' : 'app'}>
      <TitleBar />
      <div className="body">
        <Sidebar />
        <div className="viewport">
          <main id="view" key={page} className={page === 'loading' ? '' : 'view-enter'}>
            <StorageNotice />
            <View />
          </main>
        </div>
      </div>
      <CommandPalette />
      <PromptDialog />
      <RecordingPill />
      <Overlays />
    </div>
  )
}

export default App
