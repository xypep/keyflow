// ─── Action Categories ───────────────────────────────────────

export type ActionCategory =
  | 'clipboard'
  | 'interface'
  | 'control_flow'
  | 'execute'
  | 'file'
  | 'system'
  | 'notification'
  | 'variable'
  | 'web'
  | 'text'
  | 'prompt'
  | 'image'
  | 'window'
  | 'media'
  | 'browser'
  | 'image_manip'
  | 'telegram'

// ─── Action Types (discriminated by 'type' field) ────────────

export type ActionType =
  // Clipboard (existing)
  | 'copy'
  | 'cut'
  | 'paste'
  | 'set_clipboard_text'
  | 'filter_clipboard'
  | 'named_clipboard_save'
  | 'named_clipboard_restore'
  // Clipboard (B4 new)
  | 'set_clipboard_to_image'
  | 'display_clipboard'
  | 'search_replace_clipboard'
  | 'set_clipboard_to_past'
  | 'remove_clipboard_flavors'
  | 'apply_style_to_clipboard'
  | 'set_clipboard_to_file_ref'
  // Interface / Input (existing)
  | 'type_keystroke'
  | 'type_text'
  | 'insert_text_by_pasting'
  | 'move_click_mouse'
  | 'press_button'
  | 'scroll_wheel'
  | 'pause'
  // Interface (B14 new)
  | 'type_modifiers'
  | 'simulate_hardware_key'
  // Control Flow (existing)
  | 'if_then_else'
  | 'repeat'
  | 'while_loop'
  | 'until_loop'
  | 'for_each'
  | 'try_catch'
  | 'execute_macro'
  | 'cancel_macro'
  | 'comment'
  | 'group'
  | 'switch_case'
  | 'pause_until'
  // Control Flow (B1 new)
  | 'break_from_loop'
  | 'continue_loop'
  | 'throw'
  | 'assert'
  | 'set_action_delay'
  | 'retry_this_loop'
  | 'execute_subroutine'
  | 'return_from_subroutine'
  | 'semaphore_lock'
  | 'semaphore_unlock'
  // File (existing)
  | 'open_file'
  | 'move_file'
  | 'copy_file'
  | 'trash_file'
  | 'delete_file'
  | 'create_folder'
  | 'read_file'
  | 'write_file'
  | 'get_file_attribute'
  // File (B5 new)
  | 'rename_file'
  | 'duplicate_file'
  | 'reveal_file'
  | 'create_unique_file'
  | 'set_file_attribute'
  | 'recursive_delete'
  // System (existing)
  | 'activate_app'
  | 'quit_app'
  | 'hide_app'
  | 'system_sleep'
  | 'set_volume'
  | 'set_brightness'
  // System (B6 new)
  | 'restart_computer'
  | 'shut_down_computer'
  | 'log_out'
  | 'start_screen_saver'
  | 'sleep_screen'
  | 'wake_screen'
  | 'toggle_mute'
  | 'set_audio_device'
  | 'set_dark_mode'
  | 'set_screen_resolution'
  | 'set_desktop_image'
  | 'play_sound'
  // System (B12 app extras)
  | 'activate_last_app'
  | 'activate_next_app'
  | 'quit_all_apps'
  | 'quit_other_apps'
  | 'hide_all_apps'
  | 'hide_other_apps'
  | 'show_all_apps'
  // Notification (existing)
  | 'system_notification'
  | 'alert'
  | 'beep'
  | 'speak_text'
  | 'log'
  // Variable (existing)
  | 'set_variable'
  | 'set_variable_calc'
  | 'search_replace'
  | 'filter_variable'
  | 'set_dictionary_value'
  // Variable (B3 new)
  | 'append_variable'
  | 'prepend_variable'
  | 'substring_variable'
  | 'set_json_value'
  | 'set_variables_from_json'
  | 'split_path'
  | 'random_variable'
  // Web (existing)
  | 'open_url'
  | 'get_url_from_browser'
  // Web (B8 new)
  | 'http_request'
  | 'search_the_web'
  // Text (existing)
  | 'display_text'
  // Text (B14 new)
  | 'highlight_location'
  // Execute (existing)
  | 'execute_shell_script'
  | 'execute_javascript'
  // Image / Screen / UI Automation (existing)
  | 'find_image_on_screen'
  | 'capture_screen'
  | 'ocr_screen_region'
  | 'click_ui_element'
  | 'select_menu_item'
  // Prompt (existing)
  | 'prompt_for_input'
  | 'prompt_with_list'
  // Prompt (B7 new)
  | 'prompt_for_file'
  | 'prompt_for_screen_rectangle'
  | 'custom_html_prompt'
  | 'display_progress'
  // Window Management (B2 new category)
  | 'manipulate_window'
  | 'bring_window_to_front'
  | 'select_window'
  | 'move_window'
  | 'resize_window'
  // Media (B9 new category)
  | 'media_play_pause'
  | 'media_next_track'
  | 'media_prev_track'
  | 'media_stop'
  // Browser Automation (B10 new category)
  | 'new_browser_tab'
  | 'next_browser_tab'
  | 'prev_browser_tab'
  | 'select_browser_tab'
  | 'set_browser_url'
  | 'get_browser_field'
  | 'set_browser_field'
  | 'set_browser_checkbox'
  | 'submit_browser_form'
  | 'click_browser_link'
  | 'focus_browser_field'
  | 'wait_for_browser_load'
  | 'execute_js_in_browser'
  // Image Manipulation (B11 new category)
  | 'create_image'
  | 'resize_image'
  | 'resize_image_to_fit'
  | 'crop_image'
  | 'rotate_image'
  | 'flip_image'
  | 'trim_image'
  | 'composite_image'
  | 'draw_shape'
  | 'get_image_size'
  | 'resize_canvas'
  // Macro Management (B13)
  | 'trigger_macro_by_name'
  | 'cancel_specific_macro'
  | 'cancel_all_macros'
  | 'cancel_other_macros'
  | 'enable_disable_macro'
  // Misc (B14)
  | 'clear_typed_string_buffer'
  | 'debugger_breakpoint'
  // Telegram
  | 'telegram_send_message'
  | 'telegram_read_messages'
  | 'telegram_send_photo'
  | 'telegram_send_file'
  | 'telegram_get_updates'
  | 'telegram_reply_to_message'
  // Neural Network
  | 'activate_neural_network'
  // Import error placeholder
  | 'import_error'

