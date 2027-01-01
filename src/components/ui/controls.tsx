import {
  Children, forwardRef, useId, useLayoutEffect, useRef, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode,
} from 'react'
import { categoryIcon, CATEGORY_LABELS } from '../../models/actionInfo'
import type { ActionCategory } from '../../models/action'
import { Icon, type IconName } from './Icon'
import { lastInput } from './input'
import { openMenu } from './overlays'

const join = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ')

interface Tip {
  /** Tooltip, and the name of buttons without text */
  tip?: string
  tipKeys?: string
  tipSide?: 'top' | 'bottom' | 'left' | 'right'
}

const tipProps = ({ tip, tipKeys, tipSide }: Tip) => ({
  'data-tip': tip, 'data-tip-kbd': tipKeys, 'data-tip-side': tipSide,
})

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, Tip {
  variant?: 'primary' | 'accent' | 'ghost' | 'danger' | 'danger-solid'
  size?: 'sm' | 'lg'
  icon?: IconName
  iconRight?: IconName
  pressed?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, icon, iconRight, pressed, tip, tipKeys, tipSide, className, children, ...rest }, ref,
) {
  const iconOnly = Children.count(children) === 0
  return (
    <button
      ref={ref}
      type="button"
      aria-label={iconOnly ? tip : undefined}
      aria-pressed={pressed}
      className={join('btn', variant && `btn-${variant}`, size && `btn-${size}`, iconOnly && 'btn-icon', className)}
      {...tipProps({ tip, tipKeys, tipSide })}
      {...rest}
    >
      <span className="btn-label">
        {icon && <Icon name={icon} />}
        {children}
        {iconRight && <Icon name={iconRight} />}
      </span>
    </button>
  )
})

interface TactileProps extends ButtonHTMLAttributes<HTMLButtonElement>, Tip {
  variant?: 'accent' | 'danger' | 'light'
  size?: 'sm' | 'lg'
  icon?: IconName
}

/** The physical button, one per view for its main action */
export function Tactile({ variant, size, icon, tip, tipKeys, tipSide, className, children, ...rest }: TactileProps) {
  return (
    <button
      type="button"
      className={join('tactile', variant && `tactile-${variant}`, size && `tactile-${size}`, className)}
      {...tipProps({ tip, tipKeys, tipSide })}
      {...rest}
    >
      <span className="tactile-face">
        {icon && <Icon name={icon} />}
        <span>{children}</span>
      </span>
    </button>
  )
}

interface SwitchProps extends Tip {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  /** Show the label next to the switch, otherwise it is only read aloud */
  showLabel?: boolean
  size?: 'sm'
  disabled?: boolean
  tabIndex?: number
  className?: string
}

export function Switch({ checked, onChange, label, showLabel, size, disabled, tabIndex, className, ...tip }: SwitchProps) {
  const button = (
    <button
      type="button"
      role="switch"
      className={join('switch', size === 'sm' && 'switch-sm')}
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      tabIndex={tabIndex}
      onClick={(e) => { e.stopPropagation(); onChange(!checked) }}
      {...tipProps(tip)}
    />
  )
  return showLabel ? <label className={join('switch-label', className)}>{button}<span>{label}</span></label> : button
}

interface Choice<T extends string> {
  value: T
  label: string
  icon?: IconName
  tip?: string
  disabled?: boolean
}

/** Moves the thumb below the chosen item, whatever its width is. */
function useThumb(value: string, labels: string) {
  const box = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  const first = useRef(true)
  useLayoutEffect(() => {
    const place = (instant: boolean) => {
      const item = box.current?.querySelector<HTMLElement>(`[data-value="${value}"]`)
      if (!item?.offsetWidth || !thumb.current) return
      thumb.current.toggleAttribute('data-instant', instant)
      thumb.current.style.width = `${item.offsetWidth}px`
      thumb.current.style.transform = `translateX(${item.offsetLeft}px)`
    }
    place(first.current || lastInput() === 'keyboard')
    first.current = false
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => place(true))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [value, labels])
  return { box, thumb }
}

function moveChoice<T extends string>(e: KeyboardEvent, choices: Choice<T>[], value: T, onChange: (value: T) => void) {
  const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
  if (!step) return
  e.preventDefault()
  const enabled = choices.filter((c) => !c.disabled)
  const next = enabled[(enabled.findIndex((c) => c.value === value) + step + enabled.length) % enabled.length]
  onChange(next.value)
  e.currentTarget.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus()
}

interface SegmentedProps<T extends string> {
  label: string
  options: Choice<T>[]
  value: T
  onChange: (value: T) => void
  size?: 'sm'
  block?: boolean
  disabled?: boolean
}

