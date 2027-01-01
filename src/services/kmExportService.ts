/**
 * Keyboard Maestro Export Service
 *
 * Converts KeyFlow macros to .kmmacros XML plist format.
 * .kmmacros files are Apple XML property lists that Keyboard Maestro can import.
 */

import type { Macro, MacroAction, MacroTrigger } from '../store/macroStore'

function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16).toUpperCase()
  })
}

/** Core Data timestamp: seconds since 2001-01-01 */
function coreDataTimestamp(): number {
  const epoch2001 = new Date('2001-01-01T00:00:00Z').getTime()
  return (Date.now() - epoch2001) / 1000
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// ── macOS virtual key codes ──

const KEY_CODES: Record<string, number> = {
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9,
  b: 11, q: 12, w: 13, e: 14, r: 15, y: 16, t: 17, '1': 18, '2': 19,
  '3': 20, '4': 21, '6': 22, '5': 23, '=': 24, '9': 25, '7': 26,
  '-': 27, '8': 28, '0': 29, ']': 30, o: 31, u: 32, '[': 33, i: 34,
  p: 35, return: 36, l: 37, j: 38, "'": 39, k: 40, ';': 41, '\\': 42,
  ',': 43, '/': 44, n: 45, m: 46, '.': 47, tab: 48, space: 49,
  '`': 50, backspace: 51, enter: 36, escape: 53, delete: 117,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100,
  f9: 101, f10: 109, f11: 103, f12: 111, f13: 105, f14: 107, f15: 113,
  left: 123, right: 124, down: 125, up: 126, home: 115, end: 119,
  pageup: 116, pagedown: 121,
}

/** KM modifier bitmask values */
const KM_MODIFIERS: Record<string, number> = {
  command: 256,
  cmd: 256,
  shift: 512,
  option: 2048,
  alt: 2048,
  control: 4096,
  ctrl: 4096,
}

function resolveKeyCode(key: string): number {
  const lower = key.toLowerCase()
  return KEY_CODES[lower] ?? KEY_CODES[lower.charAt(0)] ?? 0
}

function resolveModifiers(mods: string[]): number {
  let val = 0
  for (const m of mods) {
    val |= KM_MODIFIERS[m.toLowerCase()] || 0
  }
  return val
}

// ── XML builders ──

function xmlDict(entries: string[]): string {
  return `<dict>\n${entries.join('\n')}\n</dict>`
}

function xmlKey(k: string): string {
  return `<key>${escapeXml(k)}</key>`
}

function xmlString(v: string): string {
  return `<string>${escapeXml(v)}</string>`
}

function xmlInt(v: number): string {
  return `<integer>${Math.round(v)}</integer>`
}

function xmlReal(v: number): string {
  return `<real>${v}</real>`
}

function xmlBool(v: boolean): string {
  return v ? '<true/>' : '<false/>'
}

function xmlArray(items: string[]): string {
  if (items.length === 0) return '<array/>'
  return `<array>\n${items.join('\n')}\n</array>`
}

function kv(key: string, value: string): string {
  return `${xmlKey(key)}\n${value}`
}

// ── Common action wrapper ──

function actionBase(type: string, extras: string[]): string {
  return xmlDict([
    kv('IsActive', xmlBool(true)),
    kv('IsDisclosed', xmlBool(true)),
    kv('MacroActionType', xmlString(type)),
    ...extras,
  ])
}

// ── Action converters ──

function convertAction(action: MacroAction): string | null {
  const p = action.params

  switch (action.type) {
    // ── Text ──
    case 'type_text':
      return actionBase('InsertText', [
        kv('Action', xmlString('ByTyping')),
        kv('Paste', xmlBool(false)),
        kv('Text', xmlString((p.text as string) || '')),
      ])

    case 'insert_text_by_pasting':
      return actionBase('InsertText', [
        kv('Action', xmlString('ByPasting')),
        kv('Paste', xmlBool(true)),
        kv('Text', xmlString((p.text as string) || '')),
      ])

    // ── Keystroke ──
    case 'type_keystroke': {
      const key = (p.key as string) || ''
      const mods = (p.modifiers as string[]) || []
      return actionBase('SimulateKeystroke', [
        kv('KeyCode', xmlInt(resolveKeyCode(key))),
        kv('Modifiers', xmlInt(resolveModifiers(mods))),
        kv('ReleaseAll', xmlBool(false)),
        kv('TargetApplication', xmlDict([])),
        kv('TargetingType', xmlString('Front')),
      ])
    }

    // ── Clipboard ──
    case 'set_clipboard_text':
      return actionBase('SetClipboardToText', [
        kv('Text', xmlString((p.text as string) || '')),
        kv('TargetUseNamedClipboard', xmlBool(false)),
      ])

    case 'copy':
      return actionBase('SimulateKeystroke', [
        kv('KeyCode', xmlInt(KEY_CODES['c'])),
        kv('Modifiers', xmlInt(KM_MODIFIERS['command'])),
        kv('ReleaseAll', xmlBool(false)),
        kv('TargetApplication', xmlDict([])),
        kv('TargetingType', xmlString('Front')),
      ])

    case 'cut':
      return actionBase('SimulateKeystroke', [
        kv('KeyCode', xmlInt(KEY_CODES['x'])),
        kv('Modifiers', xmlInt(KM_MODIFIERS['command'])),
        kv('ReleaseAll', xmlBool(false)),
        kv('TargetApplication', xmlDict([])),
        kv('TargetingType', xmlString('Front')),
      ])

    case 'paste':
      return actionBase('SimulateKeystroke', [
        kv('KeyCode', xmlInt(KEY_CODES['v'])),
        kv('Modifiers', xmlInt(KM_MODIFIERS['command'])),
        kv('ReleaseAll', xmlBool(false)),
        kv('TargetApplication', xmlDict([])),
        kv('TargetingType', xmlString('Front')),
      ])

    // ── Pause ──
    case 'pause': {
      const ms = (p.duration as number) || 0
      return actionBase('Pause', [
        kv('Time', xmlString((ms / 1000).toString())),
        kv('TimeOutAbortsMacro', xmlBool(true)),
      ])
    }

    // ── Mouse ──
    case 'move_click_mouse': {
      const x = (p.x as number) || 0
      const y = (p.y as number) || 0
      const button = (p.button as string) || 'left'
      const clickCount = (p.clickCount as number) || 1
      const btnIdx = button === 'right' ? 1 : button === 'middle' ? 2 : 0
      return actionBase('MouseMoveAndClick', [
        kv('Action', xmlString('MoveAndClick')),
        kv('Button', xmlInt(btnIdx)),
        kv('ClickCount', xmlInt(clickCount)),
        kv('HorizontalPositionExpression', xmlString(String(x))),
        kv('VerticalPositionExpression', xmlString(String(y))),
        kv('Modifiers', xmlInt(0)),
        kv('MouseDrag', xmlString('None')),
        kv('Relative', xmlString('Screen')),
        kv('RelativeCorner', xmlString('TopLeft')),
        kv('RestoreMouseLocation', xmlBool(false)),
      ])
    }

    // ── Shell Script ──
    case 'execute_shell_script': {
      const script = (p.script as string) || ''
      const shell = (p.shell as string) || '/bin/bash'
      return actionBase('ExecuteShellScript', [
        kv('DisplayKind', xmlString('None')),
        kv('IncludeStdErr', xmlBool(true)),
        kv('Path', xmlString('')),
        kv('Text', xmlString(script)),
        kv('TimeOutAbortsMacro', xmlBool(true)),
        kv('TrimResults', xmlBool(true)),
        kv('TrimResultsNew', xmlBool(true)),
        kv('UseText', xmlBool(true)),
      ])
    }

    // ── JavaScript ──
    case 'execute_javascript': {
      const script = (p.script as string) || ''
      return actionBase('ExecuteJavaScriptForAutomation', [
        kv('DisplayKind', xmlString('None')),
        kv('IncludeStdErr', xmlBool(true)),
        kv('Path', xmlString('')),
        kv('Text', xmlString(script)),
        kv('TimeOutAbortsMacro', xmlBool(true)),
        kv('UseText', xmlBool(true)),
      ])
    }

    // ── Control Flow ──
    case 'if_then_else': {
      const thenXml = convertActions(action.thenActions || [])
      const elseXml = convertActions(action.elseActions || [])
      // Export as an If/Then/Else with a comment about the condition
      const condDesc = describeCondition(p.condition as Record<string, unknown> | undefined)
      return actionBase('IfThenElse', [
        kv('Conditions', xmlDict([
          kv('ConditionList', xmlArray([
            xmlDict([
              kv('ConditionType', xmlString('CalculationCondition')),
              kv('Calculation', xmlString(condDesc || '1')),
            ]),
          ])),
          kv('ConditionListMatch', xmlString('All')),
        ])),
        kv('ThenActions', xmlArray(thenXml)),
        kv('ElseActions', xmlArray(elseXml)),
        kv('TimeOutAbortsMacro', xmlBool(true)),
      ])
    }

    case 'repeat': {
      const count = (p.count as number) || 1
      const bodyXml = convertActions(action.children || [])
      return actionBase('Repeat', [
        kv('CountExpression', xmlString(String(count))),
        kv('Actions', xmlArray(bodyXml)),
        kv('TimeOutAbortsMacro', xmlBool(true)),
      ])
    }

    case 'while_loop':
    case 'until_loop': {
      const condDesc = describeCondition(p.condition as Record<string, unknown> | undefined)
      const bodyXml = convertActions(action.children || [])
      // KM doesn't have while/until directly — use Repeat with a condition break
      return actionBase('Repeat', [
        kv('CountExpression', xmlString('999999')),
        kv('Actions', xmlArray([
          // Condition check + break pattern
          actionBase('IfThenElse', [
            kv('Conditions', xmlDict([
              kv('ConditionList', xmlArray([
                xmlDict([
                  kv('ConditionType', xmlString('CalculationCondition')),
                  kv('Calculation', xmlString(condDesc || '0')),
                ]),
              ])),
              kv('ConditionListMatch', xmlString('All')),
            ])),
            kv('ThenActions', xmlArray(
              action.type === 'until_loop' ? [actionBase('BreakFromLoop', [])] : []
            )),
            kv('ElseActions', xmlArray(
              action.type === 'while_loop' ? [actionBase('BreakFromLoop', [])] : []
            )),
            kv('TimeOutAbortsMacro', xmlBool(true)),
          ]),
          ...bodyXml,
        ])),
        kv('TimeOutAbortsMacro', xmlBool(true)),
      ])
    }

    case 'for_each': {
      const bodyXml = convertActions(action.children || [])
      const variable = (p.variable as string) || 'item'
      // KM has For Each — map to repeat with variable
      return actionBase('ForEach', [
        kv('Actions', xmlArray(bodyXml)),
        kv('Variable', xmlString(variable)),
        kv('TimeOutAbortsMacro', xmlBool(true)),
      ])
    }

    case 'group': {
      const bodyXml = convertActions(action.children || [])
      return actionBase('Group', [
        kv('Actions', xmlArray(bodyXml)),
      ])
    }

    case 'break_from_loop':
      return actionBase('BreakFromLoop', [])

    // ── Variables ──
    case 'set_variable':
      return actionBase('SetVariableToText', [
        kv('Variable', xmlString((p.variable as string) || 'var')),
        kv('Text', xmlString(String(p.value ?? ''))),
      ])

    // ── App Control ──
    case 'activate_app':
      return actionBase('ActivateApplication', [
        kv('Application', xmlDict([
          kv('Name', xmlString((p.appName as string) || '')),
        ])),
        kv('TimeOutAbortsMacro', xmlBool(true)),
      ])

    case 'quit_app':
      return actionBase('QuitApplication', [
        kv('Application', xmlDict([
          kv('Name', xmlString((p.appName as string) || '')),
        ])),
      ])

    // ── Web ──
    case 'open_url':
      return actionBase('OpenURL', [
        kv('URL', xmlString((p.url as string) || '')),
        kv('IsDefaultApplication', xmlBool(true)),
      ])

    // ── Notification ──
    case 'system_notification':
      return actionBase('Notification', [
        kv('Text', xmlString((p.message as string) || '')),
        kv('Title', xmlString((p.title as string) || 'KeyFlow')),
      ])

    case 'speak_text':
      return actionBase('SpeakText', [
        kv('Text', xmlString((p.text as string) || '')),
      ])

    case 'beep':
      return actionBase('PlaySound', [])

    // ── Comment ──
    case 'comment':
      return actionBase('Comment', [
        kv('ActionName', xmlString((p.text as string) || '')),
      ])

    // ── Window ──
    case 'manipulate_window':
      return actionBase('ManipulateWindow', [
        kv('Action', xmlString((p.action as string) || 'Move')),
      ])

    // ── Prompt ──
    case 'prompt_for_input':
      return actionBase('PromptForUserInput', [
        kv('Prompt', xmlString((p.prompt as string) || 'Enter value:')),
        kv('Variable', xmlString((p.variable as string) || 'userInput')),
        kv('Title', xmlString((p.title as string) || 'Input')),
      ])

    case 'display_text':
      return actionBase('Notification', [
        kv('Text', xmlString((p.text as string) || '')),
        kv('Title', xmlString('KeyFlow')),
      ])

    case 'alert':
      return actionBase('Notification', [
        kv('Text', xmlString((p.message as string) || '')),
        kv('Title', xmlString((p.title as string) || 'Alert')),
      ])

    case 'log':
      return actionBase('Comment', [
        kv('ActionName', xmlString(`[Log] ${(p.message as string) || ''}`)),
      ])

    // ── Execute Macro ──
    case 'execute_macro':
      return actionBase('ExecuteMacro', [
        kv('MacroUID', xmlString(uuid())),
        kv('ActionName', xmlString(`Execute: ${(p.macroName as string) || 'Unknown'}`)),
      ])

    // ── File ──
    case 'open_file':
      return actionBase('OpenFile', [
        kv('Path', xmlString((p.path as string) || '')),
      ])

    // ── Scroll ──
    case 'scroll_wheel': {
      const amount = (p.amount as number) || 3
      const direction = (p.direction as string) || 'down'
      return actionBase('SimulateScroll', [
        kv('Direction', xmlString(direction === 'up' ? 'Up' : 'Down')),
        kv('Amount', xmlInt(Math.abs(amount))),
      ])
    }

    // ── Try/Catch → Comment wrapper ──
    case 'try_catch': {
      const tryXml = convertActions(action.children?.length ? action.children : action.thenActions || [])
      const catchXml = convertActions(action.elseActions || [])
      // KM doesn't have try/catch — wrap in a Group with comments
      return actionBase('Group', [
        kv('ActionName', xmlString('Try/Catch (from KeyFlow)')),
        kv('Actions', xmlArray([
          actionBase('Comment', [kv('ActionName', xmlString('--- TRY ---'))]),
          ...tryXml,
          actionBase('Comment', [kv('ActionName', xmlString('--- CATCH (manual review needed) ---'))]),
          ...catchXml,
        ])),
      ])
    }

    // ── Unsupported → Comment ──
    default:
      return actionBase('Comment', [
        kv('ActionName', xmlString(`[KeyFlow: ${action.type}] — not directly supported in KM`)),
      ])
  }
}

function describeCondition(cond: Record<string, unknown> | undefined): string {
  if (!cond) return '1'
  const type = (cond.type as string) || ''
  const value = (cond.value as string) || ''
  const variable = (cond.variable as string) || ''
  if (type === 'variable_equals') return `%Variable%${variable}% == "${value}"`
  if (type === 'variable_not_equals') return `%Variable%${variable}% != "${value}"`
  if (type === 'variable_gt') return `%Variable%${variable}% > ${value}`
  if (type === 'variable_lt') return `%Variable%${variable}% < ${value}`
  return type || '1'
}

function convertActions(actions: MacroAction[]): string[] {
  const result: string[] = []
  for (const action of actions) {
    // Skip NN-only actions
    if (action.type === 'activate_neural_network') continue
    const xml = convertAction(action)
    if (xml) result.push(xml)
  }
  return result
}

// ── Trigger conversion ──

function convertTrigger(trigger: MacroTrigger): string | null {
  if (!trigger.enabled) return null
  const c = trigger.config

  switch (trigger.type) {
    case 'hotkey': {
      const key = (c.key as string) || ''
      const mods = (c.modifiers as string[]) || []
      return xmlDict([
        kv('FireType', xmlString('Pressed')),
        kv('KeyCode', xmlInt(resolveKeyCode(key))),
        kv('MacroTriggerType', xmlString('HotKey')),
        kv('Modifiers', xmlInt(resolveModifiers(mods))),
      ])
    }

    case 'typed_string': {
      const str = (c.string as string) || ''
      return xmlDict([
        kv('MacroTriggerType', xmlString('TypedString')),
        kv('SimulateDeletes', xmlBool(true)),
        kv('TypedString', xmlString(str)),
      ])
    }

    default:
      return null // Other trigger types don't have KM equivalents
  }
}

// ── Main export ──

export function exportToKM(macro: Macro, groupName?: string): string {
  const now = coreDataTimestamp()
  const groupUid = uuid()
  const macroUid = uuid()

  const actionXmls = convertActions(macro.actions)
  const triggerXmls = macro.triggers
    .map(convertTrigger)
    .filter((t): t is string => t !== null)

  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<array>
${xmlDict([
  kv('Activate', xmlString('Normal')),
  kv('CreationDate', xmlReal(now)),
  kv('IsActive', xmlBool(true)),
  kv('Name', xmlString(groupName || 'KeyFlow Export')),
  kv('ToggleMacroUID', xmlString(uuid())),
  kv('UID', xmlString(groupUid)),
  kv('Macros', xmlArray([
    xmlDict([
      kv('Actions', xmlArray(actionXmls)),
      kv('CreationDate', xmlReal(now)),
      kv('ModificationDate', xmlReal(now)),
      kv('Name', xmlString(macro.name)),
      kv('Triggers', xmlArray(triggerXmls)),
      kv('UID', xmlString(macroUid)),
    ]),
  ])),
])}
</array>
</plist>`

  return plist
}

export function downloadKMExport(macro: Macro, groupName?: string): void {
  const xml = exportToKM(macro, groupName)
  const blob = new Blob([xml], { type: 'application/xml' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${macro.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.kmmacros`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