// ─── Param types per action ──────────────────────────────────

export interface CopyParams { /* no params */ }
export interface CutParams { /* no params */ }
export interface PasteParams { /* no params */ }

export interface SetClipboardTextParams {
  text: string
}

export type ClipboardFilter =
  | 'uppercase'
  | 'lowercase'
  | 'trim'
  | 'sort_lines'
  | 'reverse_lines'
  | 'remove_duplicate_lines'
  | 'url_encode'
  | 'url_decode'

export interface FilterClipboardParams {
  filter: ClipboardFilter
}

export interface NamedClipboardSaveParams {
  clipboardName: string
}

export interface NamedClipboardRestoreParams {
  clipboardName: string
}

export interface TypeKeystrokeParams {
  key: string
  modifiers: ('ctrl' | 'alt' | 'shift' | 'win')[]
}

export interface TypeTextParams {
  text: string
}

export interface InsertTextByPastingParams {
  text: string
}

export type MouseButton = 'left' | 'right' | 'middle'

export interface MoveClickMouseParams {
  x: number
  y: number
  button: MouseButton
  clickType: 'single' | 'double' | 'none'
  relative: boolean // relative to active window
}

export interface PressButtonParams {
  button: MouseButton
  action: 'down' | 'up'
}

export interface ScrollWheelParams {
  direction: 'up' | 'down'
  amount: number // lines
}

export interface PauseParams {
  duration: number // in milliseconds
}

// Control Flow param types

export type ConditionType =
  | 'variable_equals'
  | 'variable_contains'
  | 'variable_is_empty'
  | 'variable_not_empty'
  | 'clipboard_contains'
  | 'clipboard_equals'
  | 'window_title_contains'
  | 'app_is_running'
  | 'file_exists'
  | 'true'

export interface Condition {
  type: ConditionType
  value: string
  variable?: string // for variable-based conditions
}

export interface IfThenElseParams {
  condition: Condition
}

export interface RepeatParams {
  count: number
  variable?: string // optional loop counter variable name
}

export interface WhileLoopParams {
  condition: Condition
  maxIterations: number
}

export interface UntilLoopParams {
  condition: Condition
  maxIterations: number
}

export type ForEachSource = 'lines' | 'files_in_folder' | 'list_items'

export interface ForEachParams {
  source: ForEachSource
  value: string // the text to split into lines, or folder path, or comma-separated list
  variable: string // variable to hold current item
}

export interface TryCatchParams { /* no params — children = try block, elseActions = catch block */ }

export interface ExecuteMacroParams {
  macroName: string
}

export interface CancelMacroParams { /* no params */ }

export interface CommentParams {
  text: string
  color?: string
}

export interface GroupParams {
  name: string
  collapsed?: boolean
}

export interface SwitchCaseParams {
  variable: string
  cases: { value: string }[]
}

export interface PauseUntilParams {
  condition: Condition
  timeout: number // max wait in ms, 0 = forever
  checkInterval: number // how often to re-check in ms
}

// ─── Union of all param types ────────────────────────────────

export type ActionParams =
  | CopyParams
  | CutParams
  | PasteParams
  | SetClipboardTextParams
  | FilterClipboardParams
  | NamedClipboardSaveParams
  | NamedClipboardRestoreParams
  | TypeKeystrokeParams
  | TypeTextParams
  | InsertTextByPastingParams
  | MoveClickMouseParams
  | PressButtonParams
  | ScrollWheelParams
  | PauseParams

// ─── Action metadata (display info) ─────────────────────────

export interface ActionMeta {
  type: ActionType
  name: string
  category: ActionCategory
  description: string
  defaultParams: Record<string, unknown>
}

