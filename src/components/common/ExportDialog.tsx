import { useState } from 'react'
import { theme } from '../../styles/theme'
import { downloadExport } from '../../services/exportService'
import { downloadKMExport } from '../../services/kmExportService'
import type { Macro, MacroAction } from '../../store/macroStore'
import { useMacroStore } from '../../store/macroStore'

interface ExportDialogProps {
  macro: Macro
  onClose: () => void
}

function countDependencies(macro: Macro, allMacros: Macro[]): number {
  const visited = new Set<string>([macro.id])
  let count = 0

  const scan = (actions: MacroAction[]) => {
    for (const a of actions) {
      if (a.type === 'execute_macro') {
        const name = (a.params.macroName as string) || ''
        const dep = allMacros.find(m => m.name === name && !visited.has(m.id))
        if (dep) {
          visited.add(dep.id)
          count++
          scan(dep.actions)
        }
      }
      if (a.children) scan(a.children)
      if (a.thenActions) scan(a.thenActions)
      if (a.elseActions) scan(a.elseActions)
    }
  }
  scan(macro.actions)
  return count
}

export function ExportDialog({ macro, onClose }: ExportDialogProps) {
  const allMacros = useMacroStore(s => s.macros)
  const depCount = countDependencies(macro, allMacros)

  const [exportFormat, setExportFormat] = useState<'keyflow' | 'km'>('keyflow')
  const [includeDeps, setIncludeDeps] = useState(true)
  const [author, setAuthor] = useState('')
  const [description, setDescription] = useState('')
  const [version, setVersion] = useState('1.0.0')
  const [exporting, setExporting] = useState(false)

  const handleExport = async () => {
    setExporting(true)
    try {
      if (exportFormat === 'km') {
        downloadKMExport(macro)
        onClose()
      } else {
        await downloadExport({
          macro,
          includeDependencies: includeDeps,
          author,
          description,
          version,
        })
        onClose()
      }
    } catch (err) {
      console.error('Export failed:', err)
    } finally {
      setExporting(false)
    }
  }

  const fileExt = exportFormat === 'km' ? '.kmmacros' : '.keyflow'
  const fileName = macro.name.replace(/[^a-zA-Z0-9_-]/g, '_') + fileExt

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
        width: '420px',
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
            Export "{macro.name}"
          </span>
          <button onClick={onClose} style={{
            background: 'transparent', border: 'none', color: theme.textDim,
            fontSize: '18px', cursor: 'pointer', padding: '0 4px',
          }}>x</button>
        </div>

        {/* Form */}
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <Field label="Format">
            <div style={{ display: 'flex', gap: '6px' }}>
              <FormatButton
                label=".keyflow"
                sublabel="KeyFlow bundle"
                active={exportFormat === 'keyflow'}
                onClick={() => setExportFormat('keyflow')}
              />
              <FormatButton
                label=".kmmacros"
                sublabel="Keyboard Maestro"
                active={exportFormat === 'km'}
                onClick={() => setExportFormat('km')}
              />
            </div>
          </Field>

          {exportFormat === 'keyflow' && (
            <>
              <Field label="Version">
                <input
                  value={version}
                  onChange={e => setVersion(e.target.value)}
                  style={inputStyle}
                  placeholder="1.0.0"
                />
              </Field>

              <Field label="Author (optional)">
                <input
                  value={author}
                  onChange={e => setAuthor(e.target.value)}
                  style={inputStyle}
                  placeholder="Your name"
                />
              </Field>

              <Field label="Description (optional)">
                <textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  style={{ ...inputStyle, minHeight: 60, resize: 'vertical' }}
                  placeholder="What does this macro do?"
                />
              </Field>

              {depCount > 0 && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: theme.text }}>
                  <input
                    type="checkbox"
                    checked={includeDeps}
                    onChange={e => setIncludeDeps(e.target.checked)}
                  />
                  Include {depCount} sub-macro{depCount !== 1 ? 's' : ''} (dependencies)
                </label>
              )}
            </>
          )}

          {exportFormat === 'km' && (
            <div style={{
              padding: '8px 12px',
              background: `${theme.accent}11`,
              border: `1px solid ${theme.accent}33`,
              borderRadius: theme.radius,
              fontSize: '11px',
              color: theme.textDim,
            }}>
              Actions without a direct Keyboard Maestro equivalent will be exported as comments.
              Triggers (hotkey, typed string) are preserved when possible.
            </div>
          )}

          <div style={{
            padding: '8px 12px',
            background: theme.bg,
            borderRadius: theme.radius,
            fontSize: '11px',
            color: theme.textDim,
          }}>
            Will export as <strong style={{ color: theme.textBright }}>
              {fileName}
            </strong>
            <br />
            {macro.actions.length} action{macro.actions.length !== 1 ? 's' : ''}
            {exportFormat === 'keyflow' && includeDeps && depCount > 0 && ` + ${depCount} dependenc${depCount !== 1 ? 'ies' : 'y'}`}
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: '12px 16px',
          borderTop: `1px solid ${theme.border}`,
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '8px',
        }}>
          <button onClick={onClose} style={cancelBtnStyle}>Cancel</button>
          <button
            onClick={handleExport}
            disabled={exporting}
            style={{ ...exportBtnStyle, opacity: exporting ? 0.5 : 1 }}
          >
            {exporting ? 'Exporting...' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <label style={{ fontSize: '11px', fontWeight: 500, color: theme.textDim }}>{label}</label>
      {children}
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  fontSize: '12px',
  padding: '6px 8px',
  background: theme.bgInput,
  border: `1px solid ${theme.border}`,
  borderRadius: theme.radius,
  color: theme.text,
}

const cancelBtnStyle: React.CSSProperties = {
  padding: '6px 14px',
  borderRadius: '4px',
  fontSize: '12px',
  background: 'transparent',
  border: `1px solid ${theme.borderLight}`,
  color: theme.textDim,
  cursor: 'pointer',
}

const exportBtnStyle: React.CSSProperties = {
  padding: '6px 14px',
  borderRadius: '4px',
  fontSize: '12px',
  background: theme.accent,
  border: 'none',
  color: 'white',
  cursor: 'pointer',
  fontWeight: 500,
}

function FormatButton({ label, sublabel, active, onClick }: {
  label: string
  sublabel: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      style={{
        flex: 1,
        padding: '8px 10px',
        background: active ? `${theme.accent}22` : theme.bgInput,
        border: `1px solid ${active ? theme.accent : theme.border}`,
        borderRadius: theme.radius,
        cursor: 'pointer',
        textAlign: 'left',
      }}
    >
      <div style={{ fontSize: '12px', fontWeight: 600, color: active ? theme.accent : theme.textBright }}>
        {label}
      </div>
      <div style={{ fontSize: '10px', color: theme.textDim, marginTop: '2px' }}>
        {sublabel}
      </div>
    </button>
  )
}