export function Segmented<T extends string>({ label, options, value, onChange, size, block, disabled }: SegmentedProps<T>) {
  const { box, thumb } = useThumb(value, options.map((o) => o.label).join())
  return (
    <div
      ref={box}
      className={join('seg', size === 'sm' && 'seg-sm', block && 'seg-block')}
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => moveChoice(e, options, value, onChange)}
    >
      <span ref={thumb} className="seg-thumb" aria-hidden="true" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          className="seg-item"
          data-value={o.value}
          aria-checked={o.value === value}
          aria-label={o.label || o.tip}
          tabIndex={o.value === value ? 0 : -1}
          data-tip={o.tip}
          disabled={disabled || o.disabled}
          onClick={() => o.value !== value && onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

interface TabsProps<T extends string> {
  label: string
  tabs: (Choice<T> & { count?: number })[]
  value: T
  onChange: (value: T) => void
}

export function Tabs<T extends string>({ label, tabs, value, onChange }: TabsProps<T>) {
  const { box, thumb } = useThumb(value, tabs.map((t) => `${t.label}${t.count}`).join())
  return (
    <div ref={box} className="tabs" role="tablist" aria-label={label} onKeyDown={(e) => moveChoice(e, tabs, value, onChange)}>
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          className="tab"
          data-value={t.value}
          aria-selected={t.value === value}
          tabIndex={t.value === value ? 0 : -1}
          onClick={() => onChange(t.value)}
        >
          {t.icon && <Icon name={t.icon} size={14} />}
          {t.label}
          {t.count !== undefined && <span className="count">{t.count}</span>}
        </button>
      ))}
      <span ref={thumb} className="tabs-indicator" aria-hidden="true" />
    </div>
  )
}

interface SelectProps<T extends string> {
  label: string
  options: Choice<T>[]
  value: T | null
  onChange: (value: T) => void
  placeholder?: string
  size?: 'sm'
  width?: number | string
  disabled?: boolean
}

/** A button that opens the options as a menu */
export function Select<T extends string>({ label, options, value, onChange, placeholder, size, width, disabled }: SelectProps<T>) {
  const current = options.find((o) => o.value === value)
  return (
    <button
      type="button"
      className={join('btn select-trigger', size === 'sm' && 'btn-sm')}
      aria-haspopup="menu"
      aria-label={label}
      style={{ width }}
      disabled={disabled}
      onClick={(e) => openMenu(e.currentTarget, options.map((o) => ({
        label: o.label, icon: o.icon, checked: o.value === value, onSelect: () => onChange(o.value),
      })), { width: Math.max(e.currentTarget.offsetWidth, 160) })}
    >
      <span className={join('select-value', !current && 'is-placeholder')}>{current?.label ?? placeholder ?? 'Select…'}</span>
      <Icon name="chevrons-up-down" />
    </button>
  )
}

const KEY_NAMES: Record<string, string> = {
  ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', win: 'Win', enter: '↵', return: '↵', esc: 'Esc', escape: 'Esc',
  up: '↑', down: '↓', left: '←', right: '→', space: 'Space', ' ': 'Space', tab: 'Tab', backspace: '⌫',
}

/** A key combination, written "Ctrl+Shift+U" */
export function Keys({ keys }: { keys: string }) {
  // The plus key itself ends with two plus signs
  const parts = keys.endsWith('++') ? [...keys.slice(0, -2).split('+'), '+'] : keys.split('+')
  return (
    <span className="kbd-group">
      {parts.map((part, i) => <kbd key={i} className="kbd">{KEY_NAMES[part.toLowerCase()] ?? (part.length === 1 ? part.toUpperCase() : part)}</kbd>)}
    </span>
  )
}

export function CategoryIcon({ category, size }: { category: ActionCategory; size?: 'sm' | 'lg' }) {
  return (
    <span className={join('cat-icon', size && `cat-icon-${size}`)} data-cat={category} title={CATEGORY_LABELS[category]}>
      <Icon name={categoryIcon(category)} />
    </span>
  )
}

export function Empty({ icon, title, children, actions }: { icon: IconName; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-art"><Icon name={icon} /></div>
      <div className="empty-title">{title}</div>
      {children && <p className="empty-desc">{children}</p>}
      {actions && <div className="empty-actions">{actions}</div>}
    </div>
  )
}

export function PageHead({ icon, title, sub, children }: { icon?: IconName; title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      {icon && <span className="cat-icon"><Icon name={icon} /></span>}
      <div>
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  )
}

export function SearchField({ value, onChange, placeholder, size, className, inputRef, trail }: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  size?: 'sm'
  className?: string
  inputRef?: React.Ref<HTMLInputElement>
  trail?: ReactNode
}) {
  return (
    <div className={join('input-wrap', className)}>
      <Icon name="search" />
      <input
        ref={inputRef}
        type="search"
        className={join('input', size === 'sm' && 'input-sm')}
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && value) { e.stopPropagation(); onChange('') } }}
      />
      {!value && trail && <span className="input-trail">{trail}</span>}
    </div>
  )
}

/** A label above a control */
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}
