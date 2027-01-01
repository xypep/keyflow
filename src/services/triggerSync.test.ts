import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMacroStore, type Macro, type MacroTrigger } from '../store/macroStore'
import { useTriggerStatusStore } from '../store/triggerStatusStore'
import { useSettingsStore } from '../store/settingsStore'
import { installFakeEngine } from '../test/fakeEngine'
import { activeTriggers, setupTriggerListener, startTriggerSync } from './triggerSync'

function trigger(id: string, key: string, more: Partial<MacroTrigger> = {}): MacroTrigger {
  return { id, type: 'hotkey', enabled: true, config: { key, modifiers: ['ctrl'] }, ...more }
}

function macro(id: string, triggers: MacroTrigger[], more: Partial<Macro> = {}): Macro {
  return { id, name: id, groupId: 'g', enabled: true, triggers, actions: [], variables: [], ...more }
}

const GROUPS = [{ id: 'g', name: 'G', expanded: true }]

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  useMacroStore.setState({ groups: GROUPS, macros: [], runningMacroIds: [], undoStack: [], redoStack: [] })
})

let stop = () => {}
afterEach(() => {
  stop()
  vi.useRealTimers()
})

const settle = () => vi.advanceTimersByTimeAsync(1000)

/** Behaves like the engine: knows triggers and refuses a hotkey used twice. */
function startWithEngine() {
  const active = new Map<string, unknown>()
  const engine = installFakeEngine((method, p) => {
    const key = `${p.macro_id}/${p.trigger_id}`
    if (method === 'clear_triggers') active.clear()
    if (method === 'unregister_triggers') active.delete(key)
    if (method === 'register_trigger') {
      const config = JSON.stringify(p.config)
      if ([...active].some(([k, c]) => k !== key && c === config)) {
        throw new Error('Error invoking remote method: Failed to register trigger: already in use')
      }
      active.set(key, config)
    }
    return { success: true }
  })
  stop = startTriggerSync()
  return { ...engine, active: () => [...active.keys()].sort() }
}

describe('startTriggerSync', () => {
  it('clears old triggers first and registers the existing ones', async () => {
    useMacroStore.setState({ macros: [macro('m', [trigger('t', 'A')])] })
    const engine = startWithEngine()
    await settle()
    expect(engine.calls.map((c) => c.method)).toEqual(['clear_triggers', 'register_trigger'])
    expect(engine.calls[1].params).toEqual({
      macro_id: 'm', trigger_id: 't', type: 'hotkey', config: { key: 'A', modifiers: ['ctrl'] },
    })
  })

  it('follows adding, changing, disabling and deleting', async () => {
    const engine = startWithEngine()
    const store = useMacroStore.getState()
    store.addMacro('g')
    const id = useMacroStore.getState().macros[0].id
    store.addTrigger(id, trigger('t', 'A'))
    await settle()
    expect(engine.active()).toEqual([`${id}/t`])

    store.updateTrigger(id, 't', { config: { key: 'B', modifiers: [] } })
    await settle()
    expect(engine.callsOf('register_trigger').at(-1)?.config).toEqual({ key: 'B', modifiers: [] })

    for (const [off, on] of [
      [() => store.updateMacro(id, { enabled: false }), () => store.updateMacro(id, { enabled: true })],
      [() => store.updateTrigger(id, 't', { enabled: false }), () => store.updateTrigger(id, 't', { enabled: true })],
      [() => store.toggleGroupEnabled('g'), () => store.toggleGroupEnabled('g')],
    ]) {
      off()
      await settle()
      expect(engine.active()).toEqual([])
      on()
      await settle()
      expect(engine.active()).toEqual([`${id}/t`])
    }

    store.deleteMacro(id)
    await settle()
    expect(engine.active()).toEqual([])
  })

  it('follows imports and undo', async () => {
    const engine = startWithEngine()
    useMacroStore.getState().pushUndo()
    useMacroStore.setState({ macros: [macro('a', [trigger('t', 'A')]), macro('b', [trigger('t', 'B')])] })
    await settle()
    expect(engine.active()).toEqual(['a/t', 'b/t'])
    useMacroStore.getState().undo()
    await settle()
    expect(engine.active()).toEqual([])
  })

  it('sends nothing when only actions change and waits while typing', async () => {
    useMacroStore.setState({ macros: [macro('m', [trigger('t', 'A')])] })
    const engine = startWithEngine()
    await settle()
    const before = engine.calls.length
    useMacroStore.getState().updateMacro('m', { name: 'other' })
    await settle()
    expect(engine.calls.length).toBe(before)
    for (const key of ['X', 'Y', 'Z']) {
      useMacroStore.getState().updateTrigger('m', 't', { config: { key } })
      await vi.advanceTimersByTimeAsync(100)
    }
    await settle()
    expect(engine.callsOf('register_trigger').map((p) => (p.config as { key: string }).key)).toEqual(['A', 'Z'])
  })

  it('moves a hotkey between macros and shows conflicts until they are gone', async () => {
    useMacroStore.setState({ macros: [macro('a', [trigger('t', 'A')]), macro('b', [trigger('t', 'B')])] })
    const engine = startWithEngine()
    await settle()
    useMacroStore.setState({ macros: [macro('a', [trigger('t', 'B')]), macro('b', [trigger('t', 'A')])] })
    await settle()
    expect(engine.active()).toEqual(['a/t', 'b/t'])
    expect(useTriggerStatusStore.getState().errors).toEqual({})

    useMacroStore.getState().updateTrigger('b', 't', trigger('t', 'B'))
    await settle()
    expect(engine.active()).toEqual(['a/t'])
    expect(useTriggerStatusStore.getState().errors).toEqual({ 'b:t': 'already in use' })

    useMacroStore.getState().deleteMacro('a')
    await settle()
    expect(engine.active()).toEqual(['b/t'])
    expect(useTriggerStatusStore.getState().errors).toEqual({})
  })

  it('does not double anything when started twice (React StrictMode)', async () => {
    useMacroStore.setState({ macros: [macro('m', [trigger('t', 'A')])] })
    const engine = startWithEngine()
    stop()
    stop = startTriggerSync()
    await settle()
    expect(engine.callsOf('register_trigger')).toHaveLength(1)
  })
})