export const ACTION_REGISTRY: ActionMeta[] = [
  // ── Clipboard ──
  { type: 'copy', name: 'Copy', category: 'clipboard', description: 'Copy selection to clipboard (Ctrl+C)', defaultParams: {} },
  { type: 'cut', name: 'Cut', category: 'clipboard', description: 'Cut selection to clipboard (Ctrl+X)', defaultParams: {} },
  { type: 'paste', name: 'Paste', category: 'clipboard', description: 'Paste from clipboard (Ctrl+V)', defaultParams: {} },
  { type: 'set_clipboard_text', name: 'Set Clipboard to Text', category: 'clipboard', description: 'Set the system clipboard to specified text', defaultParams: { text: '' } },
  { type: 'filter_clipboard', name: 'Filter Clipboard', category: 'clipboard', description: 'Transform clipboard contents', defaultParams: { filter: 'uppercase' } },
  { type: 'named_clipboard_save', name: 'Save to Named Clipboard', category: 'clipboard', description: 'Save clipboard to a named slot', defaultParams: { clipboardName: '' } },
  { type: 'named_clipboard_restore', name: 'Restore Named Clipboard', category: 'clipboard', description: 'Restore clipboard from a named slot', defaultParams: { clipboardName: '' } },
  { type: 'set_clipboard_to_image', name: 'Set Clipboard to Image', category: 'clipboard', description: 'Copy an image file to the clipboard', defaultParams: { imagePath: '' } },
  { type: 'display_clipboard', name: 'Display Clipboard', category: 'clipboard', description: 'Show current clipboard contents in a popup', defaultParams: {} },
  { type: 'search_replace_clipboard', name: 'Search & Replace Clipboard', category: 'clipboard', description: 'Search and replace text in clipboard', defaultParams: { search: '', replace: '', regex: false } },
  { type: 'set_clipboard_to_past', name: 'Set Clipboard to Past', category: 'clipboard', description: 'Restore from clipboard history by index', defaultParams: { index: 0 } },
  { type: 'remove_clipboard_flavors', name: 'Remove Formatting', category: 'clipboard', description: 'Strip rich text formatting, keep plain text', defaultParams: {} },
  { type: 'apply_style_to_clipboard', name: 'Apply Style to Clipboard', category: 'clipboard', description: 'Apply font/size/color formatting to clipboard RTF', defaultParams: { fontName: '', fontSize: 0, bold: false, italic: false } },
  { type: 'set_clipboard_to_file_ref', name: 'Set Clipboard to File', category: 'clipboard', description: 'Put a file path on clipboard as a file drop', defaultParams: { path: '' } },

  // ── Interface / Input ──
  { type: 'type_keystroke', name: 'Type a Keystroke', category: 'interface', description: 'Simulate a keyboard shortcut', defaultParams: { key: '', modifiers: [] } },
  { type: 'type_text', name: 'Type Text', category: 'interface', description: 'Type text character by character', defaultParams: { text: '' } },
  { type: 'insert_text_by_pasting', name: 'Insert Text by Pasting', category: 'interface', description: 'Insert text via clipboard paste (faster)', defaultParams: { text: '' } },
  { type: 'move_click_mouse', name: 'Move and Click Mouse', category: 'interface', description: 'Move mouse to position and click', defaultParams: { x: 0, y: 0, button: 'left', clickType: 'single', relative: false } },
  { type: 'press_button', name: 'Press Mouse Button', category: 'interface', description: 'Press or release a mouse button', defaultParams: { button: 'left', action: 'down' } },
  { type: 'scroll_wheel', name: 'Scroll Wheel', category: 'interface', description: 'Scroll the mouse wheel', defaultParams: { direction: 'down', amount: 3 } },
  { type: 'pause', name: 'Pause', category: 'interface', description: 'Wait for a specified duration', defaultParams: { duration: 1000 } },
  { type: 'type_modifiers', name: 'Type Modifiers', category: 'interface', description: 'Hold modifier keys for a duration', defaultParams: { modifiers: [], duration: 500 } },
  { type: 'simulate_hardware_key', name: 'Simulate Hardware Key', category: 'interface', description: 'Send a low-level hardware scan code', defaultParams: { scanCode: 0, action: 'press' } },

  // ── Control Flow ──
  { type: 'if_then_else', name: 'If Then Else', category: 'control_flow', description: 'Conditional branching based on a condition', defaultParams: { condition: { type: 'true', value: '' } } },
  { type: 'repeat', name: 'Repeat', category: 'control_flow', description: 'Repeat actions N times', defaultParams: { count: 5, variable: '' } },
  { type: 'while_loop', name: 'While', category: 'control_flow', description: 'Repeat while condition is true', defaultParams: { condition: { type: 'true', value: '' }, maxIterations: 100 } },
  { type: 'until_loop', name: 'Until', category: 'control_flow', description: 'Repeat until condition becomes true', defaultParams: { condition: { type: 'true', value: '' }, maxIterations: 100 } },
  { type: 'for_each', name: 'For Each', category: 'control_flow', description: 'Iterate over lines, files, or list items', defaultParams: { source: 'lines', value: '', variable: 'item' } },
  { type: 'try_catch', name: 'Try / Catch', category: 'control_flow', description: 'Catch errors from actions', defaultParams: {} },
  { type: 'execute_macro', name: 'Execute Macro', category: 'control_flow', description: 'Run another macro by name (waits for completion)', defaultParams: { macroName: '' } },
  { type: 'cancel_macro', name: 'Cancel Macro', category: 'control_flow', description: 'Stop executing the current macro', defaultParams: {} },
  { type: 'comment', name: 'Comment', category: 'control_flow', description: 'A note that does nothing when executed', defaultParams: { text: '', color: '#c586c0' } },
  { type: 'group', name: 'Group', category: 'control_flow', description: 'Visual grouping of actions (collapsible)', defaultParams: { name: 'Action Group', collapsed: false } },
  { type: 'switch_case', name: 'Switch / Case', category: 'control_flow', description: 'Match a variable against multiple values', defaultParams: { variable: '', cases: [{ value: '' }] } },
  { type: 'pause_until', name: 'Pause Until', category: 'control_flow', description: 'Wait until a condition is met', defaultParams: { condition: { type: 'true', value: '' }, timeout: 30000, checkInterval: 500 } },
  { type: 'break_from_loop', name: 'Break', category: 'control_flow', description: 'Exit the current loop immediately', defaultParams: {} },
  { type: 'continue_loop', name: 'Continue', category: 'control_flow', description: 'Skip to the next loop iteration', defaultParams: {} },
  { type: 'throw', name: 'Throw Error', category: 'control_flow', description: 'Throw an error (caught by Try/Catch)', defaultParams: { message: '' } },
  { type: 'assert', name: 'Assert', category: 'control_flow', description: 'Test a condition, error if false', defaultParams: { condition: { type: 'true', value: '' }, message: 'Assertion failed' } },
  { type: 'set_action_delay', name: 'Set Action Delay', category: 'control_flow', description: 'Set delay between all subsequent actions', defaultParams: { delay: 0 } },
  { type: 'retry_this_loop', name: 'Retry Loop', category: 'control_flow', description: 'Restart the current loop iteration', defaultParams: {} },
  { type: 'execute_subroutine', name: 'Execute Subroutine', category: 'control_flow', description: 'Call a named subroutine macro', defaultParams: { macroName: '', parameter: '' } },
  { type: 'return_from_subroutine', name: 'Return from Subroutine', category: 'control_flow', description: 'Return a value from a subroutine', defaultParams: { value: '' } },
  { type: 'semaphore_lock', name: 'Semaphore Lock', category: 'control_flow', description: 'Acquire a named lock (blocks if held)', defaultParams: { name: '', timeout: 30000 } },
  { type: 'semaphore_unlock', name: 'Semaphore Unlock', category: 'control_flow', description: 'Release a named lock', defaultParams: { name: '' } },
  { type: 'trigger_macro_by_name', name: 'Trigger Macro', category: 'control_flow', description: 'Fire another macro (fire-and-forget)', defaultParams: { macroName: '' } },
  { type: 'cancel_specific_macro', name: 'Cancel Specific Macro', category: 'control_flow', description: 'Stop a running macro by name', defaultParams: { macroName: '' } },
  { type: 'cancel_all_macros', name: 'Cancel All Macros', category: 'control_flow', description: 'Stop all running macros', defaultParams: {} },
  { type: 'cancel_other_macros', name: 'Cancel Other Macros', category: 'control_flow', description: 'Stop all macros except this one', defaultParams: {} },
  { type: 'enable_disable_macro', name: 'Enable/Disable Macro', category: 'control_flow', description: 'Enable or disable a macro or group', defaultParams: { macroName: '', enabled: true } },
  { type: 'debugger_breakpoint', name: 'Breakpoint', category: 'control_flow', description: 'Pause here when debugging', defaultParams: {} },
  { type: 'clear_typed_string_buffer', name: 'Clear Typed String Buffer', category: 'control_flow', description: 'Reset the typed-string trigger buffer', defaultParams: {} },

  // ── File ──
  { type: 'open_file', name: 'Open File / Folder', category: 'file', description: 'Open a file or folder with default application', defaultParams: { path: '' } },
  { type: 'move_file', name: 'Move / Rename File', category: 'file', description: 'Move or rename a file or folder', defaultParams: { source: '', destination: '' } },
  { type: 'copy_file', name: 'Copy File', category: 'file', description: 'Copy a file or folder', defaultParams: { source: '', destination: '' } },
  { type: 'trash_file', name: 'Move to Trash', category: 'file', description: 'Move a file to the Recycle Bin', defaultParams: { path: '' } },
  { type: 'delete_file', name: 'Delete File', category: 'file', description: 'Permanently delete a file', defaultParams: { path: '' } },
  { type: 'create_folder', name: 'Create Folder', category: 'file', description: 'Create a new directory', defaultParams: { path: '' } },
  { type: 'read_file', name: 'Read File', category: 'file', description: 'Read file contents into a variable', defaultParams: { path: '', variable: 'fileContent' } },
  { type: 'write_file', name: 'Write to File', category: 'file', description: 'Write or append text to a file', defaultParams: { path: '', text: '', append: false } },
  { type: 'get_file_attribute', name: 'Get File Attribute', category: 'file', description: 'Get file size, date, or other attributes', defaultParams: { path: '', attribute: 'size', variable: 'fileAttr' } },
  { type: 'rename_file', name: 'Rename File', category: 'file', description: 'Rename a file without moving it', defaultParams: { path: '', newName: '' } },
  { type: 'duplicate_file', name: 'Duplicate File', category: 'file', description: 'Copy with auto-numbered suffix', defaultParams: { path: '' } },
  { type: 'reveal_file', name: 'Reveal in Explorer', category: 'file', description: 'Show file in Windows Explorer', defaultParams: { path: '' } },
  { type: 'create_unique_file', name: 'Create Unique File', category: 'file', description: 'Create file with auto-increment if exists', defaultParams: { path: '', content: '' } },
  { type: 'set_file_attribute', name: 'Set File Attribute', category: 'file', description: 'Set read-only, hidden, or timestamp', defaultParams: { path: '', attribute: 'readonly', value: 'true' } },
  { type: 'recursive_delete', name: 'Delete Folder Recursively', category: 'file', description: 'Delete a folder and all its contents', defaultParams: { path: '' } },

  // ── System ──
  { type: 'activate_app', name: 'Activate Application', category: 'system', description: 'Bring an application to the foreground', defaultParams: { appName: '' } },
  { type: 'quit_app', name: 'Quit Application', category: 'system', description: 'Close an application', defaultParams: { appName: '', force: false } },
  { type: 'hide_app', name: 'Hide / Show Application', category: 'system', description: 'Minimize or restore a window', defaultParams: { appName: '', action: 'minimize' } },
  { type: 'system_sleep', name: 'System Sleep', category: 'system', description: 'Put the system to sleep', defaultParams: { action: 'sleep' } },
  { type: 'set_volume', name: 'Set Volume', category: 'system', description: 'Set the system audio volume', defaultParams: { level: 50, action: 'set' } },
  { type: 'set_brightness', name: 'Set Brightness', category: 'system', description: 'Set the display brightness', defaultParams: { level: 50 } },
  { type: 'restart_computer', name: 'Restart Computer', category: 'system', description: 'Restart the computer', defaultParams: { force: false } },
  { type: 'shut_down_computer', name: 'Shut Down Computer', category: 'system', description: 'Shut down the computer', defaultParams: { force: false } },
  { type: 'log_out', name: 'Log Out', category: 'system', description: 'Log out the current user', defaultParams: {} },
  { type: 'start_screen_saver', name: 'Start Screen Saver', category: 'system', description: 'Activate the screen saver', defaultParams: {} },
  { type: 'sleep_screen', name: 'Sleep Screen', category: 'system', description: 'Turn off the display', defaultParams: {} },
  { type: 'wake_screen', name: 'Wake Screen', category: 'system', description: 'Turn on the display', defaultParams: {} },
  { type: 'toggle_mute', name: 'Toggle Mute', category: 'system', description: 'Toggle system audio mute', defaultParams: {} },
  { type: 'set_audio_device', name: 'Set Audio Device', category: 'system', description: 'Switch default audio input or output device', defaultParams: { deviceName: '', type: 'output' } },
  { type: 'set_dark_mode', name: 'Set Dark Mode', category: 'system', description: 'Toggle Windows dark/light mode', defaultParams: { enabled: true } },
  { type: 'set_screen_resolution', name: 'Set Screen Resolution', category: 'system', description: 'Change display resolution', defaultParams: { width: 1920, height: 1080 } },
  { type: 'set_desktop_image', name: 'Set Desktop Wallpaper', category: 'system', description: 'Change the desktop wallpaper', defaultParams: { path: '' } },
  { type: 'play_sound', name: 'Play Sound', category: 'system', description: 'Play a WAV sound file', defaultParams: { path: '', async: true } },
  { type: 'activate_last_app', name: 'Activate Last Application', category: 'system', description: 'Switch to the previous application (Alt+Tab)', defaultParams: {} },
  { type: 'activate_next_app', name: 'Activate Next Application', category: 'system', description: 'Cycle to the next application', defaultParams: {} },
  { type: 'quit_all_apps', name: 'Quit All Applications', category: 'system', description: 'Close all running applications', defaultParams: { exclude: '' } },
  { type: 'quit_other_apps', name: 'Quit Other Applications', category: 'system', description: 'Close all except current application', defaultParams: {} },
  { type: 'hide_all_apps', name: 'Minimize All Windows', category: 'system', description: 'Minimize all windows (Win+D)', defaultParams: {} },
  { type: 'hide_other_apps', name: 'Minimize Other Windows', category: 'system', description: 'Minimize all windows except current', defaultParams: {} },
  { type: 'show_all_apps', name: 'Restore All Windows', category: 'system', description: 'Restore all minimized windows', defaultParams: {} },

  // ── Notification ──
  { type: 'system_notification', name: 'System Notification', category: 'notification', description: 'Show a Windows toast notification', defaultParams: { title: 'KeyFlow', message: '' } },
  { type: 'alert', name: 'Alert Dialog', category: 'notification', description: 'Show an alert popup dialog', defaultParams: { title: 'Alert', message: '' } },
  { type: 'beep', name: 'Beep', category: 'notification', description: 'Play a system beep sound', defaultParams: { frequency: 750, duration: 300 } },
  { type: 'speak_text', name: 'Speak Text', category: 'notification', description: 'Read text aloud using text-to-speech', defaultParams: { text: '' } },
  { type: 'log', name: 'Log Message', category: 'notification', description: 'Write a message to the execution log', defaultParams: { message: '' } },

  // ── Variable ──
  { type: 'set_variable', name: 'Set Variable', category: 'variable', description: 'Set a variable to a text value', defaultParams: { variable: '', value: '' } },
  { type: 'set_variable_calc', name: 'Set Variable to Calculation', category: 'variable', description: 'Set a variable to a math expression result', defaultParams: { variable: '', expression: '' } },
  { type: 'search_replace', name: 'Search and Replace', category: 'variable', description: 'Search and replace text in a variable', defaultParams: { variable: '', search: '', replace: '', regex: false } },
  { type: 'filter_variable', name: 'Filter Variable', category: 'variable', description: 'Transform a variable value', defaultParams: { variable: '', filter: 'uppercase' } },
  { type: 'set_dictionary_value', name: 'Set Dictionary Value', category: 'variable', description: 'Set a nested key-value in a variable', defaultParams: { variable: '', key: '', value: '' } },
  { type: 'append_variable', name: 'Append to Variable', category: 'variable', description: 'Append text to an existing variable', defaultParams: { variable: '', text: '' } },
  { type: 'prepend_variable', name: 'Prepend to Variable', category: 'variable', description: 'Prepend text to an existing variable', defaultParams: { variable: '', text: '' } },
  { type: 'substring_variable', name: 'Substring of Variable', category: 'variable', description: 'Extract substring by index or regex', defaultParams: { variable: '', start: 0, length: -1, regex: '', targetVariable: '' } },
  { type: 'set_json_value', name: 'Set JSON Value', category: 'variable', description: 'Set a value at a JSON path in a variable', defaultParams: { variable: '', path: '', value: '' } },
  { type: 'set_variables_from_json', name: 'Set Variables from JSON', category: 'variable', description: 'Destructure JSON string into multiple variables', defaultParams: { variable: '', mappings: '' } },
  { type: 'split_path', name: 'Split Path', category: 'variable', description: 'Extract dir, filename, extension from a file path', defaultParams: { path: '', dirVariable: 'dir', nameVariable: 'filename', extVariable: 'ext' } },
  { type: 'random_variable', name: 'Random Value', category: 'variable', description: 'Generate a random number or UUID into a variable', defaultParams: { variable: 'randomValue', mode: 'integer', min: 1, max: 100 } },

  // ── Web ──
  { type: 'open_url', name: 'Open URL', category: 'web', description: 'Open a URL in the default browser', defaultParams: { url: '' } },
  { type: 'get_url_from_browser', name: 'Get URL from Browser', category: 'web', description: 'Read the current URL from the active browser tab', defaultParams: { variable: 'currentUrl' } },
  { type: 'http_request', name: 'HTTP Request', category: 'web', description: 'Send an HTTP GET/POST request and store response', defaultParams: { url: '', method: 'GET', headers: '', body: '', variable: 'response' } },
  { type: 'search_the_web', name: 'Search the Web', category: 'web', description: 'Open default browser with a search query', defaultParams: { query: '', engine: 'google' } },

  // ── Text ──
  { type: 'display_text', name: 'Display Text', category: 'text', description: 'Show text in an overlay window', defaultParams: { text: '', duration: 3000, fontSize: 24 } },
  { type: 'highlight_location', name: 'Highlight Location', category: 'text', description: 'Flash a visual highlight at screen coordinates', defaultParams: { x: 0, y: 0, width: 100, height: 100, duration: 1000, color: '#ff0000' } },

  // ── Execute ──
  { type: 'execute_shell_script', name: 'Execute Shell Script', category: 'execute', description: 'Run a PowerShell or CMD script', defaultParams: { script: '', shell: 'powershell', timeout: 30000, workingDirectory: '', variable: 'scriptOutput' } },
  { type: 'execute_javascript', name: 'Execute JavaScript', category: 'execute', description: 'Run JavaScript code with access to macro variables', defaultParams: { script: '', timeout: 10000, variable: 'jsResult' } },

  // ── Image / Screen / UI Automation ──
  { type: 'find_image_on_screen', name: 'Find Image on Screen', category: 'image', description: 'Find an image on screen and get its coordinates', defaultParams: { imagePath: '', threshold: 0.9, region: { x: 0, y: 0, width: 0, height: 0 }, clickResult: false, variable: 'imagePos' } },
  { type: 'capture_screen', name: 'Capture Screen', category: 'image', description: 'Capture a screenshot or screen region', defaultParams: { savePath: '', region: { x: 0, y: 0, width: 0, height: 0 }, monitor: 0 } },
  { type: 'ocr_screen_region', name: 'OCR Screen Region', category: 'image', description: 'Read text from a screen region using OCR', defaultParams: { region: { x: 0, y: 0, width: 0, height: 0 }, language: 'en', variable: 'ocrText' } },
  { type: 'click_ui_element', name: 'Click UI Element', category: 'image', description: 'Click a button or control by name using UI Automation', defaultParams: { elementName: '', elementType: 'button', appName: '' } },
  { type: 'select_menu_item', name: 'Select Menu Item', category: 'image', description: 'Select a menu item by path (e.g., File > Save)', defaultParams: { menuPath: '', appName: '' } },

  // ── Prompt ──
  { type: 'prompt_for_input', name: 'Prompt for User Input', category: 'prompt', description: 'Show a dialog to get text input from the user', defaultParams: { title: 'Input', message: 'Enter a value:', variable: 'userInput', defaultValue: '' } },
  { type: 'prompt_with_list', name: 'Prompt with List', category: 'prompt', description: 'Show a searchable list for user selection', defaultParams: { title: 'Select', items: '', variable: 'selectedItem' } },
  { type: 'prompt_for_file', name: 'Prompt for File', category: 'prompt', description: 'Show a file picker dialog', defaultParams: { title: 'Select File', filters: '', variable: 'selectedFile' } },
  { type: 'prompt_for_screen_rectangle', name: 'Prompt for Screen Region', category: 'prompt', description: 'Let user draw a screen region', defaultParams: { variable: 'screenRegion' } },
  { type: 'custom_html_prompt', name: 'Custom HTML Prompt', category: 'prompt', description: 'Show a custom HTML form dialog', defaultParams: { html: '', width: 400, height: 300, variable: 'formData' } },
  { type: 'display_progress', name: 'Display Progress', category: 'prompt', description: 'Show, update, or hide a progress bar', defaultParams: { action: 'show', title: 'Progress', value: 0, max: 100, message: '' } },

  // ── Window Management ──
  { type: 'manipulate_window', name: 'Manipulate Window', category: 'window', description: 'Move, resize, minimize, maximize, or close a window', defaultParams: { title: '', action: 'maximize' } },
  { type: 'bring_window_to_front', name: 'Bring Window to Front', category: 'window', description: 'Bring a window to the foreground by title', defaultParams: { title: '' } },
  { type: 'select_window', name: 'Select Window', category: 'window', description: 'Focus a window by title pattern', defaultParams: { title: '', matchType: 'contains' } },
  { type: 'move_window', name: 'Move Window', category: 'window', description: 'Move a window to specific coordinates', defaultParams: { title: '', x: 0, y: 0 } },
  { type: 'resize_window', name: 'Resize Window', category: 'window', description: 'Set a window width and height', defaultParams: { title: '', width: 800, height: 600 } },

  // ── Media ──
  { type: 'media_play_pause', name: 'Play / Pause', category: 'media', description: 'Toggle media playback', defaultParams: {} },
  { type: 'media_next_track', name: 'Next Track', category: 'media', description: 'Skip to the next track', defaultParams: {} },
  { type: 'media_prev_track', name: 'Previous Track', category: 'media', description: 'Go to the previous track', defaultParams: {} },
  { type: 'media_stop', name: 'Stop', category: 'media', description: 'Stop media playback', defaultParams: {} },

  // ── Browser Automation ──
  { type: 'new_browser_tab', name: 'New Browser Tab', category: 'browser', description: 'Open a new tab in the active browser', defaultParams: { url: '' } },
  { type: 'next_browser_tab', name: 'Next Browser Tab', category: 'browser', description: 'Switch to the next browser tab', defaultParams: {} },
  { type: 'prev_browser_tab', name: 'Previous Browser Tab', category: 'browser', description: 'Switch to the previous browser tab', defaultParams: {} },
  { type: 'select_browser_tab', name: 'Select Browser Tab', category: 'browser', description: 'Select a tab by index or title', defaultParams: { index: -1, title: '' } },
  { type: 'set_browser_url', name: 'Set Browser URL', category: 'browser', description: 'Navigate to a URL in the active tab', defaultParams: { url: '' } },
  { type: 'get_browser_field', name: 'Get Browser Field', category: 'browser', description: 'Read a form field value into a variable', defaultParams: { selector: '', variable: 'fieldValue' } },
  { type: 'set_browser_field', name: 'Set Browser Field', category: 'browser', description: 'Set a form field value', defaultParams: { selector: '', value: '' } },
  { type: 'set_browser_checkbox', name: 'Set Browser Checkbox', category: 'browser', description: 'Check or uncheck a checkbox', defaultParams: { selector: '', checked: true } },
  { type: 'submit_browser_form', name: 'Submit Browser Form', category: 'browser', description: 'Submit the active form', defaultParams: { selector: '' } },
  { type: 'click_browser_link', name: 'Click Browser Link', category: 'browser', description: 'Click a link by text or selector', defaultParams: { text: '', selector: '' } },
  { type: 'focus_browser_field', name: 'Focus Browser Field', category: 'browser', description: 'Focus a form field', defaultParams: { selector: '' } },
  { type: 'wait_for_browser_load', name: 'Wait for Page Load', category: 'browser', description: 'Wait until the page finishes loading', defaultParams: { timeout: 30000 } },
  { type: 'execute_js_in_browser', name: 'Execute JS in Browser', category: 'browser', description: 'Run JavaScript in the browser via CDP', defaultParams: { script: '', variable: 'jsResult' } },

  // ── Image Manipulation ──
  { type: 'create_image', name: 'Create Image', category: 'image_manip', description: 'Create a blank image', defaultParams: { width: 800, height: 600, color: '#ffffff', savePath: '' } },
  { type: 'resize_image', name: 'Resize Image', category: 'image_manip', description: 'Scale an image to new dimensions', defaultParams: { path: '', width: 0, height: 0, savePath: '' } },
  { type: 'resize_image_to_fit', name: 'Resize Image to Fit', category: 'image_manip', description: 'Scale maintaining aspect ratio', defaultParams: { path: '', maxWidth: 0, maxHeight: 0, savePath: '' } },
  { type: 'crop_image', name: 'Crop Image', category: 'image_manip', description: 'Crop to a region', defaultParams: { path: '', x: 0, y: 0, width: 0, height: 0, savePath: '' } },
  { type: 'rotate_image', name: 'Rotate Image', category: 'image_manip', description: 'Rotate by degrees', defaultParams: { path: '', degrees: 90, savePath: '' } },
  { type: 'flip_image', name: 'Flip Image', category: 'image_manip', description: 'Flip horizontally or vertically', defaultParams: { path: '', direction: 'horizontal', savePath: '' } },
  { type: 'trim_image', name: 'Trim Image', category: 'image_manip', description: 'Auto-trim uniform borders', defaultParams: { path: '', savePath: '' } },
  { type: 'composite_image', name: 'Composite Image', category: 'image_manip', description: 'Overlay one image onto another', defaultParams: { basePath: '', overlayPath: '', x: 0, y: 0, savePath: '' } },
  { type: 'draw_shape', name: 'Draw Shape', category: 'image_manip', description: 'Draw a shape onto an image', defaultParams: { path: '', shape: 'rectangle', x: 0, y: 0, width: 100, height: 100, color: '#ff0000', savePath: '' } },
  { type: 'get_image_size', name: 'Get Image Size', category: 'image_manip', description: 'Get width and height of an image', defaultParams: { path: '', widthVariable: 'imgWidth', heightVariable: 'imgHeight' } },
  { type: 'resize_canvas', name: 'Resize Canvas', category: 'image_manip', description: 'Change canvas size without scaling', defaultParams: { path: '', width: 0, height: 0, anchor: 'center', fillColor: '#ffffff', savePath: '' } },

  // ── Telegram ──
  { type: 'telegram_send_message', name: 'Send Telegram Message', category: 'telegram', description: 'Send a text message to a Telegram chat', defaultParams: { chatId: '', text: '', parseMode: 'HTML', disableNotification: false } },
  { type: 'telegram_read_messages', name: 'Read Telegram Messages', category: 'telegram', description: 'Get recent messages from a chat and store in a variable', defaultParams: { chatId: '', limit: 10, variable: 'telegramMessages' } },
  { type: 'telegram_send_photo', name: 'Send Telegram Photo', category: 'telegram', description: 'Send a photo to a Telegram chat', defaultParams: { chatId: '', photoPath: '', caption: '' } },
  { type: 'telegram_send_file', name: 'Send Telegram File', category: 'telegram', description: 'Send a document/file to a Telegram chat', defaultParams: { chatId: '', filePath: '', caption: '' } },
  { type: 'telegram_get_updates', name: 'Get Telegram Updates', category: 'telegram', description: 'Fetch new incoming messages (bot updates) into a variable', defaultParams: { limit: 10, timeout: 0, variable: 'telegramUpdates' } },
  { type: 'telegram_reply_to_message', name: 'Reply to Telegram Message', category: 'telegram', description: 'Reply to a specific message in a chat', defaultParams: { chatId: '', messageId: '', text: '', parseMode: 'HTML' } },

  // ── Virtual Desktop ──


  // Import error placeholder (not user-selectable, created by importers)
  { type: 'import_error', name: 'Unsupported Action', category: 'control_flow', description: 'Placeholder for an unsupported imported action', defaultParams: { originalType: '', originalSource: '', message: '' } },
  // Neural Network
  { type: 'activate_neural_network', name: 'Activate Neural Network', category: 'execute', description: 'Enables the NN Neural Network agent editor in Graph view', defaultParams: {} },
]

