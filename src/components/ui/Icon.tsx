import icons from './icons.json'

export type IconName = keyof typeof icons

const SHAPES: Record<string, string> = icons

interface IconProps {
  name: IconName
  size?: number
  className?: string
}

/** One icon of the design. The shapes are part of the app, never data from outside. */
export function Icon({ name, size = 16, className }: IconProps) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: SHAPES[name] ?? SHAPES.dot }}
    />
  )
}
