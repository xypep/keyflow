import { describe, expect, it } from 'vitest'
import { importKFV1Profile } from './importKFV1'

const types = (text: string) => importKFV1Profile(text).actions.map((a) => a.type)
const first = (line: string) => importKFV1Profile(line).actions[0]

describe('importKFV1Profile', () => {
  it('reads keys with modifiers and delay', () => {
    const { actions } = importKFV1Profile('Press Key|500|^+|F5')
    expect(actions[0]).toMatchObject({ type: 'pause', params: { duration: 500 } })
    expect(actions[1]).toMatchObject({ type: 'type_keystroke', params: { key: 'f5', modifiers: ['ctrl', 'shift'] } })
  })

  it('reads the old format', () => {
    expect(first('Press Key§Arrow Up§0§!#')).toMatchObject({ params: { key: 'up', modifiers: ['alt', 'win'] } })
  })

  it.each([
    ['Type Text|0||a|b', 'type_text', { text: 'a|b' }],
    ['⌨️ Type Text|0||Hi', 'type_text', { text: 'Hi' }],
    ['Left Click|0||960 540', 'move_click_mouse', { x: 960, y: 540, button: 'left', clickType: 'single' }],
    ['Wait (ms)|0||2000 ms', 'pause', { duration: 2000 }],
    ['Hotkey Combo|0||Ctrl+Shift+C  (Copy)', 'type_keystroke', { key: 'c', modifiers: ['ctrl', 'shift'] }],
    ['Notification|0||Titel|Text', 'system_notification', { title: 'Titel', message: 'Text' }],
    ['Var: Set|0||x|5', 'set_variable', { variable: 'x', value: '5' }],
  ])('%s', (line, type, params) => {
    expect(first(line)).toMatchObject({ type, params })
  })

  it('writes calculations the engine understands', () => {
    expect(first('Var: Add|0||x|2').params).toEqual({ variable: 'x', expression: '%x% + 2' })
    expect(first('Var: Sub|0||x|2').params).toEqual({ variable: 'x', expression: '%x% - 2' })
    expect(first('Var: Random|0||x|1|6')).toMatchObject({
      type: 'random_variable', params: { variable: 'x', mode: 'integer', min: 1, max: 6 },
    })
  })

  it('writes conditions the engine understands', () => {
    const set = first('Var: Set If|0||x|==|1|2')
    expect(set).toMatchObject({
      type: 'if_then_else', params: { condition: { type: 'variable_equals', variable: 'x', value: '1' } },
      thenActions: [{ type: 'set_variable', params: { variable: 'x', value: '2' } }],
    })
    expect(first('Var: Set If|0||x|>|1|2').type).toBe('comment')
  })

  it('moves the mouse without a click, also while dragging', () => {
    expect(first('Move Mouse|0||5 6').params).toMatchObject({ x: 5, y: 6, button: 'left', clickType: 'none' })
    const drag = first('Drag|0||1 2 | 3 4')
    expect(drag.children?.map((a) => [a.type, a.params.clickType ?? a.params.action])).toEqual([
      ['move_click_mouse', 'none'], ['press_button', 'down'], ['move_click_mouse', 'none'], ['press_button', 'up'],
    ])
  })

  it('nests repeated keys', () => {
    expect(first('Repeat Key|0||Tab|4')).toMatchObject({
      type: 'repeat', params: { count: 4 }, children: [{ type: 'type_keystroke', params: { key: 'tab' } }],
    })
  })

  it('reports what it cannot read', () => {
    const result = importKFV1Profile('Fly|0||moon\nnonsense\na|b\n━━|━━\n\nCopy|0||')
    expect(types('Fly|0||moon')).toEqual(['comment'])
    expect(result.unsupportedCount).toBe(1)
    expect(result.warnings).toHaveLength(3)
    expect(result.actions.at(-1)?.type).toBe('copy')
  })
})