// ─── Helpers ─────────────────────────────────────────────────

export function getActionMeta(type: ActionType): ActionMeta | undefined {
  return ACTION_REGISTRY.find((a) => a.type === type)
}

export function getActionsByCategory(category: ActionCategory): ActionMeta[] {
  return ACTION_REGISTRY.filter((a) => a.category === category)
}

// Keyboard Maestro-flavoured action colours: saturated, mid-luminance bases
// that read well as glossy gradient tile headers with white text.
const CATEGORY_COLORS: Record<ActionCategory, string> = {
  clipboard: '#2BA9BE',    // teal
  interface: '#3E86C9',    // blue
  control_flow: '#549C4C', // green
  execute: '#C7912E',      // ochre / gold
  file: '#D9772E',         // orange
  system: '#5887B0',       // steel blue
  notification: '#D7A12C', // amber
  variable: '#79A23F',     // olive green
  web: '#2E9E80',          // sea green
  text: '#7C8A9C',         // slate
  prompt: '#9460C4',       // violet
  image: '#D96A4A',        // coral
  window: '#4596CE',       // sky
  media: '#CE5C97',        // magenta-pink
  browser: '#469A5E',      // green
  image_manip: '#C58A2E',  // amber-brown
  telegram: '#2FA0D6',     // telegram blue
}

