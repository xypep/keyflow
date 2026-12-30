import { beforeEach, describe, expect, it } from 'vitest'
import { useMacroStore, type Macro } from '../store/macroStore'
import { useSettingsStore } from '../store/settingsStore'
import { installFakeEngine } from '../test/fakeEngine'
import { getExecutionLogs } from './analyticsService'
import { buildMacroPayload, cancelMacro, runMacro } from './macroRunner'
import { setupTriggerListener } from './triggerSync'

const macro: Macro = {
  id: 'm', name: 'Test', groupId: 'g', enabled: true, triggers: [], variables: [],
  actions: [{ id: 'a', type: 'pause', params: { duration: 1 } }],
}

beforeEach(() => {
  useMacroStore.setState({ macros: [macro], groups: [{ id: 'g', name: 'G', expanded: true }], runningMacroIds: [] })
  useSettingsStore.setState({ telegramBotToken: '' })
})

describe('runMacro', () => {
  it('waits for the end event of its own macro', async () => {
    const engine = installFakeEngine()
    let done = false
    const run = runMacro(macro, 'manual').then((r) => { done = true; return r })
    await Promise.resolve()
    expect(useMacroStore.getState().runningMacroIds).toEqual(['m'])
    engine.emit('execution_complete', { macro_id: 'other', success: true })
    await new Promise((r) => setTimeout(r, 10))
    expect(done).toBe(false)

    engine.emit('action_started', { action_id: 'a', action_type: 'pause' })
    engine.emit('action_completed', { action_id: 'a', action_type: 'pause', success: true })
    engine.emit('execution_complete', { macro_id: 'm', success: true })
    expect(await run).toEqual({ status: 'success' })
    expect(useMacroStore.getState().runningMacroIds).toEqual([])
    expect(engine.handlers.size).toBe(0)
    expect(getExecutionLogs()[0]).toMatchObject({
      macroId: 'm', status: 'success', triggerType: 'manual', actionTimings: [{ actionId: 'a', status: 'success' }],
    })
  })

  it('notices an end that comes before the answer', async () => {
    const engine = installFakeEngine((method) => {
      if (method === 'execute_macro') engine.emit('execution_complete', { macro_id: 'm', success: true })
      return { success: true }
    })
    expect(await runMacro(macro, 'manual')).toEqual({ status: 'success' })
  })

  it.each([
    ['cancelled', { macro_id: 'm', success: true, cancelled: true }, { status: 'cancelled' }],
    ['error', { macro_id: 'm', success: false, error: 'kaputt' }, { status: 'error', error: 'kaputt' }],
  ])('reports %s', async (status, data, expected) => {
    const engine = installFakeEngine()
    const run = runMacro(macro, 'manual')
    engine.emit('execution_complete', data)
    expect(await run).toEqual(expected)
    expect(getExecutionLogs()[0].status).toBe(status)
  })

  it('ends when the engine refuses the macro or stops', async () => {
    installFakeEngine(() => { throw new Error('Macro is already running') })
    expect(await runMacro(macro, 'manual')).toEqual({ status: 'error', error: 'Macro is already running' })
    const engine = installFakeEngine()
    const run = runMacro(macro, 'manual')
    engine.emit('engine_exited', { code: 1 })
    expect((await run).status).toBe('error')
    expect(useMacroStore.getState().runningMacroIds).toEqual([])
  })

  it('cancels by macro id', async () => {
    const engine = installFakeEngine()
    await cancelMacro('m')
    expect(engine.callsOf('cancel_macro')).toEqual([{ macro_id: 'm' }])
  })
})

describe('bot token', () => {
  it('is part of the macro only when set', () => {
    expect(buildMacroPayload(macro)).not.toHaveProperty('telegram_bot_token')
    useSettingsStore.setState({ telegramBotToken: 'test-token' })
    expect(buildMacroPayload(macro)).toMatchObject({ id: 'm', telegram_bot_token: 'test-token' })
  })

  it('is also sent when a trigger starts the macro', () => {
    useSettingsStore.setState({ telegramBotToken: 'test-token' })
    const engine = installFakeEngine()
    const stop = setupTriggerListener()
    engine.emit('trigger_fired', { macro_id: 'm', trigger_type: 'hotkey' })
    stop()
    expect(engine.callsOf('execute_macro')[0].macro).toMatchObject({ telegram_bot_token: 'test-token' })
  })
})
