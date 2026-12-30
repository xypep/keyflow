/**
 * KeyFlow V1 (Auto Flow) profile importer
 *
 * V1 saves profiles as .txt files with pipe-delimited lines:
 *   type|delay|mods|value
 *
 * Examples:
 *   Press Key|500|^|F5          (Ctrl+F5, 500ms delay)
 *   Type Text|0||Hello World!   (no modifiers, no delay)
 *   Left Click|200||960 540     (click at x=960 y=540)
 *   Wait (ms)|0||2000 ms
 *
 * Old format uses § separator:
 *   Press Key§F5§500§^
 *
 * Modifier notation: ^ = Ctrl, ! = Alt, + = Shift, # = Win
 */

import { v4 as uuid } from 'uuid'
import type { MacroAction } from '../store/macroStore'

export interface KFV1ImportResult {
  name: string
  actions: MacroAction[]
  totalActions: number
  unsupportedCount: number
  warnings: string[]
  errors: string[]
}

// Map V1 action type names (emoji-stripped) to KeyFlow action converters
const V1_ACTION_MAP: Record<string, (value: string, mods: string, delay: number) => MacroAction | null> = {
  'Press Key': (value, mods) => {
    const modifiers: string[] = []
    if (mods.includes('^')) modifiers.push('ctrl')
    if (mods.includes('!')) modifiers.push('alt')
    if (mods.includes('+')) modifiers.push('shift')
    if (mods.includes('#')) modifiers.push('win')
    return makeAction('type_keystroke', { key: mapKey(value), modifiers })
  },

  'Hotkey Combo': (value) => {
    // Format: "Ctrl+C  (Copy)" — parse the key combo before the parenthetical
    const combo = value.split('(')[0].trim()
    const parts = combo.split('+').map((p) => p.trim().toLowerCase())
    const key = parts.pop() || ''
    const modifiers = parts.filter((p) => ['ctrl', 'alt', 'shift', 'win'].includes(p))
    return makeAction('type_keystroke', { key: mapKey(key), modifiers })
  },

  'Type Text': (value) => makeAction('type_text', { text: value }),

  'Left Click': (value) => {
    const [x, y] = parseCoords(value)
    if (x === -1) return makeAction('move_click_mouse', { x: 0, y: 0, button: 'left', clickType: 'single', relative: false })
    return makeAction('move_click_mouse', { x, y, button: 'left', clickType: 'single', relative: false })
  },

  'Right Click': (value) => {
    const [x, y] = parseCoords(value)
    if (x === -1) return makeAction('move_click_mouse', { x: 0, y: 0, button: 'right', clickType: 'single', relative: false })
    return makeAction('move_click_mouse', { x, y, button: 'right', clickType: 'single', relative: false })
  },

  'Double Click': (value) => {
    const [x, y] = parseCoords(value)
    if (x === -1) return makeAction('move_click_mouse', { x: 0, y: 0, button: 'left', clickType: 'double', relative: false })
    return makeAction('move_click_mouse', { x, y, button: 'left', clickType: 'double', relative: false })
  },

  'Middle Click': (value) => {
    const [x, y] = parseCoords(value)
    if (x === -1) return makeAction('move_click_mouse', { x: 0, y: 0, button: 'middle', clickType: 'single', relative: false })
    return makeAction('move_click_mouse', { x, y, button: 'middle', clickType: 'single', relative: false })
  },

  'Hold Left': () => makeAction('press_button', { button: 'left', action: 'down' }),
  'Release Left': () => makeAction('press_button', { button: 'left', action: 'up' }),
  'Hold Right': () => makeAction('press_button', { button: 'right', action: 'down' }),
  'Release Right': () => makeAction('press_button', { button: 'right', action: 'up' }),

  'Drag': (value) => {
    // Format: "100 200 | 400 500"
    const parts = value.split('|').map((p) => p.trim())
    const [x1, y1] = parseCoords(parts[0] || '0 0')
    const [x2, y2] = parseCoords(parts[1] || '0 0')
    // Create a group with mouse down, move, mouse up
    return makeAction('group', { name: `Drag ${value}` }, [
      makeAction('move_click_mouse', { x: x1, y: y1, button: 'left', clickType: 'none', relative: false }),
      makeAction('press_button', { button: 'left', action: 'down' }),
      makeAction('move_click_mouse', { x: x2, y: y2, button: 'left', clickType: 'none', relative: false }),
      makeAction('press_button', { button: 'left', action: 'up' }),
    ])
  },

  'Move Mouse': (value) => {
    const [x, y] = parseCoords(value)
    return makeAction('move_click_mouse', { x, y, button: 'left', clickType: 'none', relative: false })
  },

  'Scroll Up': (value) => {
    const ticks = parseInt(value) || 3
    return makeAction('scroll_wheel', { direction: 'up', amount: ticks })
  },

  'Scroll Down': (value) => {
    const ticks = parseInt(value) || 3
    return makeAction('scroll_wheel', { direction: 'down', amount: ticks })
  },

  'Wait (ms)': (value) => {
    const ms = parseInt(value) || 1000
    return makeAction('pause', { duration: ms })
  },

  'Open Program': (value) => {
    return makeAction('execute_shell_script', {
      script: `Start-Process "${value}"`,
      shell: 'powershell',
      timeout: 10000,
    })
  },

  'Open URL': (value) => makeAction('open_url', { url: value }),

  'Volume Up': (value) => {
    const steps = parseInt(value) || 1
    return makeAction('set_volume', { level: steps * 2, action: 'up' })
  },

  'Volume Down': (value) => {
    const steps = parseInt(value) || 1
    return makeAction('set_volume', { level: steps * 2, action: 'down' })
  },

  'Mute Toggle': () => makeAction('toggle_mute', {}),
  'Screenshot': () => makeAction('capture_screen', { savePath: '' }),
  'Copy': () => makeAction('copy', {}),
  'Paste': () => makeAction('paste', {}),
  'Cut': () => makeAction('cut', {}),
  'Undo': () => makeAction('type_keystroke', { key: 'z', modifiers: ['ctrl'] }),
  'Select All': () => makeAction('type_keystroke', { key: 'a', modifiers: ['ctrl'] }),
  'Lock PC': () => makeAction('execute_shell_script', { script: 'rundll32.exe user32.dll,LockWorkStation', shell: 'cmd', timeout: 5000 }),

  'Notification': (value) => {
    // Format: "Title|Message"
    const sep = value.indexOf('|')
    const title = sep > 0 ? value.substring(0, sep) : 'KeyFlow'
    const message = sep > 0 ? value.substring(sep + 1) : value
    return makeAction('system_notification', { title, message })
  },

  'Minimize Window': (value) => makeAction('hide_app', { appName: value === 'Current Window' ? '' : value, action: 'minimize' }),
  'Maximize Window': (value) => makeAction('manipulate_window', { windowTitle: value === 'Current Window' ? '' : value, operation: 'maximize', x: 0, y: 0, width: 0, height: 0 }),
  'Close Window': (value) => makeAction('quit_app', { appName: value === 'Current Window' ? '' : value, force: false }),

  'Comment': (value) => makeAction('comment', { text: value }),

  // Variables
  'Var: Set': (value) => {
    const sep = value.indexOf('|')
    const name = sep > 0 ? value.substring(0, sep).trim() : value.trim()
    const val = sep > 0 ? value.substring(sep + 1).trim() : '0'
    return makeAction('set_variable', { variable: name, value: val })
  },

  'Var: Add': (value) => {
    const sep = value.indexOf('|')
    const name = sep > 0 ? value.substring(0, sep).trim() : value.trim()
    const amount = sep > 0 ? value.substring(sep + 1).trim() : '1'
    return makeAction('set_variable_calc', { variable: name, expression: `%${name}% + ${amount}` })
  },

  'Var: Sub': (value) => {
    const sep = value.indexOf('|')
    const name = sep > 0 ? value.substring(0, sep).trim() : value.trim()
    const amount = sep > 0 ? value.substring(sep + 1).trim() : '1'
    return makeAction('set_variable_calc', { variable: name, expression: `%${name}% - ${amount}` })
  },

  'Var: Set If': (value) => {
    // Format: "varname|operator|compareValue|newValue"
    const parts = value.split('|')
    const conditions: Record<string, string> = { '=': 'variable_equals', '==': 'variable_equals', contains: 'variable_contains' }
    const condition = conditions[parts[1]?.trim().toLowerCase()]
    if (parts.length >= 4 && condition) {
      const [name, , compare, newVal] = parts
      return makeAction('if_then_else', {
        condition: { type: condition, variable: name.trim(), value: compare.trim() },
      }, [], // children
        [makeAction('set_variable', { variable: name.trim(), value: newVal.trim() })], // thenActions
      )
    }
    return makeAction('comment', { text: `V1 Var: Set If — ${value} — manual conversion needed` })
  },

  'Var: Random': (value) => {
    // Format: "varname|min|max"
    const parts = value.split('|')
    if (parts.length >= 3) {
      const [name, min, max] = parts
      return makeAction('random_variable', {
        variable: name.trim(),
        mode: 'integer',
        min: parseInt(min) || 0,
        max: parseInt(max) || 0,
      })
    }
    return makeAction('comment', { text: `V1 Var: Random — ${value}` })
  },

  'Repeat Key': (value) => {
    // Format: "key|count"
    const sep = value.indexOf('|')
    const key = sep > 0 ? value.substring(0, sep).trim() : value.trim()
    const countStr = sep > 0 ? value.substring(sep + 1).trim() : '1'
    const count = parseInt(countStr) || 1
    return makeAction('repeat', { count, variable: '' }, [
      makeAction('type_keystroke', { key: mapKey(key), modifiers: [] }),
    ])
  },

  'Jump To': (value) => {
    // Jump To is a goto — no direct equivalent, convert to comment
    return makeAction('comment', { text: `V1 Jump To step ${value} — manual conversion needed` })
  },

  'Wait for Color': (value) => {
    // Format: "x y | RRGGBB"
    return makeAction('comment', { text: `V1 Wait for Color: ${value} — use Find Image or OCR instead` })
  },
}

