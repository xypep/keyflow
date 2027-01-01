import { describe, expect, it } from 'vitest'
import { importKMMacros } from './importKM'

const xml = (macro: string) => `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><array><dict>
  <key>Name</key><string>Group</string>
  <key>Macros</key><array>${macro}</array>
</dict></array></plist>`

const macro = (actions: string, triggers = '') => xml(`<dict>
  <key>Actions</key><array>${actions}</array>
  <key>Name</key><string>Mein &amp; Makro</string>
  <key>Triggers</key><array>${triggers}</array>
</dict>`)

const action = (type: string, params = '') =>
  `<dict><key>MacroActionType</key><string>${type}</string>${params}</dict>`

describe('importKMMacros', () => {
  it('reads macros inside groups', () => {
    const result = importKMMacros(macro(
      action('InsertTextByTyping', '<key>Text</key><string>Grüße &lt;3</string>') +
      action('Pause', '<key>Time</key><real>1.5</real>') +
      action('SimulateKeystroke', '<key>Key</key><string>c</string><key>IncludeCommand</key><true/><key>IncludeShift</key><false/>') +
      action('MouseMoveAndClick', '<key>HorizontalPosition</key><integer>10</integer><key>VerticalPosition</key><integer>20</integer><key>ClickCount</key><integer>2</integer>'),
    ))
    expect(result).toMatchObject({ totalActions: 4, unsupportedCount: 0, errors: [] })
    expect(result.macros).toHaveLength(1)
    expect(result.macros[0].name).toBe('Mein & Makro')
    expect(result.macros[0].actions.map(({ type, params }) => ({ type, params }))).toEqual([
      { type: 'type_text', params: { text: 'Grüße <3' } },
      { type: 'pause', params: { duration: 1500 } },
      { type: 'type_keystroke', params: { key: 'c', modifiers: ['ctrl'] } },
      { type: 'move_click_mouse', params: { x: 10, y: 20, button: 'left', clickType: 'double', relative: false } },
    ])
  })

  it('keeps the window a window action is for', () => {
    const title = '<key>WindowTitle</key><string>Editor</string>'
    const result = importKMMacros(macro(
      action('ManipulateWindow', title + '<key>Action</key><string>Maximize</string>') + action('BringWindowToFront', title)))
    expect(result.macros[0].actions.map((a) => a.params)).toEqual([
      { windowTitle: 'Editor', operation: 'maximize' }, { windowTitle: 'Editor' },
    ])
  })

  it('writes the trigger settings the engine reads', () => {
    const result = importKMMacros(macro('',
      '<dict><key>MacroTriggerType</key><string>TypedString</string><key>SimulatedKeystrokes</key><string>;mfg</string></dict>' +
      '<dict><key>MacroTriggerType</key><string>Application</string><key>Application</key><string>Mail</string></dict>'))
    expect(result.macros[0].triggers).toEqual([
      { type: 'typed_string', config: { string: ';mfg' } },
      { type: 'app_focus', config: { appName: 'Mail' } },
    ])
  })

  it('marks macOS-only and unknown actions', () => {
    const result = importKMMacros(macro(action('ExecuteAppleScript') + action('Whatever')))
    expect(result.unsupportedCount).toBe(2)
    expect(result.macros[0].actions.map((a) => [a.type, a.params.originalType])).toEqual([
      ['import_error', 'ExecuteAppleScript'], ['import_error', 'Whatever'],
    ])
    expect(result.macros[0].actions[0].params.message).toContain('macOS-only')
  })

  it('reports broken and empty files', () => {
    expect(importKMMacros('<plist><dict>').errors[0]).toContain('Invalid XML')
    expect(importKMMacros('<plist></plist>').errors).toEqual(['No macros found in the .kmmacros file'])
  })
})