describe('Telegram triggers', () => {
  const telegram = trigger('t', '', { type: 'telegram_message', config: { chatId: '7', filterText: '' } })
  afterEach(() => useSettingsStore.setState({ telegramBotToken: '' }))

  it('get the token from the settings, and a new one when it changes', async () => {
    useMacroStore.setState({ macros: [macro('m', [telegram])] })
    const engine = startWithEngine()
    await settle()
    useSettingsStore.setState({ telegramBotToken: 'new' })
    await settle()
    expect(engine.callsOf('register_trigger').map((p) => (p.config as { botToken: string }).botToken)).toEqual(['', 'new'])
    // Exports contain the macro as it is in the store
    expect(JSON.stringify(useMacroStore.getState().macros)).not.toContain('botToken')
  })

  it('show trouble until it is over or the trigger is gone', async () => {
    useMacroStore.setState({ macros: [macro('m', [telegram]), macro('x', [])] })
    const engine = startWithEngine()
    await settle()
    const errors = () => useTriggerStatusStore.getState().errors
    const trouble = (error: string | null, macro_id = 'm') => engine.emit('trigger_trouble', { macro_id, trigger_id: 't', error })
    trouble('offline', 'x')
    expect(errors()).toEqual({})
    trouble('offline')
    // Other changes must not hide it
    useMacroStore.getState().updateMacro('x', { triggers: [trigger('a', 'A')] })
    await settle()
    expect(errors()).toEqual({ 'm:t': 'offline' })
    trouble(null)
    expect(errors()).toEqual({})
    trouble('offline')
    useMacroStore.getState().deleteMacro('m')
    await settle()
    expect(errors()).toEqual({})
  })

  it('show trouble that arrives before the answer to the registration', async () => {
    useMacroStore.setState({ macros: [macro('m', [telegram])] })
    const engine = installFakeEngine((method) => {
      if (method === 'register_trigger') engine.emit('trigger_trouble', { macro_id: 'm', trigger_id: 't', error: 'offline' })
      return { success: true }
    })
    stop = startTriggerSync()
    await settle()
    expect(useTriggerStatusStore.getState().errors).toEqual({ 'm:t': 'offline' })
  })

  it('give the message to the macro as variables', async () => {
    useMacroStore.setState({ macros: [macro('m', [telegram], { variables: [{ name: 'telegramText', value: 'old' }, { name: 'n', value: '1' }] })] })
    const engine = installFakeEngine()
    stop = setupTriggerListener()
    engine.emit('trigger_fired', { macro_id: 'm', trigger_type: 'telegram_message', text: 'hi', sender: 'ada', chat_id: '7' })
    await settle()
    expect((engine.callsOf('execute_macro')[0].macro as Macro).variables).toEqual([
      { name: 'n', value: '1' }, { name: 'telegramText', value: 'hi' }, { name: 'telegramSender', value: 'ada' }, { name: 'telegramChatId', value: '7' },
    ])
    expect(useMacroStore.getState().macros[0].variables[0].value).toBe('old')
  })
})

describe('activeTriggers', () => {
  it('leaves out half configured triggers and those the engine does not know', () => {
    const t = (id: string, type: MacroTrigger['type'], config: Record<string, unknown>) => ({ id, type, enabled: true, config })
    const m = macro('m', [
      t('1', 'hotkey', { key: '', modifiers: [] }),
      t('2', 'typed_string', { string: '' }),
      t('3', 'typed_string', { string: ';mfg' }),
      t('4', 'script', {}),
      t('5', 'telegram_message', { chatId: ' ' }),
      t('6', 'clipboard_changed', {}),
      t('7', 'timer', { mode: 'interval', intervalMs: 1000 }),
      t('8', 'file_watch', { path: ' ' }),
      t('9', 'hotkey', { key: 7, modifiers: [] }),
    ])
    expect([...activeTriggers([m], GROUPS).keys()]).toEqual(['m:3', 'm:6', 'm:7'])
  })
})

describe('setupTriggerListener', () => {
  it('runs the macro of a fired trigger once', async () => {
    useMacroStore.setState({ macros: [macro('m', []), macro('off', [], { enabled: false })] })
    const engine = installFakeEngine()
    stop = setupTriggerListener()
    engine.emit('trigger_fired', { macro_id: 'm', trigger_type: 'timer' })
    engine.emit('trigger_fired', { macro_id: 'm', trigger_type: 'timer' }) // still running
    engine.emit('trigger_fired', { macro_id: 'off' })
    engine.emit('trigger_fired', { macro_id: 'unknown' })
    await settle()
    expect(engine.callsOf('execute_macro')).toHaveLength(1)

    engine.emit('execution_complete', { macro_id: 'm', success: true })
    await settle()
    engine.emit('trigger_fired', { macro_id: 'm', trigger_type: 'timer' })
    await settle()
    expect(engine.callsOf('execute_macro')).toHaveLength(2)
  })
})
