import { describe, expect, it } from 'vitest'
import { importPAFlow } from './importPA'

const single = (line: string) => {
  const { id, ...action } = importPAFlow(line).actions[0]
  expect(id).toBeTruthy()
  return action
}

describe('importPAFlow', () => {
  it.each([
    ["MouseAndKeyboard.SendKeys Text: 'Hallo Welt'", 'type_text', { text: 'Hallo Welt' }],
    ['MouseAndKeyboard.Click X: 10 Y: 20 Button: Right ClickType: DoubleClick', 'move_click_mouse',
      { x: 10, y: 20, button: 'right', clickType: 'double', relative: false }],
    ["Variables.SetVariable Name: 'v' Value: \"it's\"", 'set_variable', { variable: 'v', value: "it's" }],
    ["Variables.IncreaseVariable Name: 'n' IncrementValue: 2", 'set_variable_calc', { variable: 'n', expression: '%n% + 2' }],
    ["Display.ShowMessage Title: 'T' Message: 'M'", 'alert', { title: 'T', message: 'M' }],
    ['WAIT Duration: 1.5', 'pause', { duration: 1500 }],
    ['LOOP Times: 3', 'repeat', { count: 3 }],
    ["FOR EACH CurrentItem: 'x' ValueToIterate: 'a'", 'for_each', { source: 'lines', value: 'a', variable: 'x' }],
    ["File.Copy File: 'C:\\a b.txt' Destination: 'D:\\'", 'copy_file', { source: 'C:\\a b.txt', destination: 'D:\\' }],
  ])('%s', (line, type, params) => {
    expect(single(line)).toEqual({ type, params })
  })

  it('works without parameters', () => {
    expect(single('Clipboard.GetText')).toMatchObject({ type: 'set_variable', params: { variable: 'clipboard' } })
  })

  it('marks cloud and unknown actions', () => {
    const result = importPAFlow("# comment\n\nSharePoint.Get Url: 'x'\nFoo.Bar A: 1\n???\nEND", 'Flow')
    expect(result).toMatchObject({ name: 'Flow', totalActions: 3, unsupportedCount: 3 })
    expect(result.actions.map((a) => a.type)).toEqual(['import_error', 'import_error', 'import_error'])
    expect(result.actions[0].params.message).toContain('Cloud-only')
    expect(result.actions[1].params.originalType).toBe('Foo.Bar')
    expect(result.warnings).toHaveLength(3)
  })

  it('handles an empty script', () => {
    expect(importPAFlow('')).toMatchObject({ actions: [], totalActions: 0 })
  })
})
