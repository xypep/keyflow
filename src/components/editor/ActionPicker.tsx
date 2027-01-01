import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { AVAILABLE_ACTIONS, type ActionCategory, type ActionMeta } from '../../models/action'
import { CATEGORIES, CATEGORY_LABELS } from '../../models/actionInfo'
import { getDocument, setDocument } from '../../services/storage'
import { CategoryIcon, Icon, Keys, Popover } from '../ui'

export interface PickerRequest {
  anchor: Element
  /** Only the actions of one category or the favorites, otherwise all */
  only?: ActionCategory | 'favorites'
  onPick: (type: string) => void
}

interface ActionPickerProps extends PickerRequest {
  onClose: () => void
}

const matches = (a: ActionMeta, words: string[]) => {
  const text = `${a.name} ${a.description} ${a.type}`.toLowerCase()
  return words.every((w) => text.includes(w))
}

/** All actions that can be added, by category. The favorites come first. */
export function ActionPicker({ anchor, only, onPick, onClose }: ActionPickerProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [favorites, setFavorites] = useState(() => getDocument<string[]>('favorites') ?? [])
  const list = useRef<HTMLDivElement>(null)
  const byKey = useRef(true)
  const id = useId()

  const sections = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const found = AVAILABLE_ACTIONS.filter((a) => matches(a, words))
    const starred = { key: 'favorites', label: 'Favorites', actions: found.filter((a) => favorites.includes(a.type)) }
    const categories = CATEGORIES
      .filter((c) => !only || c === only)
      .map((c) => ({ key: c as string, label: CATEGORY_LABELS[c], actions: found.filter((a) => a.category === c) }))
    return [...(only && only !== 'favorites' ? [] : [starred]), ...categories].filter((s) => s.actions.length > 0)
  }, [query, favorites, only])

  const shown = sections.flatMap((s) => s.actions.map((action) => ({ section: s.key, action })))
  const current = Math.min(active, shown.length - 1)

  useEffect(() => {
    if (byKey.current) list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const toggleFavorite = (type: string) => {
    const next = favorites.includes(type) ? favorites.filter((t) => t !== type) : [...favorites, type]
    setFavorites(next)
    setDocument('favorites', next)
  }

  const pick = (type: string | undefined) => {
    if (!type) return
    onClose()
    onPick(type)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    byKey.current = true
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((current + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(shown.length, 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      pick(shown[current]?.action.type)
    } else if (e.key === 'Escape' && query) {
      e.stopPropagation()
      setQuery('')
    }
  }

  const count = only && only !== 'favorites' ? shown.length : AVAILABLE_ACTIONS.length
  let index = -1
  return (
    <Popover anchor={anchor} placement={only || anchor.closest('.ed-strip') ? 'right-start' : 'bottom-start'} width={360} className="scr-macros mc-pop mc-pk-pop" role="dialog" label="Add an action" onClose={onClose}>
      <div className="mc-picker">
        <div className="mc-pk-search input-wrap">
          <Icon name="search" />
          <input
            className="input input-sm mc-pk-input"
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={shown.length ? `${id}-${current}` : undefined}
            aria-label="Search actions"
            placeholder={`Search ${count} actions…`}
            spellCheck={false}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0) }}
            onKeyDown={onKeyDown}
          />
        </div>
        <div className="mc-pk-list scroll" id={id} role="listbox" ref={list}>
          {shown.length === 0 && (
            <div className="mc-pk-empty">{query ? `Nothing found for “${query}”` : 'Mark actions with the star to find them here'}</div>
          )}
          {sections.map((section) => [
            <div key={section.key} className="mc-pk-sec" role="presentation">
              {section.key === 'favorites' && <Icon name="star" size={12} />}
              {section.label}
              <span className="mc-pk-n">{section.actions.length}</span>
            </div>,
            ...section.actions.map((action) => {
              const i = ++index
              const starred = favorites.includes(action.type)
              return (
                <div
                  key={`${section.key}-${action.type}`}
                  id={`${id}-${i}`}
                  className="mc-pk-item"
                  role="option"
                  aria-selected={i === current}
                  data-type={action.type}
                  onPointerMove={() => { byKey.current = false; if (i !== current) setActive(i) }}
                  onClick={() => pick(action.type)}
                >
                  <CategoryIcon category={action.category} size="sm" />
                  <span className="mc-pk-text">
                    <span className="mc-pk-name">{action.name}</span>
                    <span className="mc-pk-desc">{action.description}</span>
                  </span>
                  <button
                    type="button"
                    tabIndex={-1}
                    className="mc-pk-fav"
                    aria-pressed={starred}
                    aria-label={starred ? `Remove ${action.name} from the favorites` : `Add ${action.name} to the favorites`}
                    onClick={(e) => { e.stopPropagation(); toggleFavorite(action.type) }}
                  >
                    <Icon name="star" size={14} />
                  </button>
                </div>
              )
            }),
          ])}
        </div>
        <div className="mc-pk-foot">
          <span><Keys keys="up" /><Keys keys="down" /></span>navigate
          <span><Keys keys="enter" /></span>add
          <span className="mc-pk-total">{shown.length} shown</span>
        </div>
      </div>
    </Popover>
  )
}
