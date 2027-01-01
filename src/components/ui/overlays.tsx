import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { Icon, type IconName } from './Icon'
import { Button, Keys } from './controls'
import { lastInput } from './input'

/**
 * Everything that lies above the page. Menus, questions and messages are opened
 * with a function call from anywhere, `<Overlays />` draws them.
 */

export type MenuItem =
  | { label: string; onSelect: () => void; icon?: IconName; keys?: string; danger?: boolean; disabled?: boolean; checked?: boolean }
  | { separator: true }
  | { heading: string }

type Anchor = Element | { x: number; y: number }
type Placement = 'bottom-start' | 'bottom-end' | 'right-start' | 'left-start'

interface OpenMenu { id: number; anchor: Anchor; items: MenuItem[]; width?: number; placement: Placement }

interface Question {
  id: number
  title: string
  description?: string
  confirmLabel: string
  danger?: boolean
  /** Asks for a text if set */
  text?: { label: string; value: string }
  answer: (value: string | null) => void
}

interface Toast {
  id: number
  title: string
  description?: string
  type: 'success' | 'error' | 'warning' | 'info'
  action?: { label: string; onClick: () => void }
  duration: number
}

interface OverlayStore { menu: OpenMenu | null; questions: Question[]; toasts: Toast[] }

const useOverlays = create<OverlayStore>(() => ({ menu: null, questions: [], toasts: [] }))

let nextId = 1

export function openMenu(anchor: Anchor, items: MenuItem[], options: { width?: number; placement?: Placement } = {}) {
  useOverlays.setState({ menu: { id: nextId++, anchor, items, width: options.width, placement: options.placement ?? 'bottom-start' } })
}

const closeMenu = () => useOverlays.setState({ menu: null })

function ask(question: Omit<Question, 'id' | 'answer'>): Promise<string | null> {
  return new Promise((resolve) => {
    const id = nextId++
    const answer = (value: string | null) => {
      useOverlays.setState((s) => ({ questions: s.questions.filter((q) => q.id !== id) }))
      resolve(value)
    }
    useOverlays.setState((s) => ({ questions: [...s.questions, { ...question, id, answer }] }))
  })
}

export async function confirmDialog(options: { title: string; description?: string; confirmLabel: string; danger?: boolean }): Promise<boolean> {
  return await ask(options) !== null
}

/** Resolves to null when cancelled or left empty. */
export async function textDialog(options: { title: string; label: string; value?: string; confirmLabel: string }): Promise<string | null> {
  const { label, value = '', ...rest } = options
  return (await ask({ ...rest, text: { label, value } }))?.trim() || null
}

export function toast(title: string, options: Partial<Omit<Toast, 'id' | 'title'>> = {}) {
  const entry: Toast = { type: 'info', duration: options.type === 'error' ? 8000 : 4000, ...options, id: nextId++, title }
  useOverlays.setState((s) => ({ toasts: [...s.toasts, entry].slice(-3) }))
}

export function Overlays() {
  const { menu, questions, toasts } = useOverlays()
  return (
    <>
      {questions.map((q) => <QuestionDialog key={q.id} question={q} />)}
      {menu && <Menu key={menu.id} menu={menu} />}
      {createPortal(
        <section className="toaster" aria-live="polite" aria-label="Notifications">
          {toasts.map((t) => <ToastCard key={t.id} toast={t} />)}
        </section>, document.body)}
      <Tooltips />
    </>
  )
}

// ── Position ──

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function position(el: HTMLElement, anchor: Anchor, placement: Placement, offset = 6) {
  const r = anchor instanceof Element
    ? anchor.getBoundingClientRect()
    : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y }
  const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight
  let x: number, y: number, origin: string
  if (placement.startsWith('bottom')) {
    const above = r.bottom + offset + h > vh - 8 && r.top - offset - h > 8
    y = above ? r.top - offset - h : r.bottom + offset
    x = placement === 'bottom-end' ? r.right - w : r.left
    origin = `${above ? 'bottom' : 'top'} ${placement === 'bottom-end' ? 'right' : 'left'}`
  } else {
    const left = placement === 'left-start' || r.right + offset + w > vw - 8
    x = left ? r.left - offset - w : r.right + offset
    y = r.top
    origin = `top ${left ? 'right' : 'left'}`
  }
  el.style.left = `${Math.round(clamp(x, 8, vw - w - 8))}px`
  el.style.top = `${Math.round(clamp(y, 8, vh - h - 8))}px`
  el.style.setProperty('--origin', origin)
}

