import { theme } from '../../styles/theme'
import type { KMImportResult } from '../../services/importKM'
import type { PAImportResult } from '../../services/importPA'
import type { KFV1ImportResult } from '../../services/importKFV1'

interface ImportPreviewProps {
  source: 'km' | 'pa' | 'v1'
  kmResult?: KMImportResult
  paResult?: PAImportResult
  v1Result?: KFV1ImportResult
  onConfirm: () => void
  onCancel: () => void
}

export function ImportPreview({ source, kmResult, paResult, v1Result, onConfirm, onCancel }: ImportPreviewProps) {
  const isKM = source === 'km' && kmResult
  const isPA = source === 'pa' && paResult
  const isV1 = source === 'v1' && v1Result

  const macroCount = isKM ? kmResult.macros.length : (isPA || isV1) ? 1 : 0
  const totalActions = isKM ? kmResult.totalActions : isPA ? paResult.totalActions : isV1 ? v1Result.totalActions : 0
  const unsupported = isKM ? kmResult.unsupportedCount : isPA ? paResult.unsupportedCount : isV1 ? v1Result.unsupportedCount : 0
  const errors = isKM ? kmResult.errors : isPA ? paResult.errors : isV1 ? v1Result.errors : []
  const warnings = isKM
    ? kmResult.macros.flatMap((m) => m.warnings)
    : isPA ? paResult.warnings : isV1 ? v1Result.warnings : []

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
        width: '500px',
        maxHeight: '500px',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={{
          padding: '14px 16px',
          borderBottom: `1px solid ${theme.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span style={{ fontSize: '14px', fontWeight: 600, color: theme.textBright }}>
            Import from {source === 'km' ? 'Keyboard Maestro' : source === 'v1' ? 'KeyFlow V1' : 'Power Automate'}
          </span>
          <button onClick={onCancel} style={{
            background: 'transparent', border: 'none', color: theme.textDim,
            fontSize: '18px', cursor: 'pointer', padding: '0 4px',
          }}>x</button>
        </div>

        {/* Summary */}
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, overflow: 'auto' }}>
          {errors.length > 0 && (
            <div style={{ padding: '8px 12px', background: '#3a1a1a', borderRadius: theme.radius, border: `1px solid ${theme.error}` }}>
              {errors.map((e, i) => (
                <div key={i} style={{ fontSize: '12px', color: theme.error }}>{e}</div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: '16px' }}>
            <StatBox label="Macros" value={macroCount} />
            <StatBox label="Actions" value={totalActions} />
            <StatBox label="Supported" value={totalActions - unsupported} color={theme.success} />
            <StatBox label="Unsupported" value={unsupported} color={unsupported > 0 ? theme.warning : theme.textDim} />
          </div>

          {isKM && kmResult.macros.map((m, i) => (
            <div key={i} style={{
              padding: '8px 12px',
              background: theme.bg,
              borderRadius: theme.radius,
              border: `1px solid ${theme.border}`,
            }}>
              <div style={{ fontSize: '13px', fontWeight: 500, color: theme.textBright }}>{m.name}</div>
              <div style={{ fontSize: '11px', color: theme.textDim, marginTop: '2px' }}>
                {m.actions.length} actions
                {m.warnings.length > 0 && (
                  <span style={{ color: theme.warning }}> ({m.warnings.length} unsupported)</span>
                )}
              </div>
            </div>
          ))}

          {isPA && (
            <div style={{
              padding: '8px 12px',
              background: theme.bg,
              borderRadius: theme.radius,
              border: `1px solid ${theme.border}`,
            }}>
              <div style={{ fontSize: '13px', fontWeight: 500, color: theme.textBright }}>{paResult.name}</div>
              <div style={{ fontSize: '11px', color: theme.textDim, marginTop: '2px' }}>
                {paResult.actions.length} actions
                {paResult.unsupportedCount > 0 && (
                  <span style={{ color: theme.warning }}> ({paResult.unsupportedCount} unsupported)</span>
                )}
              </div>
            </div>
          )}

          {isV1 && (
            <div style={{
              padding: '8px 12px',
              background: theme.bg,
              borderRadius: theme.radius,
              border: `1px solid ${theme.border}`,
            }}>
              <div style={{ fontSize: '13px', fontWeight: 500, color: theme.textBright }}>{v1Result.name}</div>
              <div style={{ fontSize: '11px', color: theme.textDim, marginTop: '2px' }}>
                {v1Result.actions.length} actions converted
                {v1Result.unsupportedCount > 0 && (
                  <span style={{ color: theme.warning }}> ({v1Result.unsupportedCount} unsupported)</span>
                )}
              </div>
            </div>
          )}

          {warnings.length > 0 && (
            <div>
              <div style={{ fontSize: '11px', fontWeight: 600, color: theme.warning, marginBottom: '4px' }}>
                Unsupported actions (will appear as error nodes):
              </div>
              <div style={{
                maxHeight: '120px',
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
          <button onClick={onCancel} style={cancelBtnStyle}>Cancel</button>
          <button
            onClick={onConfirm}
            disabled={errors.length > 0 || macroCount === 0}
            style={{
              ...confirmBtnStyle,
              opacity: (errors.length > 0 || macroCount === 0) ? 0.5 : 1,
            }}
          >
            Import {macroCount} macro{macroCount !== 1 ? 's' : ''}
          </button>
        </div>
      </div>
    </div>
  )
}

function StatBox({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <div style={{
      flex: 1,
      padding: '8px',
      background: theme.bg,
      borderRadius: theme.radius,
      textAlign: 'center',
    }}>
      <div style={{ fontSize: '18px', fontWeight: 600, color: color || theme.textBright }}>{value}</div>
      <div style={{ fontSize: '10px', color: theme.textDim }}>{label}</div>
    </div>
  )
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

const confirmBtnStyle: React.CSSProperties = {
  padding: '6px 14px',
  borderRadius: '4px',
  fontSize: '12px',
  background: theme.accent,
  border: 'none',
  color: 'white',
  cursor: 'pointer',
  fontWeight: 500,
}
