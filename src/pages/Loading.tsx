import { useEffect, useRef, useState } from 'react'
import { Logo, reducedMotion } from '../components/ui'
import { activeTriggers } from '../services/triggerSync'
import { useMacroStore } from '../store/macroStore'
import { useUiStore } from '../store/uiStore'
import { plural } from '../utils/format'

interface Step {
  label: string
  /** Shortest time on screen, so that each step can be read */
  work: number
  /** What was found, once it is done */
  detail: () => string
  ready?: () => boolean
}

const STEPS: Step[] = [
  {
    label: 'Automation engine', work: 190, ready: () => useUiStore.getState().engine !== 'starting',
    detail: () => (useUiStore.getState().engine === 'connected' ? 'connected' : 'not available'),
  },
  { label: 'Emergency stop', work: 130, detail: () => useUiStore.getState().emergencyKey || 'not available' },
  { label: 'Macros', work: 170, detail: () => plural(useMacroStore.getState().macros.length, 'macro') },
  {
    label: 'Triggers', work: 150,
    detail: () => { const { macros, groups } = useMacroStore.getState(); return `${activeTriggers(macros, groups).size} active` },
  },
]
const GAP = 56
const LIST_AT = 720
const HOLD = 260
const ROW_HEIGHT = 30
const ROW_OPACITY = [1, 0.5, 0.2]
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)'

interface Row { label: string; detail: string; done: boolean }

