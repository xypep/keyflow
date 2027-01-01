import { Fragment, useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { useArmedTriggers, useEngineState } from '../../hooks/useTriggerState'
import { NAVIGATION, PAGES } from '../../models/pages'
import { useMacroStore } from '../../store/macroStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useUiStore } from '../../store/uiStore'
import { plural } from '../../utils/format'
import { Icon, lastInput } from '../ui'
import { DOTS } from './TitleBar'

/** The width only moves after a click, not with Ctrl+B. */
export function toggleSidebar() {
  const app = document.querySelector('.app')
  if (lastInput() === 'pointer') {
    app?.classList.add('is-sb-anim')
    setTimeout(() => app?.classList.remove('is-sb-anim'), 250)
  }
  const { sidebar, setSetting } = useSettingsStore.getState()
  setSetting('sidebar', sidebar === 'collapsed' ? 'expanded' : 'collapsed')
}

export function Sidebar() {
  const { page, engine, go } = useUiStore()
  const collapsed = useSettingsStore((s) => s.sidebar) === 'collapsed'
  const density = useSettingsStore((s) => s.density)
  const macroCount = useMacroStore((s) => s.macros.length)
  const armed = useArmedTriggers().size
  const state = useEngineState(engine === 'connected')
  const nav = useRef<HTMLDivElement>(null)
  const indicator = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const item = nav.current?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!indicator.current) return
    indicator.current.style.opacity = item ? '1' : '0'
    if (!item) return
    indicator.current.toggleAttribute('data-instant', lastInput() === 'keyboard')
    const offset = item.offsetTop + (item.offsetHeight - indicator.current.offsetHeight) / 2
    indicator.current.style.transform = `translateY(${offset}px)`
  }, [page, collapsed, density])

  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const items = [...nav.current!.querySelectorAll<HTMLElement>('.rail-item')]
    items[(items.indexOf(document.activeElement as HTMLElement) + step + items.length) % items.length].focus()
  }

  return (
    <nav className="rail" id="sidebar" aria-label="Main">
      <div className="rail-top">
        <button
          type="button"
          className="rail-toggle"
          aria-controls="sidebar"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          data-tip={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          data-tip-side="right"
          data-tip-kbd="Ctrl+B"
          onClick={toggleSidebar}
        >
          <Icon name={collapsed ? 'sidebar-open' : 'sidebar-close'} />
        </button>
      </div>
      <div className="rail-nav" ref={nav} onKeyDown={onKeyDown}>
        <span className="rail-indicator" ref={indicator} aria-hidden="true" />
        {NAVIGATION.map(({ section, pages }, i) => (
          <Fragment key={section}>
            {section === 'App' && <div className="rail-spacer" />}
            <div className={`rail-section ${i === 0 ? 'is-first' : ''}`}><span className="rail-section-label">{section}</span></div>
            {pages.map((p) => (
              <button
                key={p}
                type="button"
                className="rail-item"
                aria-current={p === page ? 'page' : undefined}
                aria-label={PAGES[p].title}
                data-tip={PAGES[p].title}
                data-tip-side="right"
                data-tip-when="collapsed"
                tabIndex={p === page || (page === 'editor' && p === 'macros') ? 0 : -1}
                onClick={() => go(p)}
              >
                <Icon name={PAGES[p].icon} />
                <span className="rail-label">{PAGES[p].title}</span>
                {p === 'macros' && <span className="rail-meta">{macroCount}</span>}
                {p === 'settings' && <span className="rail-dot" data-status={state.tone} />}
              </button>
            ))}
          </Fragment>
        ))}
      </div>
      <div className="rail-engine">
        <div>
          <button type="button" className="engine-card" tabIndex={collapsed ? -1 : 0} onClick={() => go('settings', { settingsSection: 'engine' })}>
            <span className={`dot ${DOTS[state.tone]}`} />
            <span className="engine-card-text">
              <span className="engine-card-title t-trunc">{state.title}</span>
              <span className="engine-card-sub t-trunc">{engine === 'connected' ? `v${__APP_VERSION__} · ${plural(armed, 'trigger')} armed` : 'Macros cannot run'}</span>
            </span>
          </button>
        </div>
      </div>
    </nav>
  )
}
