import type { CSSProperties } from 'react'
import { theme } from '../../styles/theme'

/** Shared by the forms of all actions */

export const labelStyle: CSSProperties = { fontSize: 'var(--text-xs)', fontWeight: 'var(--fw-medium)', color: theme.textDim }
export const requiredLabelStyle: CSSProperties = { ...labelStyle, color: theme.text, fontWeight: 'var(--fw-semibold)' }

export const inputStyle: CSSProperties = {
  height: '28px',
  minWidth: 0,
  padding: '0 var(--sp-2)',
  fontSize: 'var(--text-sm)',
  color: theme.text,
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: 'var(--r-md)',
}
export const textInputStyle = inputStyle
export const numInputStyle: CSSProperties = { ...inputStyle, width: '80px', fontVariantNumeric: 'tabular-nums' }
export const selectStyle: CSSProperties = { ...inputStyle, cursor: 'pointer' }

export const textareaStyle: CSSProperties = {
  ...inputStyle,
  width: '100%',
  height: 'auto',
  minHeight: '56px',
  padding: '5px var(--sp-2)',
  lineHeight: '18px',
  resize: 'vertical',
}
export const codeStyle: CSSProperties = { ...textareaStyle, minHeight: '100px', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' }

export const infoStyle: CSSProperties = {
  padding: 'var(--sp-2) var(--sp-2_5)',
  fontSize: 'var(--text-xs)',
  color: 'var(--info-text)',
  background: 'var(--info-bg)',
  borderRadius: 'var(--r-md)',
}