/** The start animation. It shows what really is started, and can be skipped. */
export function Loading() {
  const root = useRef<HTMLDivElement>(null)
  const logo = useRef<HTMLDivElement>(null)
  const [reduced] = useState(reducedMotion)
  const [rows, setRows] = useState<Row[]>([])
  const [phase, setPhase] = useState(reduced ? 'is-word is-list is-hint' : '')
  const ready = rows.length > STEPS.length

  useEffect(() => {
    const el = root.current!
    const brand = document.getElementById('brand-logo')
    // The logo in the title bar is where this one lands
    if (brand) brand.style.opacity = '0'
    const restoreBrand = () => { if (brand) brand.style.opacity = '' }
    const part = (selector: string) => el.querySelector<HTMLElement>(selector)!
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const wait = (ms: number) => new Promise<void>((resolve) => {
      const timer = setTimeout(() => { timers.delete(timer); resolve() }, ms)
      timers.add(timer)
    })
    const animations: Animation[] = []
    const animate = (selector: string, frames: Keyframe[], options: KeyframeAnimationOptions) =>
      animations.push(part(selector).animate(frames, { fill: 'both', easing: EASE_OUT, ...options }))
    let leaving = false

    if (!reduced) {
      animate('.ld-glow', [{ opacity: 0, transform: 'scale(0.85)' }, { opacity: 1, transform: 'none' }], { duration: 900 })
      animate('.ld-grid', [{ opacity: 0 }, { opacity: 1 }], { duration: 700 })
      animate('.ld-edge', [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 60 })
      animate('.ld-face', [
        { opacity: 0, transform: 'translateY(-11px)', easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
        { opacity: 1, transform: 'translateY(1.6px)', offset: 0.55, easing: EASE_OUT },
        { opacity: 1, transform: 'none' },
      ], { duration: 380, delay: 150 })
      animate('.ld-shadow', [{ opacity: 0, transform: 'scaleX(0.55)' }, { opacity: 0.55, transform: 'scaleX(0.8)', offset: 0.55 }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 150 })
      animate('.logo-flame', [{ opacity: 0, transform: 'scale(0.7, 0.25)' }, { opacity: 1, transform: 'scale(1.02, 1.06)', offset: 0.62 }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 460 })
      animate('.logo-core', [{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 640 })
      void wait(600).then(() => setPhase('is-word'))
      void wait(LIST_AT).then(() => setPhase('is-word is-list'))
      void wait(1000).then(() => setPhase('is-word is-list is-hint'))
    }

    const finish = () => { const { go, openedFile } = useUiStore.getState(); go(openedFile ? 'import' : 'dashboard') }

    const leave = (how: 'auto' | 'pointer' | 'key') => {
      if (leaving) return
      leaving = true
      timers.forEach(clearTimeout)
      if (how === 'key') {
        restoreBrand()
        return finish()
      }
      if (reduced) {
        el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease', fill: 'forwards' }).onfinish = () => { restoreBrand(); finish() }
        return
      }
      const quick = how === 'pointer'
      for (const selector of ['.ld-word', '.ld-ver', '.ld-list', '.ld-progress', '.ld-hint', '.ld-grid', '.ld-glow', '.ld-shadow']) {
        const item = part(selector)
        item.animate([{ opacity: getComputedStyle(item).opacity }, { opacity: 0 }], { duration: quick ? 140 : 180, easing: EASE_OUT, fill: 'forwards' })
      }
      const svg = logo.current!.querySelector('svg')!
      const target = brand?.querySelector('svg')?.getBoundingClientRect()
      const from = svg.getBoundingClientRect()
      if (!target?.width || !from.width) {
        restoreBrand()
        return finish()
      }
      animations.forEach((a) => a.finish())
      // A copy flies, the page below it is already replaced
      const ghost = svg.cloneNode(true) as SVGElement
      Object.assign(ghost.style, {
        position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, zIndex: '60', pointerEvents: 'none',
      })
      document.body.append(ghost)
      svg.style.visibility = 'hidden'
      const dx = target.left + target.width / 2 - (from.left + from.width / 2)
      const dy = target.top + target.height / 2 - (from.top + from.height / 2)
      const duration = quick ? 360 : 480
      setTimeout(finish, Math.round(duration * 0.38))
      ghost.animate(
        [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${target.width / from.width})` }],
        { duration, easing: EASE_IN_OUT, fill: 'forwards' },
      ).onfinish = () => { restoreBrand(); ghost.remove() }
    }

    const run = async () => {
      await wait(LIST_AT)
      for (const step of STEPS) {
        setRows((all) => [...all, { label: step.label, detail: '', done: false }])
        await wait(step.work)
        while (step.ready && !step.ready()) await wait(50)
        const detail = step.detail()
        setRows((all) => [...all.slice(0, -1), { label: step.label, detail, done: true }])
        await wait(GAP)
      }
      setRows((all) => [...all, { label: 'Ready', detail: '', done: true }])
      await wait(HOLD)
      leave('auto')
    }
    void run()

    const started = performance.now()
    const onKey = (e: KeyboardEvent) => {
      // No shortcut may act behind the animation
      e.stopPropagation()
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) || performance.now() - started < 200) return
      e.preventDefault()
      leave('key')
    }
    const onPointer = (e: PointerEvent) => { if (e.button === 0 && performance.now() - started > 200) leave('pointer') }
    document.addEventListener('keydown', onKey, true)
    el.addEventListener('pointerdown', onPointer)
    return () => {
      timers.forEach(clearTimeout)
      animations.forEach((a) => a.cancel())
      document.removeEventListener('keydown', onKey, true)
      el.removeEventListener('pointerdown', onPointer)
      if (!leaving) restoreBrand()
    }
  }, [reduced])

  const first = Math.max(0, rows.length - ROW_OPACITY.length - 1)
  return (
    <div ref={root} className={`scr-loading ${reduced ? 'is-reduced' : 'is-motion'} ${phase} ${ready ? 'is-ready' : ''}`}>
      <div className="ld-grid" aria-hidden="true" />
      <div className="ld-glow" aria-hidden="true" />
      <div className="ld-center">
        <div className="ld-mark"><div className="ld-shadow" aria-hidden="true" /><div className="ld-logo" ref={logo}><Logo size={88} /></div></div>
        <h1 className="ld-word" aria-label="KeyFlow">{[...'KeyFlow'].map((c, i) => <span key={i} aria-hidden="true" style={{ '--i': i } as React.CSSProperties}>{c}</span>)}</h1>
        <p className="ld-ver">Version {__APP_VERSION__}</p>
        <div className="ld-list" aria-hidden="true">
          {rows.slice(first).map((row, i) => {
            const age = rows.length - 1 - (first + i)
            const y = reduced ? 0 : Math.max(-1, ROW_OPACITY.length - 1 - age) * ROW_HEIGHT
            const opacity = reduced ? Number(age === 0) : ROW_OPACITY[age] ?? 0
            return (
              <div key={row.label} className="ld-row" data-state={row.done ? 'done' : 'running'} data-step={row.label === 'Ready' ? 'ready' : undefined} style={{ '--y': `${y}px`, '--o': opacity } as React.CSSProperties}>
                <span className="ld-check">
                  <svg viewBox="0 0 16 16"><circle className="ld-ring" cx="8" cy="8" r="6.75" /><circle className="ld-arc" cx="8" cy="8" r="6.75" pathLength={100} /><circle className="ld-fill" cx="8" cy="8" r="7.5" /><path className="ld-tick" d="M5 8.2l2.1 2.1L11 6.2" /></svg>
                </span>
                <span className="ld-label">{row.label}</span>
                <span className="ld-detail">{row.detail}</span>
              </div>
            )
          })}
        </div>
        <div className="ld-progress" aria-hidden="true"><span style={{ transform: `scaleX(${rows.filter((r) => r.done).length / (STEPS.length + 1)})` }} /></div>
      </div>
      <p className="ld-hint">Click or press any key to skip</p>
      <p className="sr-only" role="status">{ready ? 'KeyFlow is ready' : 'Starting KeyFlow'}</p>
    </div>
  )
}
