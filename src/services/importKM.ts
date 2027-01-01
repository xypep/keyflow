/**
 * Keyboard Maestro .kmmacros importer
 *
 * KM exports as XML plist format. Each macro has:
 * - Name, UID, triggers, actions array
 * - Actions have MacroActionType, various params
 *
 * We map supported KM actions to KeyFlow equivalents and create
 * import_error nodes for unsupported ones.
 */

import { v4 as uuid } from 'uuid'
import type { MacroAction } from '../store/macroStore'

interface ImportedMacro {
  name: string
  triggers: { type: string; config: Record<string, unknown> }[]
  actions: MacroAction[]
  warnings: string[]
}

export interface KMImportResult {
  macros: ImportedMacro[]
  totalActions: number
  unsupportedCount: number
  errors: string[]
}

const percent = (d: Record<string, unknown>) => Math.round((Number(d.Value) || 0) / (Number(d.Maximum) || 100) * 100)

// Map of KM action types to KeyFlow action types + param transformer
const KM_ACTION_MAP: Record<string, {
  type: string
  transform: (dict: Record<string, unknown>) => Record<string, unknown>
}> = {
  // Clipboard
  'CopyToClipboard': { type: 'copy', transform: () => ({}) },
  'CutToClipboard': { type: 'cut', transform: () => ({}) },
  'PasteFromClipboard': { type: 'paste', transform: () => ({}) },
  'SetClipboardToText': {
    type: 'set_clipboard_text',
    transform: (d) => ({ text: d.Text || '' }),
  },
  'FilterClipboard': {
    type: 'filter_clipboard',
    transform: (d) => {
      const filterMap: Record<string, string> = {
        'Uppercase': 'uppercase', 'Lowercase': 'lowercase',
        'Trim': 'trim', 'SortLines': 'sort_lines',
      }
      return { filter: filterMap[d.Filter as string] || 'uppercase' }
    },
  },
  // Input
  'SimulateKeystroke': {
    type: 'type_keystroke',
    transform: (d) => {
      const mods: string[] = []
      if (d.IncludeCommand || d.IncludeControl) mods.push('ctrl')
      if (d.IncludeOption || d.IncludeAlt) mods.push('alt')
      if (d.IncludeShift) mods.push('shift')
      return { key: d.KeyCode || d.Key || '', modifiers: mods }
    },
  },
  'InsertTextByTyping': {
    type: 'type_text',
    transform: (d) => ({ text: d.Text || '' }),
  },
  'InsertTextByPasting': {
    type: 'insert_text_by_pasting',
    transform: (d) => ({ text: d.Text || '' }),
  },
  'MoveAndClickMouse': {
    type: 'move_click_mouse',
    transform: (d) => ({
      x: d.HorizontalPosition || 0,
      y: d.VerticalPosition || 0,
      button: 'left',
      clickType: d.ClickCount === 2 ? 'double' : 'single',
      relative: false,
    }),
  },
  'Pause': {
    type: 'pause',
    transform: (d) => ({
      duration: Math.round(((d.Time as number) || 1) * 1000),
    }),
  },
  // Control Flow
  'IfThenElse': {
    type: 'if_then_else',
    transform: () => ({ condition: { type: 'true', value: '' } }),
  },
  'RepeatAction': {
    type: 'repeat',
    transform: (d) => ({ count: d.Count || 5 }),
  },
  'WhileAction': {
    type: 'while_loop',
    transform: () => ({ condition: { type: 'true', value: '' }, maxIterations: 100 }),
  },
  'UntilAction': {
    type: 'until_loop',
    transform: () => ({ condition: { type: 'true', value: '' }, maxIterations: 100 }),
  },
  'ForEachAction': {
    type: 'for_each',
    transform: (d) => ({ source: 'lines', value: d.Value || '', variable: d.Variable || 'item' }),
  },
  'TryCatchAction': { type: 'try_catch', transform: () => ({}) },
  'ExecuteMacro': {
    type: 'execute_macro',
    transform: (d) => ({ macroName: d.MacroName || d.MacroUID || '' }),
  },
  'CancelThisMacro': { type: 'cancel_macro', transform: () => ({}) },
  'Comment': {
    type: 'comment',
    transform: (d) => ({ text: d.Text || d.Title || '' }),
  },
  'Group': {
    type: 'group',
    transform: (d) => ({ name: d.Title || 'Group' }),
  },
  // File
  'OpenFile': {
    type: 'open_file',
    transform: (d) => ({ path: d.Path || d.File || '' }),
  },
  'MoveFile': {
    type: 'move_file',
    transform: (d) => ({ source: d.SourcePath || '', destination: d.DestinationPath || '' }),
  },
  'DeleteFile': {
    type: 'trash_file',
    transform: (d) => ({ path: d.Path || '' }),
  },
  'ReadFile': {
    type: 'read_file',
    transform: (d) => ({ path: d.Path || '', variable: d.Variable || 'fileContent' }),
  },
  'WriteFile': {
    type: 'write_file',
    transform: (d) => ({ path: d.Path || '', text: d.Text || '', append: !!d.Append }),
  },
  // System
  'ActivateApplication': {
    type: 'activate_app',
    transform: (d) => ({ appName: d.Application || d.BundleIdentifier || '' }),
  },
  'QuitApplication': {
    type: 'quit_app',
    transform: (d) => ({ appName: d.Application || '' }),
  },
  // Notification
  'Notification': {
    type: 'system_notification',
    transform: (d) => ({ title: d.Title || 'Notification', message: d.Text || '' }),
  },
  'Alert': {
    type: 'alert',
    transform: (d) => ({ title: d.Title || 'Alert', message: d.Text || '' }),
  },
  'SpeakText': {
    type: 'speak_text',
    transform: (d) => ({ text: d.Text || '' }),
  },
  // Variable
  'SetVariableToText': {
    type: 'set_variable',
    transform: (d) => ({ variable: d.Variable || '', value: d.Text || d.Value || '' }),
  },
  'SetVariableToCalculation': {
    type: 'set_variable_calc',
    transform: (d) => ({ variable: d.Variable || '', expression: d.Expression || d.Calculation || '' }),
  },
  'SearchAndReplace': {
    type: 'search_replace',
    transform: (d) => ({
      variable: d.Variable || '',
      search: d.Search || '',
      replace: d.Replace || '',
      regex: !!d.UseRegularExpressions,
    }),
  },
  'FilterVariable': {
    type: 'filter_variable',
    transform: (d) => ({ variable: d.Variable || '', filter: (d.Filter as string || 'uppercase').toLowerCase() }),
  },
  // Web
  'OpenURL': {
    type: 'open_url',
    transform: (d) => ({ url: d.URL || '' }),
  },
  // Execute
  'ExecuteShellScript': {
    type: 'execute_shell_script',
    transform: (d) => ({
      script: d.Text || d.Script || '',
      shell: 'powershell',
      timeout: 30000,
      variable: d.Variable || 'scriptOutput',
    }),
  },
  'ExecuteJavaScript': {
    type: 'execute_javascript',
    transform: (d) => ({
      script: d.Text || d.Script || '',
      timeout: 10000,
      variable: d.Variable || 'jsResult',
    }),
  },
  // Prompt
  'PromptForUserInput': {
    type: 'prompt_for_input',
    transform: (d) => ({
      title: d.Title || 'Input',
      message: d.Message || '',
      variable: d.Variable || 'userInput',
      defaultValue: d.DefaultValue || '',
    }),
  },
  // Display
  'DisplayText': {
    type: 'display_text',
    transform: (d) => ({ text: d.Text || '', duration: 3000, fontSize: 24 }),
  },

  // ── Additional KM action type aliases ──
  // KM uses multiple names for similar actions

  // Variable — SearchReplaceVariable is the most common KM variant
  'SearchReplaceVariable': {
    type: 'search_replace',
    transform: (d) => ({
      variable: d.Variable || '',
      search: d.Search || d.SearchFor || '',
      replace: d.Replace || d.ReplaceWith || '',
      regex: !!d.UseRegularExpressions || !!d.Regex,
    }),
  },
  'SetVariableToText2': {
    type: 'set_variable',
    transform: (d) => ({ variable: d.Variable || '', value: d.Text || d.Value || '' }),
  },
  'AppendToVariable': {
    type: 'append_variable',
    transform: (d) => ({ variable: d.Variable || '', text: d.Text || d.Value || '' }),
  },
  'PrependToVariable': {
    type: 'prepend_variable',
    transform: (d) => ({ variable: d.Variable || '', text: d.Text || d.Value || '' }),
  },
  'FilterTextVariable': {
    type: 'filter_variable',
    transform: (d) => ({ variable: d.Variable || '', filter: (d.Filter as string || 'uppercase').toLowerCase() }),
  },
  'SubstringVariable': {
    type: 'substring_variable',
    transform: (d) => ({ variable: d.Variable || '', start: d.Start || 0, length: d.Length || -1, regex: '', targetVariable: d.TargetVariable || '' }),
  },
  'SetVariableToDictionary': {
    type: 'set_dictionary_value',
    transform: (d) => ({ variable: d.Variable || '', key: d.Key || '', value: d.Value || '' }),
  },
  'SetVariableToJSON': {
    type: 'set_json_value',
    transform: (d) => ({ variable: d.Variable || '', path: d.Path || d.Key || '', value: d.Value || '' }),
  },

  // Clipboard extras
  'NamedClipboardCopy': {
    type: 'named_clipboard_save',
    transform: (d) => ({ clipboardName: d.ClipboardName || d.Name || '' }),
  },
  'NamedClipboardPaste': {
    type: 'named_clipboard_restore',
    transform: (d) => ({ clipboardName: d.ClipboardName || d.Name || '' }),
  },
  'SearchReplaceClipboard': {
    type: 'search_replace_clipboard',
    transform: (d) => ({
      search: d.Search || d.SearchFor || '',
      replace: d.Replace || d.ReplaceWith || '',
      regex: !!d.UseRegularExpressions,
    }),
  },
  'DeletePastClipboard': {
    type: 'set_clipboard_to_past',
    transform: (d) => ({ index: d.Index || 0 }),
  },
  'RemoveClipboardStyles': {
    type: 'remove_clipboard_flavors',
    transform: () => ({}),
  },

  // Control flow extras
  'SwitchCase': {
    type: 'switch_case',
    transform: (d) => ({ variable: d.Variable || '', cases: [{ value: '' }] }),
  },
  'PauseUntil': {
    type: 'pause_until',
    transform: (d) => ({ condition: { type: 'true', value: '' }, timeout: ((d.Timeout as number) || 30) * 1000, checkInterval: 500 }),
  },
  'BreakFromLoop': {
    type: 'break_from_loop',
    transform: () => ({}),
  },
  'ContinueLoop': {
    type: 'continue_loop',
    transform: () => ({}),
  },
  'ThrowException': {
    type: 'throw',
    transform: (d) => ({ message: d.Text || d.Message || '' }),
  },
  'SetActionDelay': {
    type: 'set_action_delay',
    transform: (d) => ({ delay: Math.round(((d.Time as number) || 0) * 1000) }),
  },
  'SetMacroDelay': {
    type: 'set_action_delay',
    transform: (d) => ({ delay: Math.round(((d.Time as number) || 0) * 1000) }),
  },
  'SemaphoreLock': {
    type: 'semaphore_lock',
    transform: (d) => ({ semaphoreName: d.Name || d.SemaphoreName || '', timeout: 30000 }),
  },
  'SemaphoreUnlock': {
    type: 'semaphore_unlock',
    transform: (d) => ({ semaphoreName: d.Name || d.SemaphoreName || '' }),
  },
  'CancelAllMacros': {
    type: 'cancel_all_macros',
    transform: () => ({}),
  },
  'CancelOtherMacros': {
    type: 'cancel_other_macros',
    transform: () => ({}),
  },
  'CancelSpecificMacro': {
    type: 'cancel_specific_macro',
    transform: (d) => ({ macroName: d.MacroName || d.MacroUID || '' }),
  },
  'EnableMacro': {
    type: 'enable_disable_macro',
    transform: (d) => ({ macroName: d.MacroName || '', enabled: true }),
  },
  'DisableMacro': {
    type: 'enable_disable_macro',
    transform: (d) => ({ macroName: d.MacroName || '', enabled: false }),
  },
  'EnableDisableMacro': {
    type: 'enable_disable_macro',
    transform: (d) => ({ macroName: d.MacroName || '', enabled: !d.Disable }),
  },
  'TriggerMacroByName': {
    type: 'trigger_macro_by_name',
    transform: (d) => ({ macroName: d.MacroName || d.MacroUID || '' }),
  },
  'ExecuteSubroutine': {
    type: 'execute_subroutine',
    transform: (d) => ({ subroutineName: d.MacroName || '', parameter: d.Parameter || '' }),
  },
  'ReturnFromSubroutine': {
    type: 'return_from_subroutine',
    transform: (d) => ({ returnValue: d.Value || d.Result || '' }),
  },
  'ReturnValue': {
    type: 'return_from_subroutine',
    transform: (d) => ({ returnValue: d.Value || d.Result || '' }),
  },

  // File extras
  'CopyFile': {
    type: 'copy_file',
    transform: (d) => ({ source: d.SourcePath || d.Source || '', destination: d.DestinationPath || d.Destination || '' }),
  },
  'RenameFile': {
    type: 'rename_file',
    transform: (d) => ({ path: d.Path || '', newName: d.NewName || '' }),
  },
  'CreateFolder': {
    type: 'create_folder',
    transform: (d) => ({ path: d.Path || '' }),
  },
  'DuplicateFile': {
    type: 'duplicate_file',
    transform: (d) => ({ path: d.Path || '' }),
  },
  'TrashFile': {
    type: 'trash_file',
    transform: (d) => ({ path: d.Path || '' }),
  },
  'RevealFile': {
    type: 'reveal_file',
    transform: (d) => ({ path: d.Path || '' }),
  },
  'GetFileAttribute': {
    type: 'get_file_attribute',
    transform: (d) => ({ path: d.Path || '', attribute: d.Attribute || 'size', variable: d.Variable || 'fileAttr' }),
  },
  'AppendToFile': {
    type: 'write_file',
    transform: (d) => ({ path: d.Path || '', text: d.Text || '', append: true }),
  },

  // System extras
  'HideApplication': {
    type: 'hide_app',
    transform: (d) => ({ appName: d.Application || '', action: 'minimize' }),
  },
  'SystemSleep': {
    type: 'system_sleep',
    transform: () => ({ action: 'sleep' }),
  },
  'SetVolume': {
    type: 'set_volume',
    transform: (d) => ({ level: d.Volume || d.Level || 50, action: 'set' }),
  },
  'ToggleMute': {
    type: 'toggle_mute',
    transform: () => ({}),
  },
  'PlaySound': {
    type: 'play_sound',
    transform: (d) => ({ path: d.Path || d.File || '', async: true }),
  },
  'SystemBeep': {
    type: 'beep',
    transform: () => ({ frequency: 750, duration: 300 }),
  },
  'Beep': {
    type: 'beep',
    transform: () => ({ frequency: 750, duration: 300 }),
  },
  'Log': {
    type: 'log',
    transform: (d) => ({ message: d.Text || d.Message || '' }),
  },

  // Window management
  'ManipulateWindow': {
    type: 'manipulate_window',
    transform: (d) => ({ windowTitle: d.WindowTitle || d.Title || '', operation: (d.Action as string || 'maximize').toLowerCase() }),
  },
  'MoveWindow': {
    type: 'move_window',
    transform: (d) => ({ windowTitle: d.WindowTitle || d.Title || '', x: d.X || d.HorizontalPosition || 0, y: d.Y || d.VerticalPosition || 0 }),
  },
  'ResizeWindow': {
    type: 'resize_window',
    transform: (d) => ({ windowTitle: d.WindowTitle || d.Title || '', width: d.Width || 800, height: d.Height || 600 }),
  },
  'BringWindowToFront': {
    type: 'bring_window_to_front',
    transform: (d) => ({ windowTitle: d.WindowTitle || d.Title || '' }),
  },
  'SelectWindow': {
    type: 'select_window',
    transform: (d) => ({ windowTitle: d.WindowTitle || d.Title || '' }),
  },

  // Web extras
  'GetURLFromBrowser': {
    type: 'get_url_from_browser',
    transform: (d) => ({ variable: d.Variable || 'currentUrl' }),
  },
  'NewBrowserTab': {
    type: 'new_browser_tab',
    transform: (d) => ({ url: d.URL || '' }),
  },
  'SetBrowserURL': {
    type: 'set_browser_url',
    transform: (d) => ({ url: d.URL || '' }),
  },
  'ClickBrowserLink': {
    type: 'click_browser_link',
    transform: (d) => ({ linkText: d.Text || '' }),
  },
  'SetBrowserField': {
    type: 'set_browser_field',
    transform: (d) => ({ fieldName: d.Selector || d.Field || '', value: d.Value || d.Text || '' }),
  },
  'GetBrowserField': {
    type: 'get_browser_field',
    transform: (d) => ({ fieldName: d.Selector || d.Field || '', variable: d.Variable || 'fieldValue' }),
  },
  'SubmitBrowserForm': {
    type: 'submit_browser_form',
    transform: (d) => ({ selector: d.Selector || '' }),
  },
  'FocusBrowserField': {
    type: 'focus_browser_field',
    transform: (d) => ({ fieldName: d.Selector || d.Field || '' }),
  },
  'SetBrowserCheckbox': {
    type: 'set_browser_checkbox',
    transform: (d) => ({ fieldName: d.Selector || '', checked: d.Checked !== false }),
  },
  'ExecuteJavaScriptInBrowser': {
    type: 'execute_js_in_browser',
    transform: (d) => ({ script: d.Text || d.Script || '', variable: d.Variable || 'jsResult' }),
  },

  // Prompt extras
  'PromptWithList': {
    type: 'prompt_with_list',
    transform: (d) => ({ title: d.Title || 'Select', items: d.Items || '', variable: d.Variable || 'selectedItem' }),
  },
  'PromptForFile': {
    type: 'prompt_for_file',
    transform: (d) => ({ title: d.Title || 'Select File', filters: '', variable: d.Variable || 'selectedFile' }),
  },
  'CustomHTMLPrompt': {
    type: 'custom_html_prompt',
    transform: (d) => ({ html: d.HTML || d.Text || '', width: d.Width || 400, height: d.Height || 300, variable: d.Variable || 'formData' }),
  },
  'DisplayProgressBar': {
    type: 'display_progress',
    transform: (d) => ({ operation: 'show', title: d.Title || 'Progress', progress: percent(d) }),
  },
  'UpdateProgressBar': {
    type: 'display_progress',
    transform: (d) => ({ operation: 'update', title: '', progress: percent(d) }),
  },
  'HideProgressBar': {
    type: 'display_progress',
    transform: () => ({ operation: 'hide', title: '', progress: 0 }),
  },

  // Image / Screen
  'FindImageOnScreen': {
    type: 'find_image_on_screen',
    transform: (d) => ({ imagePath: d.ImagePath || d.Path || '', threshold: 0.9, region: { x: 0, y: 0, width: 0, height: 0 }, clickResult: false, variable: d.Variable || 'imagePos' }),
  },
  'CaptureScreen': {
    type: 'capture_screen',
    transform: (d) => ({ savePath: d.Path || '', region: { x: 0, y: 0, width: 0, height: 0 }, monitor: 0 }),
  },
  'OCRImage': {
    type: 'ocr_screen_region',
    transform: (d) => ({ region: { x: 0, y: 0, width: 0, height: 0 }, language: 'en', variable: d.Variable || 'ocrText' }),
  },
  'ClickUIElement': {
    type: 'click_ui_element',
    transform: (d) => ({ elementName: d.ElementName || d.Name || '', elementType: d.ElementType || 'button', appName: d.Application || '' }),
  },
  'SelectMenuItem': {
    type: 'select_menu_item',
    transform: (d) => ({ menuPath: d.MenuPath || d.Menu || '', appName: d.Application || '' }),
  },

  // Interface extras
  'PressButton': {
    type: 'press_button',
    transform: (d) => ({ button: (d.Button as string || 'left').toLowerCase() as 'left' | 'right' | 'middle', action: 'down' }),
  },
  'ReleaseButton': {
    type: 'press_button',
    transform: (d) => ({ button: (d.Button as string || 'left').toLowerCase() as 'left' | 'right' | 'middle', action: 'up' }),
  },
  'ScrollWheel': {
    type: 'scroll_wheel',
    transform: (d) => ({ direction: d.Direction === 'up' ? 'up' : 'down', amount: d.Amount || 3 }),
  },
  'TypeModifiers': {
    type: 'type_modifiers',
    transform: (d) => {
      const mods: string[] = []
      if (d.IncludeCommand || d.IncludeControl) mods.push('ctrl')
      if (d.IncludeOption || d.IncludeAlt) mods.push('alt')
      if (d.IncludeShift) mods.push('shift')
      return { modifiers: mods, duration: Math.round(((d.Time as number) || 0.5) * 1000) }
    },
  },

  // Media
  'MediaPlayPause': { type: 'media_play_pause', transform: () => ({}) },
  'MediaNextTrack': { type: 'media_next_track', transform: () => ({}) },
  'MediaPreviousTrack': { type: 'media_prev_track', transform: () => ({}) },
  'MediaStop': { type: 'media_stop', transform: () => ({}) },

  // HTTP
  'HTTPRequest': {
    type: 'http_request',
    transform: (d) => ({ url: d.URL || '', method: d.Method || 'GET', headers: d.Headers || '', body: d.Body || '', variable: d.Variable || 'response' }),
  },
  'DownloadURL': {
    type: 'http_request',
    transform: (d) => ({ url: d.URL || '', method: 'GET', headers: '', body: '', variable: d.Variable || 'response' }),
  },
  'SearchWeb': {
    type: 'search_the_web',
    transform: (d) => ({ query: d.Query || d.Text || '', engine: 'google' }),
  },

  // ── KM alternate action names (from real .kmmacros exports) ──

  // InsertText is KM's name for both type and paste variants
  'InsertText': {
    type: 'type_text',
    transform: (d) => {
      // KM uses PasteOption to distinguish typing vs pasting
      const paste = d.PasteOption === 'Paste' || d.Action === 'ByPasting'
      return { text: d.Text || '' }
    },
  },
  // Repeat (KM's internal name, vs RepeatAction)
  'Repeat': {
    type: 'repeat',
    transform: (d) => ({ count: d.Count || d.Times || 5, variable: d.Variable || '' }),
  },
  // For (KM's for-each loop)
  'For': {
    type: 'for_each',
    transform: (d) => ({ source: 'lines', value: d.Value || d.Values || '', variable: d.Variable || 'item' }),
  },
  // While (alternate name)
  'While': {
    type: 'while_loop',
    transform: () => ({ condition: { type: 'true', value: '' }, maxIterations: 100 }),
  },
  // MouseMoveAndClick (KM's actual export name)
  'MouseMoveAndClick': {
    type: 'move_click_mouse',
    transform: (d) => ({
      x: d.HorizontalPosition || d.X || 0,
      y: d.VerticalPosition || d.Y || 0,
      button: 'left',
      clickType: d.ClickCount === 2 ? 'double' : 'single',
      relative: !!d.Relative,
    }),
  },
  // ScreenCapture
  'ScreenCapture': {
    type: 'capture_screen',
    transform: (d) => ({ savePath: d.Path || d.File || '', region: { x: 0, y: 0, width: 0, height: 0 }, monitor: 0 }),
  },
  // Cancel (cancel this macro)
  'Cancel': {
    type: 'cancel_macro',
    transform: () => ({}),
  },
  // Open1File (KM's open file action)
  'Open1File': {
    type: 'open_file',
    transform: (d) => ({ path: d.Path || d.File || '' }),
  },
  // File (generic KM file action — move/rename)
  'File': {
    type: 'move_file',
    transform: (d) => ({ source: d.SourcePath || d.Source || d.Path || '', destination: d.DestinationPath || d.Destination || '' }),
  },
  // NewFolder
  'NewFolder': {
    type: 'create_folder',
    transform: (d) => ({ path: d.Path || '' }),
  },
  // QuitSpecificApp
  'QuitSpecificApp': {
    type: 'quit_app',
    transform: (d) => ({ appName: d.Application || d.AppName || '', force: false }),
  },
  // Growl → maps to notification (Growl was old macOS notification, toast is equivalent)
  'Growl': {
    type: 'system_notification',
    transform: (d) => ({ title: d.Title || 'Notification', message: d.Text || d.Message || '' }),
  },
  // HiliteLocation → highlight location on screen
  'HiliteLocation': {
    type: 'highlight_location',
    transform: (d) => ({ x: d.X || 0, y: d.Y || 0, width: d.Width || 100, height: d.Height || 100, duration: 1000, color: '#ff0000' }),
  },
  // DisplayImage → display text (closest equivalent — shows content in overlay)
  'DisplayImage': {
    type: 'display_text',
    transform: (d) => ({ text: d.Title || d.Text || '[Image Display]', duration: (d.Time as number || 3) * 1000, fontSize: 24 }),
  },
  // SearchClipboard → search & replace clipboard
  'SearchClipboard': {
    type: 'search_replace_clipboard',
    transform: (d) => ({
      search: d.Search || d.SearchFor || '',
      replace: d.Replace || d.ReplaceWith || '',
      regex: !!d.UseRegularExpressions,
    }),
  },
  // SearchVariable → search & replace variable
  'SearchVariable': {
    type: 'search_replace',
    transform: (d) => ({
      variable: d.Variable || '',
      search: d.Search || d.SearchFor || '',
      replace: d.Replace || d.ReplaceWith || '',
      regex: !!d.UseRegularExpressions,
    }),
  },
  // Substring
  'Substring': {
    type: 'substring_variable',
    transform: (d) => ({
      variable: d.Variable || '',
      start: d.Start || d.Offset || 0,
      length: d.Length || -1,
      regex: d.Regex || '',
      targetVariable: d.TargetVariable || d.ResultVariable || '',
    }),
  },
  // ApplyStyle → apply style to clipboard
  'ApplyStyle': {
    type: 'apply_style_to_clipboard',
    transform: (d) => ({ fontName: d.FontName || '', fontSize: d.FontSize || 0, bold: !!d.Bold, italic: !!d.Italic }),
  },
  // SetFileAttribute
  'SetFileAttribute': {
    type: 'set_file_attribute',
    transform: (d) => ({ path: d.Path || '', attribute: d.Attribute || 'readonly', value: d.Value || 'true' }),
  },
  // Image manipulation actions
  'NewImage': {
    type: 'create_image',
    transform: (d) => ({ width: d.Width || 800, height: d.Height || 600, color: d.Color || '#ffffff', savePath: d.Path || '' }),
  },
  'ResizeImage': {
    type: 'resize_image',
    transform: (d) => ({ imagePath: d.Path || d.Source || '', width: d.Width || 0, height: d.Height || 0, savePath: d.Destination || '' }),
  },
  'DrawImage': {
    type: 'draw_shape',
    transform: (d) => ({ imagePath: d.Path || '', shape: 'rectangle', x: d.X || 0, y: d.Y || 0, width: d.Width || 100, height: d.Height || 100, color: d.Color || '#ff0000', savePath: d.Destination || '' }),
  },
  'GetImageSize': {
    type: 'get_image_size',
    transform: (d) => ({ imagePath: d.Path || '', widthVariable: d.WidthVariable || 'imgWidth', heightVariable: d.HeightVariable || 'imgHeight' }),
  },
}

