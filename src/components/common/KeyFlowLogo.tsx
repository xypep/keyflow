interface KeyFlowLogoProps {
  size?: number
  style?: React.CSSProperties
  className?: string
  animated?: boolean
}

export function KeyFlowLogo({ size = 128, style, className, animated = false }: KeyFlowLogoProps) {
  const id = `kf-${Math.random().toString(36).slice(2, 8)}`

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={style}
      className={className}
    >
      <defs>
        <linearGradient id={`${id}-fo`} x1="0.5" y1="1" x2="0.5" y2="0">
          <stop offset="0%" stopColor="#ff4500" />
          <stop offset="30%" stopColor="#ff6b00" />
          <stop offset="60%" stopColor="#ffa500" />
          <stop offset="100%" stopColor="#ffcc00" stopOpacity="0.3" />
        </linearGradient>
        <linearGradient id={`${id}-fm`} x1="0.5" y1="1" x2="0.5" y2="0">
          <stop offset="0%" stopColor="#ff6b00" />
          <stop offset="45%" stopColor="#ffaa00" />
          <stop offset="100%" stopColor="#ffdd44" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id={`${id}-fc`} x1="0.5" y1="1" x2="0.5" y2="0">
          <stop offset="0%" stopColor="#ffcc00" />
          <stop offset="50%" stopColor="#ffee88" />
          <stop offset="100%" stopColor="#fffbe6" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id={`${id}-ct`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4a4a4a" />
          <stop offset="15%" stopColor="#404040" />
          <stop offset="85%" stopColor="#333333" />
          <stop offset="100%" stopColor="#2d2d2d" />
        </linearGradient>
        <linearGradient id={`${id}-cf`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2a2a2a" />
          <stop offset="100%" stopColor="#1e1e1e" />
        </linearGradient>
        <linearGradient id={`${id}-cr`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#2e2e2e" />
          <stop offset="100%" stopColor="#222222" />
        </linearGradient>
        <radialGradient id={`${id}-fg`} cx="0.5" cy="0.7" r="0.5">
          <stop offset="0%" stopColor="#ff6b00" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ff6b00" stopOpacity="0" />
        </radialGradient>
        <filter id={`${id}-glow`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="8" result="b" />
          <feComposite in="SourceGraphic" in2="b" operator="over" />
        </filter>
        <filter id={`${id}-ember`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="2" />
        </filter>
        <filter id={`${id}-shadow`} x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#000" floodOpacity="0.5" />
        </filter>
      </defs>

      {/* Switch plate base */}
      <rect x="155" y="400" width="202" height="28" rx="6" fill="#151515" stroke="#2a2a2a" strokeWidth="1" />
      <rect x="157" y="400" width="198" height="2" rx="1" fill="#333" opacity="0.5" />

      {/* Key shadow */}
      <rect x="165" y="248" width="192" height="168" rx="14" fill="#000" opacity="0.4" />

      {/* Key right side */}
      <path d="M352 254 L362 264 L362 418 L352 408 Z" fill={`url(#${id}-cr)`} stroke="#1a1a1a" strokeWidth="0.5" />

      {/* Key front face */}
      <path d="M160 408 L170 418 L362 418 L352 408 Z" fill={`url(#${id}-cf)`} stroke="#1a1a1a" strokeWidth="0.5" />

      {/* Key top surface */}
      <rect x="160" y="240" width="192" height="168" rx="14"
        fill={`url(#${id}-ct)`} stroke="#555" strokeWidth="1" filter={`url(#${id}-shadow)`} />

      {/* Top edge highlight */}
      <rect x="162" y="242" width="188" height="3" rx="1.5" fill="#666" opacity="0.7" />
      {/* Left edge highlight */}
      <rect x="161" y="244" width="2.5" height="160" rx="1" fill="#555" opacity="0.4" />

      {/* Keycap dish */}
      <rect x="175" y="256" width="162" height="138" rx="10" fill="none" stroke="#3a3a3a" strokeWidth="1.5" />
      <rect x="176" y="257" width="160" height="136" rx="9" fill="#2f2f2f" opacity="0.4" />

      {/* Bottom edge shadow */}
      <rect x="164" y="403" width="184" height="3" rx="1.5" fill="#1a1a1a" opacity="0.6" />

      {/* Fire glow on keycap */}
      <ellipse cx="256" cy="310" rx="70" ry="50" fill={`url(#${id}-fg)`} />

      {/* Outer flame */}
      <path
        d="M256 100 C230 145, 185 190, 182 235 C180 265, 190 295, 200 320 C215 340, 240 345, 256 345 C272 345, 297 340, 312 320 C322 295, 332 265, 330 235 C327 190, 282 145, 256 100 Z"
        fill={`url(#${id}-fo)`} opacity="0.9" filter={`url(#${id}-glow)`}
      >
        {animated && (
          <animateTransform attributeName="transform" type="translate"
            values="0,0; -3,-5; 2,-3; 0,0" dur="0.7s" repeatCount="indefinite" />
        )}
      </path>

      {/* Mid flame */}
      <path
        d="M256 145 C240 175, 205 210, 203 245 C201 270, 210 300, 218 318 C230 332, 245 338, 256 338 C267 338, 282 332, 294 318 C302 300, 311 270, 309 245 C307 210, 272 175, 256 145 Z"
        fill={`url(#${id}-fm)`} opacity="0.85"
      >
        {animated && (
          <animateTransform attributeName="transform" type="translate"
            values="0,0; 2,-4; -1,-2; 0,0" dur="0.55s" repeatCount="indefinite" />
        )}
      </path>

      {/* Core flame */}
      <path
        d="M256 190 C249 210, 228 235, 226 260 C224 280, 232 305, 238 318 C244 328, 250 332, 256 332 C262 332, 268 328, 274 318 C280 305, 288 280, 286 260 C284 235, 263 210, 256 190 Z"
        fill={`url(#${id}-fc)`} opacity="0.7"
      >
        {animated && (
          <animateTransform attributeName="transform" type="translate"
            values="0,0; -1,-3; 1,-2; 0,0" dur="0.45s" repeatCount="indefinite" />
        )}
      </path>

      {/* Embers */}
      {animated && [
        { cx: 230, cy: 155, r: 2.5, dur: '1.3s', delay: '0s', dx: -7 },
        { cx: 280, cy: 145, r: 2, dur: '1.5s', delay: '0.4s', dx: 7 },
        { cx: 256, cy: 130, r: 2, dur: '1.1s', delay: '0.7s', dx: 0 },
      ].map((e, i) => (
        <circle key={i} cx={e.cx} cy={e.cy} r={e.r} fill="#ffaa00" opacity="0.7" filter={`url(#${id}-ember)`}>
          <animate attributeName="cy" values={`${e.cy};${e.cy - 45}`} dur={e.dur} begin={e.delay} repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.8;0" dur={e.dur} begin={e.delay} repeatCount="indefinite" />
          <animate attributeName="cx" values={`${e.cx};${e.cx + e.dx}`} dur={e.dur} begin={e.delay} repeatCount="indefinite" />
        </circle>
      ))}

      {/* K shadow (3D depth) */}
      <path d="M228 280 L228 385 M228 332 L278 280 M246 348 L283 385"
        stroke="#111" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.5" />

      {/* K main */}
      <path d="M226 278 L226 383 M226 330 L276 278 M244 346 L281 383"
        stroke="#c8c8c8" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" fill="none" />

      {/* K shine */}
      <path d="M226 278 L226 383 M226 330 L276 278 M244 346 L281 383"
        stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.3" />

      {/* Fire glow on K */}
      <path d="M226 278 L226 310 M226 330 L276 278"
        stroke="#ff8800" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.1" />
    </svg>
  )
}
