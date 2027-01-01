import { useEffect, useMemo, useRef, useState } from 'react'
import { ActionGraph } from '../components/editor/ActionGraph'
import { ActionList } from '../components/editor/ActionList'
import { ActionPicker, type PickerRequest } from '../components/editor/ActionPicker'
import { EDITOR_MENUS, editorCommands, editorKey, editorMenu, type EditorMenu, type EditorView } from '../components/editor/commands'
import { ExportDialog } from '../components/editor/ExportDialog'
import { groupColor } from '../components/editor/GroupDot'
import { HistoryPanel } from '../components/editor/HistoryPanel'
import { PropertiesPanel } from '../components/editor/PropertiesPanel'
import { TriggersPanel } from '../components/editor/TriggersPanel'
import { VariablesPanel } from '../components/editor/VariablesPanel'
import { Button, CategoryIcon, Empty, Icon, Keys, Segmented, Switch, Tabs, Tactile, isTyping, openMenu } from '../components/ui'
import { useTriggerState } from '../hooks/useTriggerState'
import { AVAILABLE_ACTIONS } from '../models/action'
import { CATEGORIES, CATEGORY_LABELS, actionCategory, actionName, categoryIcon, flattenActions } from '../models/actionInfo'
import { describeTrigger, TRIGGERS } from '../models/triggerInfo'
import { useAnalyticsStore } from '../store/analyticsStore'
import { useDebugStore } from '../store/debugStore'
import { useMacroStore, type Macro } from '../store/macroStore'
import { useUiStore, type EditorTab } from '../store/uiStore'
import { formatAgo, formatDuration, plural } from '../utils/format'

const TABS: { value: EditorTab; label: string; icon: 'sliders' | 'zap' | 'variable' | 'history' }[] = [
  { value: 'properties', label: 'Properties', icon: 'sliders' },
  { value: 'triggers', label: 'Triggers', icon: 'zap' },
  { value: 'variables', label: 'Variables', icon: 'variable' },
  { value: 'history', label: 'History', icon: 'history' },
]

const COUNTS = new Map(CATEGORIES.map((c) => [c, AVAILABLE_ACTIONS.filter((a) => a.category === c).length]))

export function Editor() {
  const macro = useMacroStore((s) => s.macros.find((m) => m.id === s.selectedMacroId))
  const go = useUiStore((s) => s.go)
  if (!macro) {
    return (
      <div className="scr-macros page ed-root is-missing">
        <Empty icon="zap" title="No macro is open" actions={<Button size="sm" onClick={() => go('macros')}>Show all macros</Button>} />
      </div>
    )
  }
  return <MacroEditor key={macro.id} macro={macro} />
}