// Strip emoji prefix from V1 type names
function stripEmoji(t: string): string {
  return t.replace(/^[\u{1F000}-\u{1FFFF}\u{2190}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]+\s*/u, '').trim()
}

function parseCoords(s: string): [number, number] {
  if (!s || s.toLowerCase().includes('current')) return [-1, -1]
  const parts = s.trim().split(/\s+/)
  return [parseInt(parts[0]) || 0, parseInt(parts[1]) || 0]
}

function mapKey(key: string): string {
  // Map V1 key names to KeyFlow key names
  const map: Record<string, string> = {
    'arrow up': 'up', 'arrow down': 'down', 'arrow left': 'left', 'arrow right': 'right',
    'page up': 'pageup', 'page down': 'pagedown',
    'caps lock': 'capslock', 'num lock': 'numlock', 'print screen': 'printscreen',
  }
  return map[key.toLowerCase()] || key.toLowerCase()
}

function makeAction(
  type: string,
  params: Record<string, unknown>,
  children?: MacroAction[],
  thenActions?: MacroAction[],
): MacroAction {
  const action: MacroAction = { id: uuid(), type, params }
  if (children?.length) action.children = children
  if (thenActions?.length) action.thenActions = thenActions
  return action
}

/**
 * Parse a KeyFlow V1 (Auto Flow) profile text and convert to KeyFlow V2 actions.
 */