export function getCategoryColor(category: ActionCategory): string {
  return CATEGORY_COLORS[category] || '#8A8A90'
}

// ─── Colour utilities (for glossy KM action tiles) ───────────

/** Lighten (positive) or darken (negative) a hex colour by a percentage (0–100). */
export function shade(hex: string, percent: number): string {
  const n = hex.replace('#', '')
  const full = n.length === 3 ? n.split('').map((c) => c + c).join('') : n
  const num = parseInt(full, 16)
  const amt = Math.round(2.55 * percent)
  const clamp = (v: number) => Math.max(0, Math.min(255, v))
  const r = clamp((num >> 16) + amt)
  const g = clamp(((num >> 8) & 0xff) + amt)
  const b = clamp((num & 0xff) + amt)
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)
}

/** Pick black or white text for best contrast on a given background colour. */
export function idealTextColor(hex: string): string {
  const n = hex.replace('#', '')
  const full = n.length === 3 ? n.split('').map((c) => c + c).join('') : n
  const num = parseInt(full, 16)
  const r = (num >> 16) & 0xff
  const g = (num >> 8) & 0xff
  const b = num & 0xff
  // Perceived luminance (sRGB)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.62 ? '#1a1a1a' : '#ffffff'
}

/** Glossy vertical gradient used for KM action tile headers. */
export function tileGradient(base: string): string {
  return `linear-gradient(180deg, ${shade(base, 12)} 0%, ${base} 52%, ${shade(base, -7)} 100%)`
}