function MacroEditor({ macro }: { macro: Macro }) {
  const { editorTab, editorFrom, go } = useUiStore()
  const groups = useMacroStore((s) => s.groups)
  const running = useMacroStore((s) => s.runningMacroIds.includes(macro.id))
  const debugging = useDebugStore((s) => s.active && s.macroId === macro.id)
  const { updateMacro, moveMacroToGroup } = useMacroStore.getState()
  const group = groups.find((g) => g.id === macro.groupId)
  const [view, setView] = useState<'list' | 'graph'>('list')
  const [panelOpen, setPanelOpen] = useState(true)
  const [picker, setPicker] = useState<PickerRequest | null>(null)
  const [exporting, setExporting] = useState(false)
  const search = useRef<HTMLButtonElement>(null)

  const ui: EditorView = {
    view, setView, panelOpen, setPanelOpen,
    pickAction: () => setPicker({ anchor: search.current!, onPick: editorCommands.add }),
    exportMacro: () => setExporting(true),
  }
  const latest = useRef(ui)
  latest.current = ui
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('[role="dialog"], [role="menu"]')) return
      if (editorKey(e, isTyping(), latest.current)) e.preventDefault()
    }
    // The two buttons at the side of the mouse
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 3) useMacroStore.getState().navigateBack()
      else if (e.button === 4) useMacroStore.getState().navigateForward()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [])

  const showTab = (tab: EditorTab) => { useUiStore.setState({ editorTab: tab }); setPanelOpen(true) }

  return (
    <div className="scr-macros page ed-root" data-view={view}>
      <header className="ed-top">
        <Button className="ed-back" variant="ghost" size="sm" icon="arrow-left" tip="Back" onClick={() => go(editorFrom === 'editor' ? 'macros' : editorFrom)} />
        <div className="ed-ident">
          <input
            className="ed-name"
            aria-label="Name of the macro"
            spellCheck={false}
            style={{ width: `${Math.max(8, macro.name.length + 2)}ch` }}
            value={macro.name}
            onChange={(e) => updateMacro(macro.id, { name: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }}
          />
          <button
            type="button"
            className="ed-group"
            aria-haspopup="menu"
            data-tip="Move to another group"
            style={groupColor(group?.color)}
            onClick={(e) => openMenu(e.currentTarget, groups.map((g) => ({ label: g.name, checked: g.id === macro.groupId, onSelect: () => moveMacroToGroup(macro.id, g.id) })))}
          >
            <span className="ed-gdot" />
            <span className="ed-gname t-trunc">{group?.name ?? 'No group'}</span>
            <Icon name="chevron-down" size={12} />
          </button>
        </div>
        <span className="ed-top-sep" />
        <MenuBar macro={macro} ui={ui} />
        <span className="grow" />
        <div className="ed-top-tools">
          <Switch className="ed-enable" size="sm" showLabel label="Enabled" checked={macro.enabled} onChange={(enabled) => updateMacro(macro.id, { enabled })} />
          <span className="divider-v" />
          <Button size="sm" icon="bug" tip="Debug step by step" tipKeys="F5" pressed={debugging} disabled={running || macro.actions.length === 0} onClick={debugging ? editorCommands.stop : editorCommands.debug}>Debug</Button>
          <Tactile className="mc-run" variant={running ? 'danger' : 'accent'} size="sm" icon={running ? 'stop' : 'play-solid'} tip={running ? 'Stop macro' : 'Run macro'} tipKeys="Ctrl+Enter" disabled={debugging} onClick={editorCommands.run}>
            {running ? 'Stop' : 'Run'}
          </Tactile>
        </div>
      </header>
      <ContextBar macro={macro} ui={ui} showTab={showTab} />
      {debugging && <DebugBar macro={macro} />}
      <div className="ed-main">
        <nav className="ed-strip" aria-label="Add actions">
          <div className="ed-strip-scroll" role="toolbar" aria-orientation="vertical">
            <button ref={search} type="button" className="ed-sbtn is-search" aria-haspopup="dialog" aria-label="Search all actions" data-tip="Search all actions" data-tip-keys="A" onClick={ui.pickAction}><Icon name="search" /></button>
            <span className="ed-strip-sep" />
            <StripButton label="Favorites" icon="star" id="favorites" active={picker?.only} pick={setPicker} />
            <span className="ed-strip-sep" />
            {CATEGORIES.map((c) => <StripButton key={c} id={c} label={`${CATEGORY_LABELS[c]} · ${COUNTS.get(c)}`} icon={categoryIcon(c)} active={picker?.only} pick={setPicker} />)}
          </div>
        </nav>
        <section className="ed-center" data-view={view} aria-label="Actions">
          {view === 'graph' ? <ActionGraph macro={macro} /> : (
            <div className="ed-ascroll scroll" onClick={(e) => { if (e.target === e.currentTarget) editorCommands.deselect() }}>
              <div className="ed-acol"><ActionList macro={macro} panelOpen={panelOpen && editorTab === 'properties'} pick={setPicker} /></div>
            </div>
          )}
        </section>
        <aside className="ed-panel" data-open={panelOpen} aria-label="Panel">
          <div className="ed-prail" role="toolbar" aria-orientation="vertical">
            <Button className="ed-popen" variant="ghost" size="sm" icon="chevron-left" tip="Show panel" tipKeys="Ctrl+." onClick={() => setPanelOpen(true)} />
            <span className="ed-strip-sep" />
            {TABS.map((t) => <button key={t.value} type="button" className="ed-sbtn" aria-label={t.label} data-tip={t.label} onClick={() => showTab(t.value)}><Icon name={t.icon} /></button>)}
          </div>
          <div className="ed-pbox">
            <div className="ed-phead">
              <Tabs
                label="Panel"
                value={editorTab}
                onChange={showTab}
                tabs={TABS.map(({ value, label }) => ({
                  value, label, count: (value === 'triggers' ? macro.triggers.length : value === 'variables' ? macro.variables.length : 0) || undefined,
                }))}
              />
              <Button className="ed-pclose" variant="ghost" size="sm" icon="chevron-right" tip="Hide panel" tipKeys="Ctrl+." onClick={() => setPanelOpen(false)} />
            </div>
            <div className="ed-pbody" data-tab={editorTab}>
              {editorTab === 'history' ? <HistoryPanel macro={macro} /> : (
                <div className="pn-scroll scroll" key={editorTab}>
                  {editorTab === 'properties' && <PropertiesPanel macro={macro} />}
                  {editorTab === 'triggers' && <TriggersPanel macro={macro} />}
                  {editorTab === 'variables' && <VariablesPanel macro={macro} />}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
      <StatusBar macro={macro} running={running} />
      {picker && <ActionPicker {...picker} onClose={() => setPicker(null)} />}
      {exporting && <ExportDialog macro={macro} onClose={() => setExporting(false)} />}
    </div>
  )
}

function StripButton({ id, label, icon, active, pick }: {
  id: NonNullable<PickerRequest['only']>; label: string; icon: Parameters<typeof Icon>[0]['name']; active?: string; pick: (request: PickerRequest) => void
}) {
  return (
    <button
      type="button"
      className="ed-sbtn"
      data-cat={id === 'favorites' ? undefined : id}
      data-sid={id === 'favorites' ? 'common' : id}
      aria-haspopup="dialog"
      aria-expanded={active === id}
      aria-label={label}
      data-tip={label}
      onClick={(e) => pick({ anchor: e.currentTarget, only: id, onPick: editorCommands.add })}
    >
      <Icon name={icon} />
    </button>
  )
}

function MenuBar({ macro, ui }: { macro: Macro; ui: EditorView }) {
  const open = (menu: EditorMenu, anchor: Element) => openMenu(anchor, editorMenu(menu, macro, ui), { width: 230 })
  return (
    <div
      className="ed-menubar"
      role="menubar"
      onKeyDown={(e) => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        if (!step) return
        const buttons = [...e.currentTarget.querySelectorAll('button')]
        buttons[(buttons.indexOf(e.target as HTMLButtonElement) + step + buttons.length) % buttons.length]?.focus()
      }}
    >
      {EDITOR_MENUS.map((menu, i) => (
        <button key={menu} type="button" className="ed-mbtn" role="menuitem" aria-haspopup="menu" tabIndex={i === 0 ? 0 : -1} onClick={(e) => open(menu, e.currentTarget)}>{menu}</button>
      ))}
    </div>
  )
}

function ContextBar({ macro, ui, showTab }: { macro: Macro; ui: EditorView; showTab: (tab: EditorTab) => void }) {
  const selectedId = useMacroStore((s) => s.expandedActionId)
  const all = useMemo(() => flattenActions(macro.actions), [macro.actions])
  const index = all.findIndex((a) => a.id === selectedId)
  const action = all[index]
  const [first, ...others] = macro.triggers
  return (
    <div className="ed-ctx" role="toolbar" aria-label="Selection">
      <div className="ed-ctx-body">
        {action ? <>
          <span className="ed-ctx-act">
            <CategoryIcon category={actionCategory(action.type)} size="sm" />
            <span className="ed-ctx-name t-trunc">{actionName(action.type)}</span>
            <span className="ed-ctx-step t-num">Step {index + 1} of {all.length}</span>
          </span>
          <span className="ed-ctx-sep" />
          <Button className="ed-cbtn" variant="ghost" size="sm" icon="arrow-up" tip="Move up" tipKeys="Alt+Up" disabled={!editorCommands.canMove(-1)} onClick={() => editorCommands.move(-1)} />
          <Button className="ed-cbtn" variant="ghost" size="sm" icon="arrow-down" tip="Move down" tipKeys="Alt+Down" disabled={!editorCommands.canMove(1)} onClick={() => editorCommands.move(1)} />
          <Button className="ed-cbtn" variant="ghost" size="sm" icon="copy" tip="Duplicate" tipKeys="Ctrl+D" onClick={editorCommands.duplicate} />
          <Button className="ed-cbtn is-danger" variant="ghost" size="sm" icon="trash" tip="Delete" tipKeys="Del" onClick={editorCommands.remove} />
        </> : <>
          <span className="ed-ctx-title"><Icon name="zap" size={14} /><span>Macro</span></span>
          <span className="ed-ctx-sep" />
          <button type="button" className="ed-ctx-chip" data-tip="Edit triggers" onClick={() => showTab('triggers')}>
            {first ? <><Icon name={TRIGGERS[first.type].icon} size={14} /><span className="t-trunc">{describeTrigger(first)}</span></> : <><Icon name="zap" size={14} />No trigger</>}
            {others.length > 0 && <span className="ed-ctx-more">+{others.length}</span>}
          </button>
          <button type="button" className="ed-ctx-chip" data-tip="Edit variables" onClick={() => showTab('variables')}>
            <Icon name="variable" size={14} />{plural(macro.variables.length, 'variable')}
          </button>
          <span className="ed-ctx-hint">Select an action to edit it · <Keys keys="A" /> adds one</span>
        </>}
      </div>
      <span className="grow" />
      <Segmented size="sm" label="View" value={ui.view} onChange={ui.setView} options={[{ value: 'list', label: 'List', icon: 'list', tip: 'Alt+1' }, { value: 'graph', label: 'Graph', icon: 'workflow', tip: 'Alt+2' }]} />
    </div>
  )
}

function DebugBar({ macro }: { macro: Macro }) {
  const { currentActionId, currentActionType } = useDebugStore()
  const all = useMemo(() => flattenActions(macro.actions), [macro.actions])
  return (
    <div className="mc-dbg" role="toolbar" aria-label="Debugger">
      <span className="mc-dbg-state"><Icon name="bug" size={14} />{currentActionId ? 'Paused' : 'Starting'}</span>
      {currentActionId && (
        <span className="mc-dbg-step">before step <b>{all.findIndex((a) => a.id === currentActionId) + 1}</b> of {all.length} · <span className="mc-dbg-cur t-trunc">{actionName(currentActionType ?? '')}</span></span>
      )}
      <span className="grow" />
      <Button size="sm" icon="step-over" tip="Run this action" tipKeys="F10" disabled={!currentActionId} onClick={editorCommands.step}>Step</Button>
      <Button size="sm" icon="skip-forward" tip="Run to the end" tipKeys="F5" disabled={!currentActionId} onClick={editorCommands.debug}>Continue</Button>
      <Button size="sm" variant="danger" icon="stop" tip="Stop debugging" tipKeys="Shift+F5" onClick={editorCommands.stop}>Stop</Button>
    </div>
  )
}

function StatusBar({ macro, running }: { macro: Macro; running: boolean }) {
  const trigger = useTriggerState(macro)
  const last = useAnalyticsStore((s) => s.logs.findLast((l) => l.macroId === macro.id))
  return (
    <footer className="ed-status">
      <span className="ed-st"><Icon name="list" size={12} /><span className="t-num">{plural(flattenActions(macro.actions).length, 'action')}</span></span>
      <span className="ed-st"><span className="dot" data-tone={trigger.tone} />{trigger.title}</span>
      <span className="grow" />
      {running
        ? <span className="ed-st ed-st-run" role="status"><i className="st-spin" />Running…</span>
        : last && (
          <span className={`ed-st ed-st-run is-${last.status}`} role="status">
            <Icon name={last.status === 'success' ? 'check' : last.status === 'error' ? 'alert-circle' : 'stop'} size={12} />
            {last.status === 'success' ? 'Success' : last.status === 'error' ? 'Failed' : 'Stopped'} · {formatDuration(last.durationMs)} · {formatAgo(last.timestamp)}
          </span>
        )}
    </footer>
  )
}
