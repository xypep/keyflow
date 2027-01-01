/** Whether the last input came from the keyboard: overlays open without animation then. */
let last: 'keyboard' | 'pointer' = 'pointer'

window.addEventListener('keydown', () => { last = 'keyboard' }, true)
window.addEventListener('pointerdown', () => { last = 'pointer' }, true)

export function lastInput(): 'keyboard' | 'pointer' {
  return last
}

export function reducedMotion(): boolean {
  return document.documentElement.classList.contains('reduce-motion')
    || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/** The user writes, so single keys are no shortcuts. */
export function isTyping(): boolean {
  const el = document.activeElement as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}
