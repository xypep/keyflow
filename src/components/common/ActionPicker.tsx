import { useState, useRef, useEffect } from 'react'
import { theme } from '../../styles/theme'
import { ACTION_REGISTRY, ActionCategory, getCategoryColor, getCategoryIcon, getCategoryLabel } from '../../models/action'

interface ActionPickerProps {
  onSelect: (actionType: string, defaultParams: Record<string, unknown>) => void
  onClose: () => void
  hideTypes?: string[]
}

type SidebarTab = 'favorites' | ActionCategory

const FAVORITES_KEY = 'keyflow_favorite_actions'

function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY)
    return raw ? new Set(JSON.parse(raw)) : new Set()
  } catch {
    return new Set()
  }
}

function saveFavorites(favs: Set<string>) {
  localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favs]))
}

const CATEGORIES: ActionCategory[] = [
  'clipboard', 'interface', 'control_flow', 'execute', 'file', 'system',
  'notification', 'variable', 'web', 'text', 'prompt', 'image',
  'window', 'media', 'browser', 'image_manip', 'telegram',
]

export function ActionPicker({ onSelect, onClose, hideTypes }: ActionPickerProps) {
  const [selectedTab, setSelectedTab] = useState<SidebarTab>('favorites')
  const [search, setSearch] = useState('')
  const [favorites, setFavorites] = useState<Set<string>>(loadFavorites)
  const searchRef = useRef<HTMLInputElement>(null)
  const hidden = new Set(hideTypes || [])

  // If no favorites yet, default to clipboard
  useEffect(() => {
    if (favorites.size === 0 && selectedTab === 'favorites') {
      setSelectedTab('clipboard')
    }
  }, [])

  useEffect(() => { searchRef.current?.focus() }, [])

  const toggleFavorite = (actionType: string, e: React.MouseEvent) => {
    e.stopPropagation()
    const next = new Set(favorites)
    if (next.has(actionType)) {
      next.delete(actionType)
    } else {
      next.add(actionType)
    }
    setFavorites(next)
    saveFavorites(next)
  }

  const query = search.trim().toLowerCase()
  const isSearching = query.length > 0

  const actions = (isSearching
    ? ACTION_REGISTRY.filter((a) =>
        a.name.toLowerCase().includes(query) ||
        a.description.toLowerCase().includes(query) ||
        a.type.toLowerCase().includes(query)
      )
    : selectedTab === 'favorites'
      ? ACTION_REGISTRY.filter((a) => favorites.has(a.type))
      : ACTION_REGISTRY.filter((a) => a.category === selectedTab)
  ).filter(a => !hidden.has(a.type))

  const hasFavorites = favorites.size > 0

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: theme.bgPanel,
          border: `1px solid ${theme.borderLight}`,
          borderRadius: theme.radiusLg,
          width: '580px',
          maxHeight: '560px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{
          padding: '12px 16px',
          borderBottom: `1px solid ${theme.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span style={{ fontSize: '13px', fontWeight: 600, color: theme.textBright }}>
            Add Action
          </span>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: theme.textDim,
              fontSize: '18px',
              cursor: 'pointer',
              padding: '0 4px',
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>

        {/* Search */}
        <div style={{ padding: '8px 12px', borderBottom: `1px solid ${theme.border}` }}>
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') {
                if (search) {
                  setSearch('')
                } else {
                  onClose()
                }
              }
            }}
            placeholder="Search actions..."
            style={{
              width: '100%',
              padding: '7px 10px',
              background: theme.bgInput,
              border: `1px solid ${theme.border}`,
              borderRadius: theme.radius,
              color: theme.text,
              fontSize: '13px',
              outline: 'none',
              boxSizing: 'border-box',
            }}
            onFocus={(e) => e.currentTarget.style.borderColor = theme.accent}
            onBlur={(e) => e.currentTarget.style.borderColor = theme.border}
          />
        </div>

        {/* Body */}
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          {/* Category sidebar */}
          {!isSearching && (
            <div style={{
              width: '160px',
              borderRight: `1px solid ${theme.border}`,
              overflow: 'auto',
              padding: '4px 0',
              flexShrink: 0,
            }}>
              {/* Favorites tab */}
              {hasFavorites && (
                <>
                  <SidebarButton
                    label="Favorites"
                    icon="★"
                    color="#f5c542"
                    active={selectedTab === 'favorites'}
                    onClick={() => setSelectedTab('favorites')}
                  />
                  <div style={{
                    height: '1px',
                    background: theme.border,
                    margin: '4px 12px',
                  }} />
                </>
              )}

              {CATEGORIES.map((cat) => (
                <SidebarButton
                  key={cat}
                  label={getCategoryLabel(cat)}
                  icon={getCategoryIcon(cat)}
                  color={getCategoryColor(cat)}
                  active={selectedTab === cat}
                  onClick={() => setSelectedTab(cat)}
                />
              ))}
            </div>
          )}

          {/* Action list */}
          <div style={{ flex: 1, overflow: 'auto', padding: '4px' }}>
            {actions.length === 0 && (
              <div style={{ padding: '24px 16px', textAlign: 'center', color: theme.textMuted, fontSize: '12px' }}>
                {selectedTab === 'favorites' && !isSearching
                  ? 'No favorites yet — click the star on any action to add it'
                  : `No actions match "${search}"`
                }
              </div>
            )}
            {actions.map((action) => {
              const isFav = favorites.has(action.type)
              return (
                <button
                  key={action.type}
                  onClick={() => onSelect(action.type, { ...action.defaultParams })}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    width: '100%',
                    padding: '8px 10px',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: theme.radius,
                    color: theme.text,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = theme.bgHover}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                >
                  <span style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '6px',
                    background: `${getCategoryColor(action.category)}22`,
                    border: `1px solid ${getCategoryColor(action.category)}44`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '13px',
                    flexShrink: 0,
                    color: getCategoryColor(action.category),
                  }}>
                    {getCategoryIcon(action.category)}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '13px', color: theme.textBright, fontWeight: 500 }}>
                        {action.name}
                      </span>
                      {isSearching && (
                        <span style={{
                          fontSize: '10px',
                          color: getCategoryColor(action.category),
                          marginLeft: 'auto',
                          flexShrink: 0,
                        }}>
                          {getCategoryLabel(action.category)}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '11px', color: theme.textDim, marginTop: '1px' }}>
                      {action.description}
                    </div>
                  </div>
                  {/* Favorite star */}
                  <span
                    onClick={(e) => toggleFavorite(action.type, e)}
                    style={{
                      fontSize: '14px',
                      color: isFav ? '#f5c542' : theme.textMuted,
                      cursor: 'pointer',
                      flexShrink: 0,
                      padding: '2px 4px',
                      opacity: isFav ? 1 : 0.4,
                      transition: 'opacity 0.15s',
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.opacity = '1' }}
                    onMouseLeave={(e) => { if (!isFav) e.currentTarget.style.opacity = '0.4' }}
                    title={isFav ? 'Remove from favorites' : 'Add to favorites'}
                  >
                    {isFav ? '★' : '☆'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

function SidebarButton({ label, icon, color, active, onClick }: {
  label: string
  icon: string
  color: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        width: '100%',
        padding: '7px 12px',
        background: active ? theme.bgActive : 'transparent',
        border: 'none',
        borderLeft: active ? `2px solid ${color}` : '2px solid transparent',
        color: active ? theme.textBright : theme.text,
        fontSize: '12px',
        textAlign: 'left',
        cursor: 'pointer',
      }}
      onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = theme.bgHover }}
      onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = 'transparent' }}
    >
      <span style={{
        width: '22px',
        height: '22px',
        borderRadius: '5px',
        background: active ? `${color}33` : theme.bgInput,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '12px',
        flexShrink: 0,
        color: active ? color : theme.textDim,
      }}>
        {icon}
      </span>
      {label}
    </button>
  )
}
