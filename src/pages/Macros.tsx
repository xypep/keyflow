import { memo, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react'
import { ExportDialog } from '../components/editor/ExportDialog'
import { GROUP_COLORS, GROUP_COLOR_NAMES, groupColor } from '../components/editor/GroupDot'
import { macroMenu } from '../components/macroMenu'
import { TriggerLabel } from '../components/TriggerLabel'
import { Button, Empty, Icon, Keys, PageHead, SearchField, Segmented, Switch, Tactile, confirmDialog, isTyping, openMenu } from '../components/ui'
import { flattenActions } from '../models/actionInfo'
import { describeTrigger } from '../models/triggerInfo'
import { newMacro, openMacro, toggleRun } from '../services/runtime'
import { useAnalyticsStore } from '../store/analyticsStore'
import { useMacroStore, type Macro, type MacroGroup } from '../store/macroStore'
import { useUiStore } from '../store/uiStore'
import { formatAgo, plural } from '../utils/format'

const DRAG_TYPE = 'text/x-keyflow-macro'

type Filter = 'all' | 'on' | 'off'

export function Macros() {
  const { macros, groups, addGroup, toggleGroup } = useMacroStore()
  const logs = useAnalyticsStore((s) => s.logs)
  const go = useUiStore((s) => s.go)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [exported, setExported] = useState<Macro | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || isTyping() || document.querySelector('[role="dialog"]')) return
      e.preventDefault()
      search.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const lastRuns = useMemo(() => new Map(logs.map((l) => [l.macroId, l.timestamp])), [logs])
  const enabledGroups = new Set(groups.filter((g) => g.enabled !== false).map((g) => g.id))
  const isOn = (m: Macro) => m.enabled && enabledGroups.has(m.groupId)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = macros.filter((m) => {
    if (filter !== 'all' && isOn(m) !== (filter === 'on')) return false
    const text = `${m.name} ${groups.find((g) => g.id === m.groupId)?.name} ${m.triggers.map(describeTrigger).join(' ')}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })
  const filtered = words.length > 0 || filter !== 'all'
  const pinned = shown.filter((m) => m.pinned)
  const active = macros.filter(isOn).length
  const allCollapsed = groups.every((g) => !g.expanded)

  const createGroup = () => {
    addGroup('New group')
    setRenaming(useMacroStore.getState().groups.slice(-1)[0].id)
  }
  const rows = (list: Macro[]) => (
    <div className="card lib-list">
      {list.map((m) => <Row key={m.id} macro={m} lastRun={lastRuns.get(m.id)} off={!isOn(m)} exportMacro={setExported} />)}
    </div>
  )

  return (
    <div className="scr-macros page lib-root">
      <PageHead icon="zap" title="Macros" sub={`${plural(macros.length, 'macro')} in ${plural(groups.length, 'group')} · ${active} enabled`}>
        <Button size="sm" variant="ghost" icon="record" tip="Record a macro" tipKeys="F9" onClick={() => go('recorder')}>Record</Button>
        <Button size="sm" variant="ghost" icon="template" onClick={() => go('templates')}>Templates</Button>
        <Button size="sm" variant="ghost" icon="import" tip="Import macros" tipKeys="Ctrl+O" onClick={() => go('import')}>Import</Button>
        <Tactile variant="accent" size="sm" icon="plus" tip="New macro" tipKeys="Ctrl+N" onClick={() => newMacro()}>New macro</Tactile>
      </PageHead>
      <div className="lib-bar">
        <SearchField className="lib-search" inputRef={search} value={query} onChange={setQuery} placeholder="Search macros" trail={<Keys keys="/" />} />
        <Segmented<Filter> size="sm" label="Show" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'on', label: 'Enabled' }, { value: 'off', label: 'Off' }]} />
        <span className="grow" />
        <Button size="sm" variant="ghost" icon="chevrons-up-down" onClick={() => groups.filter((g) => g.expanded !== allCollapsed).forEach((g) => toggleGroup(g.id))}>{allCollapsed ? 'Expand all' : 'Collapse all'}</Button>
        <Button size="sm" variant="ghost" icon="folder-plus" onClick={createGroup}>New group</Button>
      </div>
      <div className="lib-scroll scroll">
        <div className="lib-col">
          {macros.length > 0 && (
            <div className="lib-cols" aria-hidden="true">
              <span /><span>Name</span><span>Trigger</span><span>Actions</span><span>Last run</span><span className="lib-cols-on">On</span><span /><span /><span />
            </div>
          )}
          {pinned.length > 0 && (
            <section className="lib-sec" data-key="pinned" data-open="true" aria-label="Pinned">
              <div className="lib-shead">
                <span className="lib-stoggle"><span className="lib-pinmark"><Icon name="star" size={14} /></span><span className="lib-sname">Pinned</span><span className="lib-scount">{pinned.length}</span></span>
              </div>
              <div className="lib-sbody"><div className="lib-sinner">{rows(pinned)}</div></div>
            </section>
          )}
          {groups.map((group) => {
            const own = shown.filter((m) => m.groupId === group.id && !m.pinned)
            if (filtered && own.length === 0) return null
            const total = macros.filter((m) => m.groupId === group.id).length
            return (
              <Group key={group.id} group={group} open={filtered || group.expanded} total={total} renaming={renaming === group.id} setRenaming={setRenaming}>
                {own.length > 0 ? rows(own) : (
                  <div className="lib-gempty">
                    <span>{total ? 'All macros of this group are pinned' : 'No macros in this group yet'}</span>
                    <Button size="sm" variant="ghost" icon="plus" onClick={() => newMacro(group.id)}>New macro</Button>
                  </div>
                )}
              </Group>
            )
          })}
          {shown.length === 0 && (macros.length === 0 ? (
            <div className="lib-empty">
              <Empty icon="zap" title="No macros yet" actions={<>
                <Button variant="primary" icon="plus" onClick={() => newMacro()}>New macro</Button>
                <Button icon="template" onClick={() => go('templates')}>Use a template</Button>
              </>}>Build a macro from actions, record one, or start with a template.</Empty>
            </div>
          ) : (
            <div className="lib-empty">
              <Empty icon="search" title="Nothing found" actions={<Button onClick={() => { setQuery(''); setFilter('all') }}>Show all macros</Button>}>No macro matches the search and the filter.</Empty>
            </div>
          ))}
        </div>
      </div>
      {exported && <ExportDialog macro={exported} onClose={() => setExported(null)} />}
    </div>
  )
}

function Group({ group, open, total, renaming, setRenaming, children }: {
  group: MacroGroup; open: boolean; total: number; renaming: boolean; setRenaming: (id: string | null) => void; children: React.ReactNode
}) {
  const { toggleGroup, toggleGroupEnabled, renameGroup, deleteGroup, setGroupColor, moveMacroToGroup } = useMacroStore.getState()
  const [dropping, setDropping] = useState(false)
  const on = group.enabled !== false

  const rename = (name: string) => {
    if (name.trim()) renameGroup(group.id, name.trim())
    setRenaming(null)
  }
  const remove = async () => {
    const ok = total === 0 || await confirmDialog({
      title: `Delete “${group.name}”?`, description: `${plural(total, 'macro')} in this group will be deleted too.`, confirmLabel: 'Delete', danger: true,
    })
    if (ok) deleteGroup(group.id)
  }
  const menu = (e: MouseEvent, anchor: Element | { x: number; y: number }) => {
    e.preventDefault()
    openMenu(anchor, [
      { label: 'New macro here', icon: 'plus', onSelect: () => newMacro(group.id) },
      { label: 'Rename', icon: 'pencil', onSelect: () => setRenaming(group.id) },
      { heading: 'Color' },
      ...GROUP_COLORS.map((color, i) => ({ label: GROUP_COLOR_NAMES[i], checked: (group.color ?? GROUP_COLORS[0]) === color, onSelect: () => setGroupColor(group.id, color) })),
      { separator: true },
      { label: 'Delete group', icon: 'trash', danger: true, onSelect: () => void remove() },
    ], { placement: 'bottom-end' })
  }
  const accepts = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE)

  return (
    <section
      className={`lib-sec ${on ? '' : 'is-off'}`}
      data-key={group.id}
      data-open={open}
      data-drop={dropping || undefined}
      aria-label={group.name}
      style={groupColor(group.color)}
      onDragOver={(e) => { if (accepts(e)) { e.preventDefault(); setDropping(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Element | null)) setDropping(false) }}
      onDrop={(e) => {
        setDropping(false)
        const id = e.dataTransfer.getData(DRAG_TYPE)
        if (id) { e.preventDefault(); moveMacroToGroup(id, group.id) }
      }}
    >
      <div className="lib-shead" onContextMenu={(e) => menu(e, { x: e.clientX, y: e.clientY })}>
        {renaming ? (
          <input
            className="input lib-rename"
            aria-label="Name of the group"
            autoFocus
            defaultValue={group.name}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => rename(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setRenaming(null)
            }}
          />
        ) : (
          <button type="button" className="lib-stoggle" aria-expanded={open} onClick={() => toggleGroup(group.id)} onDoubleClick={() => setRenaming(group.id)}>
            <span className="lib-chev"><Icon name="chevron-right" size={14} /></span>
            <span className="lib-gdot" />
            <span className="lib-sname t-trunc">{group.name}</span>
            <span className="lib-scount">{total}</span>
          </button>
        )}
        {!on && <span className="badge lib-offbadge">Off</span>}
        <span className="grow" />
        <Button className="lib-gmore" variant="ghost" size="sm" icon="more" tip={`Options of ${group.name}`} onClick={(e) => menu(e, e.currentTarget)} />
        <Switch size="sm" label={`Group ${group.name} enabled`} checked={on} onChange={() => toggleGroupEnabled(group.id)} />
      </div>
      <div className="lib-sbody" inert={!open}><div className="lib-sinner">{children}</div></div>
    </section>
  )
}

interface RowProps { macro: Macro; lastRun?: number; off: boolean; exportMacro: (macro: Macro) => void }

const Row = memo(function Row({ macro, lastRun, off, exportMacro }: RowProps) {
  const running = useMacroStore((s) => s.runningMacroIds.includes(macro.id))
  const { updateMacro } = useMacroStore.getState()
  const menu = (anchor: Element | { x: number; y: number }) => openMenu(anchor, macroMenu(macro, exportMacro), { placement: 'bottom-end' })
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' && e.ctrlKey) void toggleRun(macro)
    else if (e.key === 'Enter') openMacro(macro.id)
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const all = [...document.querySelectorAll<HTMLElement>('.lib-sec[data-open="true"] .lib-row')]
      all[all.indexOf(e.currentTarget) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
    }
  }
  return (
    <div
      className={`lib-row ${off ? 'is-off' : ''} ${running ? 'is-running' : ''}`}
      data-id={macro.id}
      tabIndex={0}
      aria-label={macro.name}
      draggable
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData(DRAG_TYPE, macro.id) }}
      onClick={(e) => { if (!(e.target as Element).closest('button')) openMacro(macro.id) }}
      onContextMenu={(e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }) }}
      onKeyDown={onKeyDown}
    >
      <button type="button" className="lib-pin" aria-pressed={!!macro.pinned} aria-label={macro.pinned ? `Unpin ${macro.name}` : `Pin ${macro.name}`} data-tip={macro.pinned ? 'Unpin' : 'Pin'} onClick={() => updateMacro(macro.id, { pinned: !macro.pinned })}>
        <Icon name="star" size={14} />
      </button>
      <span className="lib-name"><span className="lib-mname t-trunc">{macro.name}</span></span>
      <span className="lib-trig"><TriggerLabel triggers={macro.triggers} /></span>
      <span className="lib-num">{plural(flattenActions(macro.actions).length, 'action')}</span>
      <span className="lib-last">{running ? <span className="lib-live"><span className="dot dot-accent dot-pulse" />Running</span> : lastRun ? formatAgo(lastRun) : 'Never'}</span>
      <Switch size="sm" label={`${macro.name} enabled`} checked={macro.enabled} onChange={(enabled) => updateMacro(macro.id, { enabled })} />
      <Button className="lib-edit" size="sm" variant="ghost" onClick={() => openMacro(macro.id)}>Edit</Button>
      <Button className="lib-run" size="sm" variant="ghost" icon={running ? 'stop' : 'play'} tip={running ? 'Stop' : 'Run now'} tipKeys="Ctrl+Enter" onClick={() => void toggleRun(macro)} />
      <Button className="lib-more" size="sm" variant="ghost" icon="more" tip="More" onClick={(e) => menu(e.currentTarget)} />
    </div>
  )
})
