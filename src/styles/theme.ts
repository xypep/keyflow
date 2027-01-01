/**
 * The tokens of `base.css` for inline styles. They are CSS variables, so the
 * same style works in light and dark.
 */
export const theme = {
  bg: 'var(--bg-view)',
  bgPanel: 'var(--bg-card)',
  bgInput: 'var(--bg-input)',
  bgHover: 'var(--bg-hover)',
  bgActive: 'var(--bg-active)',

  border: 'var(--border)',
  borderLight: 'var(--border-input)',
  borderFocus: 'var(--focus)',

  text: 'var(--text-1)',
  textBright: 'var(--text-1)',
  textDim: 'var(--text-3)',
  textMuted: 'var(--text-4)',
  textAccent: 'var(--accent-text)',

  accent: 'var(--accent)',
  success: 'var(--success-text)',
  error: 'var(--danger-text)',
  warning: 'var(--warning-text)',

  radius: 'var(--r-sm)',
  radiusLg: 'var(--r-md)',
} as const
