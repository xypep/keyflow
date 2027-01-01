import { useId } from 'react'
import { useResolvedTheme } from '../../store/uiStore'

const COLORS = {
  light: { edge: '#cecece', rim: '#bbbbbb', face: '#ffffff', stroke: '#e0e0e0', shine: '#ffffff', f1: '#e8b088', f2: '#c27a50', f3: '#9a5a3c', c1: '#fbe3c8', c2: '#eebd92' },
  dark: { edge: '#0b0b0b', rim: '#000000', face: '#2a2a2a', stroke: '#3a3a3a', shine: '#484848', f1: '#efbb93', f2: '#cd875c', f3: '#a5633f', c1: '#fde8d0', c2: '#f1c49b' },
}
const FLAME = 'M32 14.5C33.2 19.8 37.6 22.6 40.4 26.6 42.4 29.4 43.5 32.3 43.5 35.2 43.5 41.6 38.4 46.5 32 46.5 25.6 46.5 20.5 41.6 20.5 35.2 20.5 31.2 22.4 27.9 25.2 25.4 25.3 28.3 26.6 30.4 28.6 31.3 27.5 25.3 28.9 19.2 32 14.5Z'
const CORE = 'M32.6 30C34.4 32.4 37 34.4 37 37.6 37 40.5 34.8 42.6 32 42.6 29.2 42.6 27 40.5 27 37.8 27 35.6 28.3 34.2 29.6 33 29.9 34.4 30.7 35.2 31.6 35.5 31.2 33.6 31.6 31.6 32.6 30Z'

/** A key cap with a flame. The parts carry classes for the start animation. */
export function Logo({ size = 24 }: { size?: number }) {
  const c = COLORS[useResolvedTheme()]
  const id = useId()
  return (
    <svg className="kf-logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.f1} /><stop offset=".55" stopColor={c.f2} /><stop offset="1" stopColor={c.f3} />
        </linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.c1} /><stop offset="1" stopColor={c.c2} />
        </linearGradient>
        <linearGradient id={`${id}h`} gradientUnits="userSpaceOnUse" x1="0" y1="7" x2="0" y2="17">
          <stop offset="0" stopColor={c.shine} stopOpacity=".9" /><stop offset="1" stopColor={c.shine} stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="ld-edge">
        <rect x="7" y="10" width="50" height="47" rx="14" fill={c.edge} />
        <rect x="7" y="10" width="50" height="47" rx="14" fill="none" stroke={c.rim} strokeWidth="1" opacity=".6" />
      </g>
      <g className="ld-face">
        <rect x="7.5" y="6.5" width="49" height="45" rx="13.5" fill={c.face} stroke={c.stroke} strokeWidth="1" />
        <path d="M8.5 20A12.5 12.5 0 0 1 21 7.5H43A12.5 12.5 0 0 1 55.5 20" fill="none" stroke={`url(#${id}h)`} strokeWidth="1" />
      </g>
      <g transform="translate(0 -1.5)">
        <path className="logo-flame" d={FLAME} fill={`url(#${id}f)`} />
        <path className="logo-core" d={CORE} fill={`url(#${id}c)`} />
      </g>
    </svg>
  )
}