export function getCategoryLabel(category: ActionCategory): string {
  switch (category) {
    case 'clipboard': return 'Clipboard'
    case 'interface': return 'Interface Control'
    case 'control_flow': return 'Control Flow'
    case 'execute': return 'Execute'
    case 'file': return 'File'
    case 'system': return 'System'
    case 'notification': return 'Notification'
    case 'variable': return 'Variable'
    case 'web': return 'Web'
    case 'text': return 'Text'
    case 'prompt': return 'Prompt'
    case 'image': return 'Image / Screen'
    case 'window': return 'Window'
    case 'media': return 'Media'
    case 'browser': return 'Browser'
    case 'image_manip': return 'Image Manipulation'
    case 'telegram': return 'Telegram'
  }
}

const CATEGORY_ICONS: Record<ActionCategory, string> = {
  clipboard: '📋',
  interface: '⌨',
  control_flow: '⤵',
  execute: '▶',
  file: '📁',
  system: '⚙',
  notification: '🔔',
  variable: '$',
  web: '🌐',
  text: 'T',
  prompt: '?',
  image: '🖼',
  window: '⬜',
  media: '♪',
  browser: '⊕',
  image_manip: '✂',
  telegram: '✈',
}

export function getCategoryIcon(category: ActionCategory): string {
  return CATEGORY_ICONS[category] || '•'
}