interface PopoverProps {
  anchor: Anchor
  placement?: Placement
  width?: number
  className?: string
  role?: string
  label?: string
  onClose: () => void
  children: ReactNode
}

/** A box next to its anchor. Ends with a click outside or Esc. */
export function Popover({ anchor, placement = 'bottom-start', width, className = '', role = 'dialog', label, onClose, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [instant] = useState(() => lastInput() === 'keyboard')
  const close = useRef(onClose)
  close.current = onClose

  useLayoutEffect(() => {
    const el = ref.current!
    const place = () => position(el, anchor, placement)
    place()
    const frame = requestAnimationFrame(() => setOpen(true))
    const previous = document.activeElement as HTMLElement | null
    if (!el.contains(previous)) el.querySelector<HTMLElement>('input, textarea, [role=menu]')?.focus({ preventScroll: true })
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element
      // A menu opened from inside belongs to this box
      if (el.contains(target) || (anchor instanceof Element && anchor.contains(target)) || target.closest('.popover-menu')) return
      close.current()
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    observer?.observe(el)
    window.addEventListener('resize', place)
    document.addEventListener('pointerdown', onDown, true)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', place)
      document.removeEventListener('pointerdown', onDown, true)
      if (!document.activeElement || document.activeElement === document.body || el.contains(document.activeElement)) {
        previous?.focus?.({ preventScroll: true })
      }
    }
  }, [anchor, placement])

  return createPortal(
    <div
      ref={ref}
      className={`popover ${className}`}
      role={role}
      aria-label={label}
      tabIndex={-1}
      data-state={open ? 'open' : 'closed'}
      data-instant={instant ? '' : undefined}
      style={{ width }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
    >
      {children}
    </div>, document.body)
}

function Menu({ menu }: { menu: OpenMenu }) {
  const box = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(() => lastInput() === 'keyboard'
    ? menu.items.findIndex((i) => 'label' in i && !i.disabled) : -1)

  const onKeyDown = (e: KeyboardEvent) => {
    const enabled = menu.items.flatMap((item, i) => 'label' in item && !item.disabled ? [i] : [])
    const at = enabled.indexOf(active)
    const key = e.key.toLowerCase()
    let next: number | undefined
    if (e.key === 'ArrowDown') next = enabled[(at + 1) % enabled.length]
    else if (e.key === 'ArrowUp') next = enabled[(at <= 0 ? enabled.length : at) - 1]
    else if (e.key === 'Home') next = enabled[0]
    else if (e.key === 'End') next = enabled[enabled.length - 1]
    else if (e.key === 'Tab') { e.preventDefault(); return closeMenu() }
    else if (key.length === 1 && key !== ' ') {
      const starts = enabled.filter((i) => (menu.items[i] as { label: string }).label.toLowerCase().startsWith(key))
      next = starts.find((i) => i > active) ?? starts[0]
    }
    e.stopPropagation()
    if (next === undefined) {
      if (e.key === 'Escape') closeMenu()
      return
    }
    e.preventDefault()
    setActive(next)
  }

  useEffect(() => {
    if (active >= 0) box.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.focus()
  }, [active])

  return (
    <Popover anchor={menu.anchor} placement={menu.placement} width={menu.width} className="popover-menu" role="presentation" onClose={closeMenu}>
      <div ref={box} className="menu" role="menu" tabIndex={-1} onKeyDown={onKeyDown}>
        {menu.items.map((item, i) => 'separator' in item ? <div key={i} className="menu-sep" role="separator" />
          : 'heading' in item ? <div key={i} className="menu-label">{item.heading}</div>
          : (
            <button
              key={i}
              type="button"
              role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.checked}
              aria-disabled={item.disabled || undefined}
              data-index={i}
              data-highlighted={i === active ? '' : undefined}
              tabIndex={-1}
              className={item.danger ? 'menu-item is-danger' : 'menu-item'}
              onPointerMove={() => setActive(item.disabled ? -1 : i)}
              onClick={() => {
                if (item.disabled) return
                closeMenu()
                item.onSelect()
              }}
            >
              {item.icon && <Icon name={item.icon} />}
              <span className="grow t-trunc">{item.label}</span>
              {item.checked && <span className="menu-check"><Icon name="check" size={14} /></span>}
              {item.keys && <span className="menu-kbd"><Keys keys={item.keys} /></span>}
            </button>
          ))}
      </div>
    </Popover>
  )
}

