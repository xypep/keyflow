import { describe, expect, it } from 'vitest'
import type { ExecutionLog } from '../services/analyticsService'
import type { Macro, MacroAction, MacroTrigger } from '../store/macroStore'
import { ACTION_REGISTRY } from './action'
import { flattenActions } from './actionInfo'
import { cloneAction, createAction } from './createAction'
import { findProblems } from './health'
import { describeTrigger } from './triggerInfo'

const trigger = (type: MacroTrigger['type'], config: Record<string, unknown>): MacroTrigger => ({ id: 't', type, enabled: true, config })
const macro = (id: string, more: Partial<Macro> = {}): Macro =>
  ({ id, name: id, groupId: 'g', enabled: true, triggers: [], actions: [], variables: [], ...more })

describe('createAction', () => {
  it('works for every action', () => {
    for (const { type, defaultParams } of ACTION_REGISTRY) expect(createAction(type)).toMatchObject({ type, params: defaultParams })
  })

  it('does not share parameters between two actions', () => {
    const [one, two] = [createAction('type_keystroke'), createAction('type_keystroke')]
    expect(one.params).not.toBe(two.params)
    expect(one.id).not.toBe(two.id)
  })

  // A default under another name than the form uses shows up nowhere and never
  // reaches the engine
  it('uses only parameters that the forms know', () => {
    const forms = Object.values(import.meta.glob('../components/actions/*Actions.tsx', { query: '?raw', import: 'default', eager: true })) as string[]
    const withoutForm = ['collapsed']
    for (const { type, defaultParams } of ACTION_REGISTRY) {
      const form = forms.find((f) => f.includes(`case '${type}':`))
      if (!form) continue
      for (const key of Object.keys(defaultParams)) {
        if (!withoutForm.includes(key)) expect(new RegExp(`params\\??\\.${key}\\b`).test(form), `${type}: ${key}`).toBe(true)
      }
    }
  })

  it('clones with new ids at every depth', () => {
    const inner: MacroAction = { id: 'b', type: 'comment', params: { text: 'x' } }
    const copy = cloneAction({ id: 'a', type: 'if_then_else', params: {}, thenActions: [inner], elseActions: [] })
    expect(flattenActions([copy]).map((a) => a.type)).toEqual(['if_then_else', 'comment'])
    expect(flattenActions([copy]).some((a) => a.id === 'a' || a.id === 'b')).toBe(false)
  })
})

describe('describeTrigger', () => {
  it.each([
    [trigger('hotkey', { key: 'a', modifiers: ['ctrl', 'shift'] }), 'Ctrl+Shift+A'],
    [trigger('hotkey', { key: '', modifiers: [] }), 'Not set'],
    [trigger('timer', { mode: 'interval', intervalMs: 90000 }), 'every 1.5 min'],
    [trigger('timer', { mode: 'schedule', scheduleDays: [1, 2, 3, 4, 5], scheduleTime: '08:30' }), 'weekdays at 08:30'],
    [trigger('typed_string', { string: ';sig' }), '“;sig”'],
    [trigger('telegram_message', { chatId: '', filterText: 'go' }), 'Not set'],
    [trigger('telegram_message', { chatId: '7', filterText: 'go' }), 'chat 7, contains “go”'],
  ])('%#', (t, text) => expect(describeTrigger(t)).toBe(text))
})

describe('findProblems', () => {
  const failed = (macroId: string, timestamp: number, status: ExecutionLog['status'] = 'error') =>
    ({ macroId, timestamp, status, error: 'Boom' }) as ExecutionLog

  it('names failed runs and triggers, the worst first', () => {
    const macros = [
      macro('unset', { triggers: [trigger('hotkey', {})] }),
      macro('fails'),
      macro('taken', { triggers: [trigger('hotkey', { key: 'a', modifiers: [] })] }),
      macro('off', { enabled: false }),
      macro('fine'),
    ]
    const logs = [failed('fails', 1), failed('off', 1), failed('fine', 1), failed('fine', 2, 'success')]
    const problems = findProblems(macros, logs, { 'taken:t': 'already in use' })
    expect(problems.map((p) => [p.macro.id, p.kind, p.severe])).toEqual([
      ['fails', 'Last run failed', true], ['taken', 'Trigger not active', true], ['unset', 'Trigger not set', false],
    ])
  })
})
