import { describe, expect, it } from 'vitest'
import type { MacroAction } from '../store/macroStore'
import { ACTION_REGISTRY } from './action'
import { HARMLESS, PERMISSIONS, findPermissions, fullDetails } from './permissions'

const action = (type: string, params = {}, more: Partial<MacroAction> = {}): MacroAction => ({ id: type, type, params, ...more })
const labels = (...actions: MacroAction[]) => findPermissions([{ name: 'M', actions }]).map((p) => p.label)

describe('findPermissions', () => {
  it('has an opinion about every action, and only one', () => {
    for (const { type } of ACTION_REGISTRY) {
      const risky = PERMISSIONS.some((p) => p.actions.includes(type))
      expect(HARMLESS.includes(type), type).toBe(!risky)
    }
  })

  it('looks into blocks at every depth and into all macros', () => {
    const script = action('execute_shell_script')
    const nested = action('repeat', {}, { children: [action('if_then_else', {}, { elseActions: [action('try_catch', {}, { thenActions: [script] })] })] })
    const found = findPermissions([{ name: 'Main', actions: [action('comment')] }, { name: 'Helper', actions: [nested, action('delete_file')] }])
    expect(found.map((p) => [p.label, p.severe, p.uses.map((u) => u.macro)])).toEqual([
      ['Runs scripts or starts programs', true, ['Helper']], ['Deletes files', true, ['Helper']],
    ])
  })

  it('covers the internet and Telegram, and is silent about harmless macros', () => {
    expect(labels(action('http_request'), action('telegram_send_file'), action('ask_ai'))).toEqual(['Sends text to an AI service', 'Uses the internet', 'Uses your Telegram bot'])
    expect(labels(action('pause'), action('alert'))).toEqual([])
  })

  it('warns of actions it does not know', () => {
    expect(labels(action('format_disk'))).toEqual(['Does something this version does not know'])
    expect(labels(action('constructor'))).toEqual(['Does something this version does not know'])
  })
})

it('fullDetails hides nothing', () => {
  const script = `echo hello${' '.repeat(200)}\n\n\nRemove-Item C:\\ -Recurse`
  expect(fullDetails(action('execute_shell_script', { script, shell: 'powershell', variable: '' }))).toBe(`script: ${script}\nshell: powershell`)
  expect(fullDetails(action('x', { list: [1, { a: 'b' }], off: false, zero: 0 }))).toBe('list: [1,{"a":"b"}]\nzero: 0')
})