// ── Dialogs ──

interface DialogProps {
  title: string
  description?: string
  size?: 'lg' | 'xl'
  className?: string
  /** What gets the focus, otherwise the first field or button */
  focus?: RefObject<HTMLElement | null>
  footer?: ReactNode
  onClose: () => void
  children?: ReactNode
}

export function Dialog({ title, description, size, className = '', focus, footer, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const id = useId()

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const frame = requestAnimationFrame(() => setOpen(true))
    const first = focus?.current
      ?? ref.current?.querySelector<HTMLElement>('.dialog-body input, .dialog-body textarea, .dialog-body button')
      ?? ref.current?.querySelector<HTMLElement>('.dialog-foot .btn:last-child')
    first?.focus()
    return () => {
      cancelAnimationFrame(frame)
      previous?.focus?.({ preventScroll: true })
    }
  }, [])

  const onKeyDown = (e: KeyboardEvent) => {
    // The page behind the dialog has shortcuts of its own
    e.stopPropagation()
    if (e.key === 'Escape') onClose()
    if (e.key !== 'Tab') return
    const all = [...ref.current!.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select, textarea, [href], [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent)
    const edge = e.shiftKey ? all[0] : all[all.length - 1]
    if (document.activeElement !== edge) return
    e.preventDefault()
    all[e.shiftKey ? all.length - 1 : 0]?.focus()
  }

  return createPortal(
    <div
      className="dialog-backdrop"
      data-state={open ? 'open' : 'closed'}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}
      onKeyDown={onKeyDown}
    >
      <div
        ref={ref}
        className={`dialog ${size ? `dialog-${size}` : ''} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}t`}
        aria-describedby={description ? `${id}d` : undefined}
      >
        <div className="dialog-card">
          <div className="dialog-head">
            <div className="grow">
              <h2 className="dialog-title" id={`${id}t`}>{title}</h2>
              {description && <p className="dialog-desc" id={`${id}d`}>{description}</p>}
            </div>
            <Button variant="ghost" size="sm" icon="x" aria-label="Close" onClick={onClose} />
          </div>
          {children && <div className="dialog-body scroll">{children}</div>}
        </div>
        {footer && <div className="dialog-foot">{footer}</div>}
      </div>
    </div>, document.body)
}

function QuestionDialog({ question }: { question: Question }) {
  const { title, description, confirmLabel, danger, text, answer } = question
  const [value, setValue] = useState(text?.value ?? '')
  const confirm = useRef<HTMLButtonElement>(null)
  const submit = () => answer(value)
  return (
    <Dialog
      title={title}
      description={description}
      onClose={() => answer(null)}
      focus={text ? undefined : confirm}
      footer={<>
        <Button onClick={() => answer(null)}>Cancel</Button>
        <Button ref={confirm} variant={danger ? 'danger-solid' : 'primary'} disabled={!!text && !value.trim()} onClick={submit}>{confirmLabel}</Button>
      </>}
    >
      {text && (
        <label className="field">
          <span className="field-label">{text.label}</span>
          <input
            className="input"
            value={value}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && value.trim()) submit() }}
          />
        </label>
      )}
    </Dialog>
  )
}

// ── Messages ──

const TOAST_ICONS = { success: 'check-circle', error: 'x-circle', warning: 'alert-triangle', info: 'info' } as const

