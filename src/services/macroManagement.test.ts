import { beforeEach, describe, expect, it } from 'vitest'
import { useMacroStore, type Macro } from '../store/macroStore'
import { installFakeEngine } from '../test/fakeEngine'
import { getExecutionLogs } from './analyticsService'
import { MAX_CHAIN, setupMacroManagement } from './macroManagement'

const macro = (id: string, name: string, enabled = true): Macro =>
  ({ id, name, groupId: 'g', enabled, triggers: [], actions: [], variables: [] })

let engine: ReturnType<typeof installFakeEngine>

beforeEach(() => {
  useMacroStore.setState({
    macros: [macro('a', 'Alpha'), macro('b', 'Beta'), macro('off', 'Aus', false)],
    groups: [{ id: 'g', name: 'Gruppe', expanded: true }],
    runningMacroIds: ['a'],
  })
  engine = installFakeEngine()
  setupMacroManagement()
})

const started = () => engine.callsOf('execute_macro').map((p) => (p.macro as Macro).id)
const settle = () => new Promise((r) => setTimeout(r, 0))

describe('trigger_macro_by_name', () => {
  it('starts the macro and logs the run', async () => {
    engine.emit('trigger_macro_request', { macro_id: 'a', macroName: 'beta ' })
    expect(started()).toEqual(['b'])
    engine.emit('execution_complete', { macro_id: 'b', success: true })
    await settle()
    expect(getExecutionLogs()[0]).toMatchObject({ macroId: 'b', triggerType: 'macro', status: 'success' })
  })

  it.each([['Gamma', 'no macro named'], ['', 'no macro named'], ['Aus', 'disabled']])('reports "%s"', (macroName, error) => {
    engine.emit('trigger_macro_request', { macro_id: 'a', macroName })
    expect(started()).toEqual([])
    expect(getExecutionLogs()[0]).toMatchObject({ macroId: 'a', status: 'error', error: expect.stringContaining(error) })
  })

  it('does not start a macro that is running', () => {
    engine.emit('trigger_macro_request', { macro_id: 'a', macroName: 'Alpha' })
    expect(started()).toEqual([])
  })

  it('ends macros that start each other in a circle', async () => {
    let [running, other] = ['a', 'b']
    let before = -1
    while (started().length > before && before < MAX_CHAIN + 5) {
      before = started().length
      engine.emit('trigger_macro_request', { macro_id: running, macroName: other })
      engine.emit('execution_complete', { macro_id: running, success: true })
      useMacroStore.getState().setMacroRunning(running, false)
      await settle()
      ;[running, other] = [other, running]
    }
    expect(started()).toHaveLength(MAX_CHAIN)
    expect(getExecutionLogs().some((l) => l.error?.includes('started each other'))).toBe(true)
  })
})

it('cancels one, all or all other macros', () => {
  useMacroStore.setState({ runningMacroIds: ['a', 'b'] })
  const cancelled = () => engine.callsOf('cancel_macro').splice(0).map((p) => p.macro_id)
  engine.emit('cancel_macro_request', { macro_id: 'a', macroName: 'Beta' })
  expect(cancelled()).toEqual(['b'])
  engine.emit('cancel_other_macros', { macro_id: 'a' })
  expect(cancelled().slice(1)).toEqual(['b'])
  engine.emit('cancel_all_macros', { macro_id: 'a' })
  expect(cancelled().slice(2)).toEqual(['a', 'b'])
})

it('enables and disables macros and groups', () => {
  const state = () => useMacroStore.getState()
  engine.emit('set_macro_enabled', { macro_id: 'a', macroName: 'Beta', enabled: false })
  expect(state().macros[1].enabled).toBe(false)
  engine.emit('set_macro_enabled', { macro_id: 'a', macroName: 'Aus', enabled: true })
  expect(state().macros[2].enabled).toBe(true)
  for (const enabled of [false, false, true, true]) {
    engine.emit('set_macro_enabled', { macro_id: 'a', macroName: 'Gruppe', enabled })
    expect(state().groups[0].enabled !== false).toBe(enabled)
  }
})