export function importKFV1Profile(text: string, name?: string): KFV1ImportResult {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const actions: MacroAction[] = []
  const warnings: string[] = []
  const errors: string[] = []
  let unsupportedCount = 0

  for (const line of lines) {
    let typeName: string
    let delay: number
    let mods: string
    let value: string

    if (line.includes('§')) {
      // Old format: type§value§delay§mods  (check § first — values can contain |)
      const parts = line.split('§')
      if (parts.length < 3) {
        warnings.push(`Skipped malformed line: ${line}`)
        continue
      }
      typeName = parts[0].trim()
      value = parts[1].trim()
      delay = parseInt(parts[2]) || 0
      mods = parts[3]?.trim() || ''
    } else if (line.includes('|')) {
      // New format: type|delay|mods|value (split into max 4 parts)
      const parts = line.split('|')
      if (parts.length < 4) {
        // Could be separator or malformed
        if (parts[0].includes('━')) continue // separator line
        warnings.push(`Skipped malformed line: ${line}`)
        continue
      }
      typeName = parts[0].trim()
      delay = parseInt(parts[1]) || 0
      mods = parts[2].trim()
      value = parts.slice(3).join('|').trim() // rejoin value in case it contains |
    } else {
      warnings.push(`Skipped unparseable line: ${line}`)
      continue
    }

    // Strip emoji from type name
    const cleanType = stripEmoji(typeName)

    const converter = V1_ACTION_MAP[cleanType]
    if (converter) {
      const action = converter(value, mods, delay)
      if (action) {
        // If delay > 0, insert a pause before the action
        if (delay > 0) {
          actions.push(makeAction('pause', { duration: delay }))
        }
        actions.push(action)
      }
    } else {
      // Unknown action type
      unsupportedCount++
      warnings.push(`Unsupported V1 action: ${cleanType} (${value})`)
      actions.push(makeAction('comment', { text: `[V1 Unsupported] ${cleanType}: ${value}` }))
    }
  }

  return {
    name: name || 'KeyFlow V1 Import',
    actions,
    totalActions: lines.length,
    unsupportedCount,
    warnings,
    errors,
  }
}