function ToastCard({ toast: t }: { toast: Toast }) {
  const [state, setState] = useState<'entering' | 'open' | 'exiting'>('entering')
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setState((s) => (s === 'entering' ? 'open' : s)))
    return () => cancelAnimationFrame(frame)
  }, [])
  useEffect(() => {
    if (paused || state === 'exiting') return
    const timer = setTimeout(() => setState('exiting'), t.duration)
    return () => clearTimeout(timer)
  }, [paused, state === 'exiting', t.duration])
  useEffect(() => {
    if (state !== 'exiting') return
    const timer = setTimeout(() => useOverlays.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), 220)
    return () => clearTimeout(timer)
  }, [state, t.id])

  return (
    <div
      className={`toast toast-${t.type}`}
      role={t.type === 'error' ? 'alert' : 'status'}
      data-state={state}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
    >
      <span className="toast-icon"><Icon name={TOAST_ICONS[t.type]} /></span>
      <div className="toast-body">
        <div className="toast-title">{t.title}</div>
        {t.description && <div className="toast-desc">{t.description}</div>}
      </div>
      <div className="toast-actions">
        {t.action && <Button size="sm" onClick={() => { t.action!.onClick(); setState('exiting') }}>{t.action.label}</Button>}
        <Button size="sm" variant="ghost" icon="x" aria-label="Dismiss" onClick={() => setState('exiting')} />
      </div>
    </div>
  )
}

// ── Tooltips ──

/** One tooltip for everything with `data-tip`. The first one waits, its neighbours follow at once. */
function Tooltips() {
  const ref = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ target: Element; instant: boolean } | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let current: Element | null = null
    let warmUntil = 0
    const hide = () => {
      clearTimeout(timer)
      if (current) warmUntil = Date.now() + 400
      current = null
      setTip(null)
    }
    const show = (target: Element, instant: boolean) => {
      if (!target.isConnected) return
      if (target.getAttribute('data-tip-when') === 'collapsed' && document.documentElement.dataset.sidebar !== 'collapsed') return
      current = target
      setTip({ target, instant })
    }
    const onOver = (e: PointerEvent) => {
      const target = (e.target as Element).closest?.('[data-tip]')
      if (target === current && current) return
      hide()
      if (!target || e.pointerType === 'touch') return
      if (Date.now() < warmUntil) show(target, true)
      else timer = setTimeout(() => show(target, false), 450)
    }
    const onFocus = (e: FocusEvent) => {
      const target = (e.target as Element).closest?.('[data-tip]')
      if (target && lastInput() === 'keyboard') { hide(); show(target, true) }
    }
    const options = { capture: true }
    document.addEventListener('pointerover', onOver)
    document.addEventListener('focusin', onFocus)
    document.addEventListener('focusout', hide)
    document.addEventListener('pointerdown', hide, options)
    document.addEventListener('keydown', hide, options)
    document.addEventListener('scroll', hide, options)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerover', onOver)
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('focusout', hide)
      document.removeEventListener('pointerdown', hide, options)
      document.removeEventListener('keydown', hide, options)
      document.removeEventListener('scroll', hide, options)
    }
  }, [])

  useLayoutEffect(() => {
    const el = ref.current
    if (!tip || !el) return
    const r = tip.target.getBoundingClientRect()
    const w = el.offsetWidth, h = el.offsetHeight
    let side = tip.target.getAttribute('data-tip-side') ?? 'bottom'
    if (side === 'bottom' && r.bottom + 6 + h > window.innerHeight - 4) side = 'top'
    const x = side === 'right' ? r.right + 6 : side === 'left' ? r.left - 6 - w : r.left + r.width / 2 - w / 2
    const y = side === 'bottom' ? r.bottom + 6 : side === 'top' ? r.top - 6 - h : r.top + r.height / 2 - h / 2
    el.style.left = `${clamp(x, 4, window.innerWidth - w - 4)}px`
    el.style.top = `${clamp(y, 4, window.innerHeight - h - 4)}px`
    el.dataset.state = 'open'
  }, [tip])

  if (!tip) return null
  const keys = tip.target.getAttribute('data-tip-kbd')
  return createPortal(
    <div ref={ref} key={tip.target.getAttribute('data-tip')} className="tooltip" role="tooltip" data-state="closed" data-instant={tip.instant ? '' : undefined}>
      {tip.target.getAttribute('data-tip')}
      {keys && <Keys keys={keys} />}
    </div>, document.body)
}
