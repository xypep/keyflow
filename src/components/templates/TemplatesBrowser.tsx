import { useState } from 'react'
import { theme } from '../../styles/theme'
import { getTemplatesByCategory, type Template } from '../../services/templateService'
import { useMacroStore } from '../../store/macroStore'
import { v4 as uuid } from 'uuid'
import type { MacroAction } from '../../store/macroStore'

interface TemplatesBrowserProps {
  onClose: () => void
}

function reIdActions(actions: MacroAction[]): MacroAction[] {
  return actions.map(a => ({
    ...a,
    id: uuid(),
    children: a.children ? reIdActions(a.children) : undefined,
    thenActions: a.thenActions ? reIdActions(a.thenActions) : undefined,
    elseActions: a.elseActions ? reIdActions(a.elseActions) : undefined,
  }))
}

const categoryColors: Record<string, string> = {
  Text: theme.actionClipboard,
  Files: theme.actionFile,
  Windows: theme.actionSystem,
  Productivity: theme.actionExecute,
  System: theme.actionVariable,
}

export function TemplatesBrowser({ onClose }: TemplatesBrowserProps) {
  const grouped = getTemplatesByCategory()
  const categories = Object.keys(grouped)
  const [selectedCategory, setSelectedCategory] = useState(categories[0] || 'Text')
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null)

  const handleUseTemplate = (template: Template) => {
    const store = useMacroStore.getState()
    const groupId = store.groups[0]?.id || 'default'

    store.addMacro(groupId)
    const allMacros = useMacroStore.getState().macros
    const newMacro = allMacros[allMacros.length - 1]
    if (newMacro) {
      store.updateMacro(newMacro.id, {
        name: template.name,
        actions: reIdActions(template.actions),
        triggers: template.triggers.map(t => ({ ...t, id: uuid() })),
        variables: [...template.variables],
      })
      store.selectMacro(newMacro.id)
    }
    onClose()
  }

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.6)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
    }} onClick={onClose}>
      <div style={{
        background: theme.bgPanel,
        border: `1px solid ${theme.borderLight}`,
        borderRadius: theme.radiusLg,
        width: '600px',
        maxHeight: '500px',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{
          padding: '14px 16px',
          borderBottom: `1px solid ${theme.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span style={{ fontSize: '14px', fontWeight: 600, color: theme.textBright }}>
            Starter Templates
          </span>
          <button onClick={onClose} style={{
            background: 'transparent', border: 'none', color: theme.textDim,
            fontSize: '18px', cursor: 'pointer', padding: '0 4px',
          }}>x</button>
        </div>

        {/* Category tabs */}
        <div style={{
          display: 'flex',
          gap: '2px',
          padding: '8px 12px',
          borderBottom: `1px solid ${theme.border}`,
        }}>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => { setSelectedCategory(cat); setSelectedTemplate(null) }}
              style={{
                padding: '4px 12px',
                borderRadius: theme.radius,
                fontSize: '12px',
                background: selectedCategory === cat ? theme.bgActive : 'transparent',
                color: selectedCategory === cat ? theme.textBright : theme.textDim,
                border: selectedCategory === cat ? `1px solid ${theme.borderLight}` : '1px solid transparent',
                cursor: 'pointer',
              }}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Template list + detail */}
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden', minHeight: '300px' }}>
          {/* List */}
          <div style={{
            width: '240px',
            borderRight: `1px solid ${theme.border}`,
            overflowY: 'auto',
          }}>
            {(grouped[selectedCategory] || []).map(t => (
              <div
                key={t.id}
                onClick={() => setSelectedTemplate(t)}
                style={{
                  padding: '10px 14px',
                  cursor: 'pointer',
                  background: selectedTemplate?.id === t.id ? theme.bgSelected : 'transparent',
                  borderBottom: `1px solid ${theme.border}`,
                }}
                onMouseEnter={e => {
                  if (selectedTemplate?.id !== t.id) e.currentTarget.style.background = theme.bgHover
                }}
                onMouseLeave={e => {
                  if (selectedTemplate?.id !== t.id) e.currentTarget.style.background = 'transparent'
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 500, color: theme.textBright }}>{t.name}</div>
                <div style={{ fontSize: '10px', color: theme.textDim, marginTop: '2px' }}>
                  {t.actions.length} action{t.actions.length !== 1 ? 's' : ''}
                  {t.triggers.length > 0 && ` | ${t.triggers[0].type.replace('_', ' ')}`}
                </div>
              </div>
            ))}
          </div>

          {/* Detail */}
          <div style={{ flex: 1, padding: '16px', overflowY: 'auto' }}>
            {selectedTemplate ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <div style={{
                    display: 'inline-block',
                    padding: '2px 8px',
                    borderRadius: '10px',
                    fontSize: '10px',
                    fontWeight: 600,
                    background: `${categoryColors[selectedTemplate.category] || theme.accent}22`,
                    color: categoryColors[selectedTemplate.category] || theme.accent,
                    marginBottom: '6px',
                  }}>
                    {selectedTemplate.category}
                  </div>
                  <div style={{ fontSize: '16px', fontWeight: 600, color: theme.textBright }}>
                    {selectedTemplate.name}
                  </div>
                </div>

                <div style={{ fontSize: '12px', color: theme.text, lineHeight: '1.5' }}>
                  {selectedTemplate.description}
                </div>

                <div style={{
                  padding: '8px 12px',
                  background: theme.bg,
                  borderRadius: theme.radius,
                  fontSize: '11px',
                  color: theme.textDim,
                }}>
                  <div><strong style={{ color: theme.textBright }}>Actions:</strong> {selectedTemplate.actions.length}</div>
                  {selectedTemplate.triggers.length > 0 && (
                    <div style={{ marginTop: '4px' }}>
                      <strong style={{ color: theme.textBright }}>Trigger:</strong>{' '}
                      {selectedTemplate.triggers.map(t => {
                        if (t.type === 'hotkey') {
                          const cfg = t.config as { key: string; modifiers: string[] }
                          return `${(cfg.modifiers || []).map((m: string) => m.charAt(0).toUpperCase() + m.slice(1)).join('+')}${cfg.modifiers?.length ? '+' : ''}${cfg.key}`
                        }
                        if (t.type === 'typed_string') return `Type "${(t.config as { text: string }).text}"`
                        return t.type
                      }).join(', ')}
                    </div>
                  )}
                  {selectedTemplate.variables.length > 0 && (
                    <div style={{ marginTop: '4px' }}>
                      <strong style={{ color: theme.textBright }}>Variables:</strong>{' '}
                      {selectedTemplate.variables.map(v => v.name).join(', ')}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => handleUseTemplate(selectedTemplate)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: theme.radius,
                    fontSize: '13px',
                    fontWeight: 500,
                    background: theme.accent,
                    border: 'none',
                    color: 'white',
                    cursor: 'pointer',
                    alignSelf: 'flex-start',
                  }}
                >
                  Use This Template
                </button>
              </div>
            ) : (
              <div style={{
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: theme.textMuted,
                fontSize: '13px',
              }}>
                Select a template to preview
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
