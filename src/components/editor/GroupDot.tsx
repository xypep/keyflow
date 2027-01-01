/** Colours a group can have. They are kept as they are in the macro file. */
export const GROUP_COLORS = ['#888888', '#e06c75', '#e5986d', '#e5c07b', '#98c379', '#56b6c2', '#61afef', '#c678dd']
export const GROUP_COLOR_NAMES = ['Gray', 'Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Purple']

export const groupColor = (color?: string): React.CSSProperties => ({ '--c': color ?? GROUP_COLORS[0] }) as React.CSSProperties
