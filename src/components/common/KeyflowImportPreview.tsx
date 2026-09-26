import { theme } from '../../styles/theme'
import type { KeyflowImportResult } from '../../services/importService'

interface KeyflowImportPreviewProps {
  result: KeyflowImportResult
  onConfirm: () => void
  onCancel: () => void
}

export function KeyflowImportPreview({ result, onConfirm, onCancel }: KeyflowImportPreviewProps) {
  const { macro, dependencies, manifest, warnings, errors } = result
  const hasErrors = errors.length > 0 || !macro

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.6)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
    }} onClick={onCancel}>
      <div style={{
        background: theme.bgPanel,
        border: `1px solid ${theme.borderLight}`,
        borderRadius: theme.radiusLg,
        width: '480px',
        maxHeight: '450px',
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
            Import .keyflow File
          </span>
          <button onClick={onCancel} style={{
            background: 'transparent', border: 'none', color: theme.textDim,
            fontSize: '18px', cursor: 'pointer', padding: '0 4px',
          }}>x</button>
        </div>

        {/* Content */}
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, overflow: 'auto' }}>
          {errors.length > 0 && (
            <div style={{ padding: '8px 12px', background: '#3a1a1a', borderRadius: theme.radius, border: `1px solid ${theme.error}` }}>
              {errors.map((e, i) => (
                <div key={i} style={{ fontSize: '12px', color: theme.error }}>{e}</div>
              ))}
            </div>
          )}

          {manifest && (
            <div style={{
              display: 'flex',
              gap: '12px',
              padding: '8px 12px',
              background: theme.bg,
              borderRadius: theme.radius,
              fontSize: '11px',
              color: theme.textDim,
            }}>
              <div><strong style={{ color: theme.textBright }}>Version:</strong> {manifest.version}</div>
              {manifest.author && <div><strong style={{ color: theme.textBright }}>Author:</strong> {manifest.author}</div>}
              <div><strong style={{ color: theme.textBright }}>Actions:</strong> {manifest.actionCount}</div>
            </div>
          )}

          {macro && (
            <div style={{
              padding: '10px 14px',
              background: theme.bg,
              borderRadius: theme.radius,
              border: `1px solid ${theme.border}`,
            }}>
              <div style={{ fontSize: '14px', fontWeight: 600, color: theme.textBright }}>{macro.name}</div>
              {manifest?.description && (
                <div style={{ fontSize: '11px', color: theme.textDim, marginTop: '4px' }}>{manifest.description}</div>
              )}
              <div style={{ fontSize: '11px', color: theme.textDim, marginTop: '4px' }}>
                {macro.actions.length} actions | {macro.triggers.length} trigger{macro.triggers.length !== 1 ? 's' : ''} | {macro.variables.length} variable{macro.variables.length !== 1 ? 's' : ''}
              </div>
            </div>
          )}

          {dependencies.length > 0 && (
            <div>
              <div style={{ fontSize: '11px', fontWeight: 600, color: theme.textBright, marginBottom: '4px' }}>
                Dependencies ({dependencies.length}):
              </div>
              {dependencies.map((dep, i) => (
                <div key={i} style={{
                  padding: '6px 10px',
                  background: theme.bg,
                  borderRadius: theme.radius,
                  marginBottom: '4px',
                  fontSize: '12px',
                  color: theme.text,
                }}>
                  {dep.name} <span style={{ color: theme.textDim }}>({dep.actions.length} actions)</span>
                </div>
              ))}
            </div>
          )}

          {warnings.length > 0 && (
            <div>
              <div style={{ fontSize: '11px', fontWeight: 600, color: theme.warning, marginBottom: '4px' }}>Warnings:</div>
              <div style={{
                maxHeight: '80px',
                overflow: 'auto',
                fontSize: '11px',
                color: theme.textDim,
                background: theme.bg,
                padding: '6px 8px',
                borderRadius: theme.radius,
              }}>
                {warnings.map((w, i) => <div key={i}>{w}</div>)}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '12px 16px',
          borderTop: `1px solid ${theme.border}`,
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '8px',
        }}>
          <button onClick={onCancel} style={{
            padding: '6px 14px', borderRadius: '4px', fontSize: '12px',
            background: 'transparent', border: `1px solid ${theme.borderLight}`,
            color: theme.textDim, cursor: 'pointer',
          }}>Cancel</button>
          <button
            onClick={onConfirm}
            disabled={hasErrors}
            style={{
              padding: '6px 14px', borderRadius: '4px', fontSize: '12px',
              background: theme.accent, border: 'none', color: 'white',
              cursor: hasErrors ? 'not-allowed' : 'pointer', fontWeight: 500,
              opacity: hasErrors ? 0.5 : 1,
            }}
          >
            Import
          </button>
        </div>
      </div>
    </div>
  )
}
