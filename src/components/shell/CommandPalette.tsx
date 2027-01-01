import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { actionCategory, categoryIcon } from '../../models/actionInfo'
import { AVAILABLE_ACTIONS } from '../../models/action'
import { NAVIGATION, PAGES } from '../../models/pages'
import { describeTrigger } from '../../models/triggerInfo'
import { newMacro, openMacro, toggleRun } from '../../services/runtime'
import { useMacroStore } from '../../store/macroStore'
import { useRecorderStore } from '../../store/recorderStore'
import { toggleTheme, useUiStore } from '../../store/uiStore'
import { createAction } from '../../models/createAction'
import { Icon, type IconName } from '../ui'

interface Command { group: string; label: string; icon: IconName; hint?: string; search?: string; run: () => void }

/** Commands that match all words, best first. Without a search only the first ones of every group. */
export function findCommands(commands: Command[], query: string, perGroup: number): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const score = (c: Command) => {
    const label = c.label.toLowerCase()
    if (!words.every((w) => label.includes(w) || c.search?.toLowerCase().includes(w))) return 0
    return label.startsWith(words[0]) ? 3 : label.includes(words[0]) ? 2 : 1
  }
  const counts = new Map<string, number>()
  return commands
    .map((command) => ({ command, rank: words.length ? score(command) : 1 }))
    .filter((c) => c.rank > 0)
    .sort((a, b) => b.rank - a.rank)
    .filter(({ command }) => {
      const count = (counts.get(command.group) ?? 0) + 1
      counts.set(command.group, count)
      return count <= perGroup
    })
    .map((c) => c.command)
}

export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen)
  return open ? <Palette /> : null
}

function Palette() {
  const { page, go } = useUiStore()
  const macros = useMacroStore((s) => s.macros)
  const running = useMacroStore((s) => s.runningMacroIds)
  const selectedId = useMacroStore((s) => s.selectedMacroId)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const close = () => useUiStore.setState({ paletteOpen: false })

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    return () => previous?.focus?.({ preventScroll: true })
  }, [])

  const commands = useMemo((): Command[] => {
    const hint = (id: string) => { const trigger = macros.find((m) => m.id === id)?.triggers[0]; return trigger && describeTrigger(trigger) }
    const inEditor = page === 'editor' && selectedId
    return [
      ...(inEditor ? AVAILABLE_ACTIONS.map((a) => ({
        group: 'Add action', label: a.name, icon: categoryIcon(actionCategory(a.type)), search: a.description,
        run: () => useMacroStore.getState().addAction(selectedId, createAction(a.type)),
      })) : []),
      ...NAVIGATION.flatMap((n) => n.pages).map((p) => ({ group: 'Go to', label: PAGES[p].title, icon: PAGES[p].icon, run: () => go(p) })),
      ...macros.map((m) => ({
        group: 'Run macro', label: running.includes(m.id) ? `Stop ${m.name}` : m.name, search: 'run',
        icon: running.includes(m.id) ? 'stop' as const : 'play' as const, hint: hint(m.id), run: () => void toggleRun(m),
      })),
      ...macros.map((m) => ({ group: 'Edit macro', label: m.name, search: 'edit open', icon: 'pencil' as const, hint: hint(m.id), run: () => openMacro(m.id) })),
      { group: 'Commands', label: 'New macro', icon: 'plus', hint: 'Ctrl+N', search: 'create add', run: () => newMacro() },
      { group: 'Commands', label: 'Start or stop recording', icon: 'record', hint: 'F9', run: () => { go('recorder'); useRecorderStore.getState().toggle() } },
      { group: 'Commands', label: 'Switch between light and dark', icon: 'moon', search: 'theme', hint: 'Ctrl+Shift+L', run: toggleTheme },
    ]
  }, [macros, running, page, selectedId, go])

  const found = findCommands(commands, query, query ? 8 : 5)
  // The groups stay together, the one with the best match comes first
  const groups = [...new Set(found.map((c) => c.group))]
  const shown = groups.flatMap((g) => found.filter((c) => c.group === g))
  const current = Math.min(active, shown.length - 1)

  useEffect(() => {
    list.current?.querySelector('[data-highlighted]')?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const choose = (command: Command | undefined) => {
    if (!command) return
    close()
    command.run()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') close()
    else if (e.key === 'Enter') { e.preventDefault(); choose(shown[current]) }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((current + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(shown.length, 1))
    } else if (e.key === 'Tab') e.preventDefault()
    else if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); close() }
  }

  return (
    <div className="cmdk-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) close() }} onKeyDown={onKeyDown}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Search and commands">
        <div className="cmdk-card">
          <div className="cmdk-input-row">
            <Icon name="search" />
            <input
              className="cmdk-input"
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls="cmdk-list"
              aria-activedescendant={shown.length ? `cmdk-${current}` : undefined}
              aria-label="Search macros, screens and actions"
              placeholder="Search macros, screens and actions…"
              spellCheck={false}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0) }}
            />
            <kbd className="kbd">Esc</kbd>
          </div>
          <div className="cmdk-list scroll" id="cmdk-list" role="listbox" ref={list}>
            {shown.length === 0 && <div className="cmdk-empty">Nothing found for “{query}”</div>}
            {shown.map((c, i) => [
              c.group !== shown[i - 1]?.group && <div key={c.group} className="cmdk-group">{c.group}</div>,
              <button
                key={`${c.group}${i}`}
                type="button"
                id={`cmdk-${i}`}
                className="cmdk-item"
                role="option"
                tabIndex={-1}
                aria-selected={i === current}
                data-highlighted={i === current ? '' : undefined}
                onPointerMove={() => i !== current && setActive(i)}
                onClick={() => choose(c)}
              >
                <Icon name={c.icon} />
                <span className="t-trunc">{c.label}</span>
                {c.hint && <span className="cmdk-hint">{c.hint}</span>}
              </button>,
            ])}
          </div>
        </div>
        <div className="cmdk-foot">
          <span><Keys2 k="↑" /><Keys2 k="↓" />navigate</span>
          <span><Keys2 k="↵" />choose</span>
          <span><Keys2 k="Esc" />close</span>
        </div>
      </div>
    </div>
  )
}

const Keys2 = ({ k }: { k: string }) => <kbd className="kbd">{k}</kbd>