// Actions that are macOS-only and will never work on Windows
const MACOS_ONLY_ACTIONS = new Set([
  'ExecuteAppleScript', 'ExecuteAutomatorWorkflow', 'ExecuteSwiftScript',
  'OSAScript', 'RunAutomatorAction', 'DoAppleScript',
  'SpeakTextUsingSystemVoice', 'SetSafariURL', 'RunShortcut',
  'ManipulateSafariWebPage', 'ScreenshotToClipboard',
  'ExecuteAppleScriptAction', 'ShowInFinder', 'ManipulateDock',
  'LaunchAgent', 'SetSystemPreference', 'ToggleStageManager',
  'ManipulateSpaces', 'SwitchDesktop', 'MissionControl',
  'AXUIElement', 'AccessibilityAction', 'SystemPreferences',
  'SafariControl', 'SetSafariFieldToText',
  'SetKeychainPasswordToText', 'SetVariableToKeychainPassword',
  'SetNetworkLocation', 'PlugIn',
])

/**
 * Parse a .kmmacros XML string and convert to KeyFlow macros.
 */
export function importKMMacros(xmlString: string): KMImportResult {
  const parser = new DOMParser()
  const doc = parser.parseFromString(xmlString, 'text/xml')
  const errors: string[] = []

  // Check for parse errors
  const parseError = doc.querySelector('parsererror')
  if (parseError) {
    return { macros: [], totalActions: 0, unsupportedCount: 0, errors: ['Invalid XML: ' + parseError.textContent] }
  }

  // KM plist structure: plist > dict > array (of macro groups) > dict (group) > array (macros) > dict (macro)
  // Or sometimes just plist > array > dict (macros directly)
  const macros: ImportedMacro[] = []
  let totalActions = 0
  let unsupportedCount = 0

  // Find all macro dicts — they have a key "MacroActionType" or "Actions" child
  const allDicts = doc.querySelectorAll('dict')

  for (const dict of allDicts) {
    const keys = dict.querySelectorAll(':scope > key')
    let hasActions = false
    let hasName = false

    for (const key of keys) {
      if (key.textContent === 'Actions') hasActions = true
      if (key.textContent === 'Name') hasName = true
    }

    if (hasActions && hasName) {
      // This is a macro dict
      const macroData = parsePlistDict(dict)
      const name = (macroData.Name as string) || 'Imported Macro'
      const warnings: string[] = []

      // Parse actions
      const actionsArr = macroData.Actions as Record<string, unknown>[] || []
      const actions = actionsArr.map((actionDict) => {
        totalActions++
        return convertKMAction(actionDict, warnings)
      })

      unsupportedCount += warnings.length

      // Parse triggers (basic mapping)
      const triggers: { type: string; config: Record<string, unknown> }[] = []
      const kmTriggers = macroData.Triggers as Record<string, unknown>[] || []
      for (const t of kmTriggers) {
        const triggerType = t.MacroTriggerType as string || ''
        if (triggerType.includes('HotKey') || triggerType.includes('KeyDown')) {
          triggers.push({ type: 'hotkey', config: { key: t.KeyCode || '', modifiers: [] } })
        } else if (triggerType.includes('TypedString')) {
          triggers.push({ type: 'typed_string', config: { string: t.SimulatedKeystrokes || '' } })
        } else if (triggerType.includes('Application')) {
          triggers.push({ type: 'app_focus', config: { appName: t.Application || '' } })
        }
      }

      macros.push({ name, triggers, actions, warnings })
    }
  }

  if (macros.length === 0) {
    errors.push('No macros found in the .kmmacros file')
  }

  return { macros, totalActions, unsupportedCount, errors }
}

function convertKMAction(
  actionDict: Record<string, unknown>,
  warnings: string[],
): MacroAction {
  const kmType = (actionDict.MacroActionType as string) || 'Unknown'

  const mapping = KM_ACTION_MAP[kmType]
  if (mapping) {
    return {
      id: uuid(),
      type: mapping.type,
      params: mapping.transform(actionDict),
    }
  }

  // Check if it's a known macOS-only action
  const isMacOS = MACOS_ONLY_ACTIONS.has(kmType)
  const message = isMacOS
    ? `macOS-only action not available on Windows`
    : `Unknown Keyboard Maestro action type`

  warnings.push(`${kmType}: ${message}`)

  return {
    id: uuid(),
    type: 'import_error',
    params: {
      originalType: kmType,
      originalSource: 'Keyboard Maestro',
      message,
    },
  }
}

/**
 * Simple plist dict parser — extracts key-value pairs from a <dict> element.
 * Handles: string, integer, real, true, false, array (of dicts), dict.
 */
function parsePlistDict(dictEl: Element): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  const children = Array.from(dictEl.children)

  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (child.tagName === 'key' && i + 1 < children.length) {
      const key = child.textContent || ''
      const valueEl = children[i + 1]
      result[key] = parsePlistValue(valueEl)
      i++ // skip value element
    }
  }

  return result
}

function parsePlistValue(el: Element): unknown {
  switch (el.tagName) {
    case 'string':
      return el.textContent || ''
    case 'integer':
      return parseInt(el.textContent || '0')
    case 'real':
      return parseFloat(el.textContent || '0')
    case 'true':
      return true
    case 'false':
      return false
    case 'dict':
      return parsePlistDict(el)
    case 'array': {
      const items: unknown[] = []
      for (const child of el.children) {
        items.push(parsePlistValue(child))
      }
      return items
    }
    case 'data':
      return el.textContent || ''
    case 'date':
      return el.textContent || ''
    default:
      return el.textContent || ''
  }
}
