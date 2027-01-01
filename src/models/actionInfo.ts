import type { IconName } from '../components/ui/Icon'
import type { MacroAction } from '../store/macroStore'
import { getActionMeta, type ActionCategory, type ActionType, type Condition } from './action'

/** How categories are named and drawn. Their colours are CSS variables, `--cat-<category>`. */
export const CATEGORY_LABELS: Record<ActionCategory, string> = {
  clipboard: 'Clipboard',
  interface: 'Interface Control',
  control_flow: 'Control Flow',
  execute: 'Execute',
  file: 'File',
  system: 'System',
  notification: 'Notification',
  variable: 'Variable',
  web: 'Web',
  text: 'Text',
  prompt: 'Prompt',
  image: 'Image / Screen',
  window: 'Window',
  media: 'Media',
  browser: 'Browser',
  image_manip: 'Image Manipulation',
  telegram: 'Telegram',
}

export const CATEGORIES = Object.keys(CATEGORY_LABELS) as ActionCategory[]

const ICONS: Record<ActionCategory, IconName> = {
  clipboard: 'clipboard', interface: 'keyboard', control_flow: 'branch', execute: 'terminal', file: 'folder',
  system: 'cpu', notification: 'bell', variable: 'variable', web: 'globe', text: 'type', prompt: 'prompt',
  image: 'image', window: 'window', media: 'music', browser: 'compass', image_manip: 'crop', telegram: 'send',
}

export const categoryIcon = (category: ActionCategory): IconName => ICONS[category]

export const actionName = (type: string): string => getActionMeta(type as ActionType)?.name ?? type

export const actionCategory = (type: string): ActionCategory => getActionMeta(type as ActionType)?.category ?? 'control_flow'

export type Slot = 'children' | 'thenActions' | 'elseActions'

const ONE_LANE: [Slot, string][] = [['children', 'Do']]
const LANES: Record<string, [Slot, string][]> = {
  if_then_else: [['thenActions', 'Then'], ['elseActions', 'Else']],
  try_catch: [['thenActions', 'Try'], ['elseActions', 'Catch']],
  repeat: ONE_LANE,
  while_loop: ONE_LANE,
  until_loop: ONE_LANE,
  for_each: ONE_LANE,
  group: ONE_LANE,
  switch_case: ONE_LANE,
}

/** The blocks of actions inside of an action, with their names. Empty for most. */
export const lanesOf = (type: string): [Slot, string][] => LANES[type] ?? []

/** All actions in the order they are shown, the inner ones after their container */
export function flattenActions(actions: MacroAction[]): MacroAction[] {
  return actions.flatMap((a) => [a, ...[a.children, a.thenActions, a.elseActions].flatMap((inner) => flattenActions(inner ?? []))])
}

export function describeCondition(condition: unknown): string {
  const { type, variable = '?', value = '' } = (condition ?? {}) as Partial<Condition>
  switch (type) {
    case 'variable_equals': return `${variable} = "${value}"`
    case 'variable_contains': return `${variable} contains "${value}"`
    case 'variable_is_empty': return `${variable} is empty`
    case 'variable_not_empty': return `${variable} is not empty`
    case 'clipboard_contains': return `clipboard contains "${value}"`
    case 'clipboard_equals': return `clipboard = "${value}"`
    case 'window_title_contains': return `window title contains "${value}"`
    case 'app_is_running': return `${value || '?'} is running`
    case 'file_exists': return `${value || '?'} exists`
    case 'true': return 'always'
    default: return ''
  }
}

/** What an action does, in a few words. Empty if its name says it all. */
export function describeAction(action: MacroAction): string {
  switch (action.type) {
    case 'set_clipboard_text': {
      const text = (action.params.text as string) || ''
      return text ? `"${text.length > 40 ? text.slice(0, 40) + '…' : text}"` : '(empty)'
    }
    case 'filter_clipboard':
      return (action.params.filter as string) || 'uppercase'
    case 'type_keystroke': {
      const mods = (action.params.modifiers as string[]) || []
      const key = (action.params.key as string) || '?'
      return mods.length ? `${mods.join('+')}+${key}` : key
    }
    case 'type_text':
    case 'insert_text_by_pasting': {
      const text = (action.params.text as string) || ''
      return text ? `"${text.length > 30 ? text.slice(0, 30) + '…' : text}"` : '(empty)'
    }
    case 'move_click_mouse':
      return `(${action.params.x}, ${action.params.y}) ${action.params.button} ${action.params.clickType}`
    case 'pause': {
      const ms = (action.params.duration as number) || 0
      return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`
    }
    case 'named_clipboard_save':
    case 'named_clipboard_restore':
      return (action.params.clipboardName as string) || '(unnamed)'
    // Control flow summaries
    case 'if_then_else':
      return describeCondition(action.params.condition)
    case 'repeat':
      return `${action.params.count || 5}x`
    case 'while_loop':
    case 'until_loop':
      return describeCondition(action.params.condition)
    case 'for_each':
      return `${action.params.source} → ${action.params.variable || 'item'}`
    case 'comment':
      return (action.params.text as string) || ''
    case 'group':
      return (action.params.name as string) || 'Group'
    case 'execute_macro':
      return (action.params.macroName as string) || '(none)'
    case 'switch_case':
      return `on ${action.params.variable || '?'}`
    // File summaries
    case 'open_file':
    case 'trash_file':
    case 'delete_file':
    case 'create_folder': {
      const p = (action.params.path as string) || ''
      return p.length > 40 ? '…' + p.slice(-37) : p || '(no path)'
    }
    case 'move_file':
    case 'copy_file': {
      const s = (action.params.source as string) || '?'
      const d = (action.params.destination as string) || '?'
      return `${s.split('\\').pop()} → ${d.split('\\').pop()}`
    }
    case 'read_file':
      return `→ ${action.params.variable || 'fileContent'}`
    case 'write_file':
      return action.params.append ? 'append' : 'overwrite'
    case 'get_file_attribute':
      return `${action.params.attribute} → ${action.params.variable || 'fileAttr'}`
    // System summaries
    case 'activate_app':
    case 'quit_app':
      return (action.params.appName as string) || ''
    case 'hide_app':
      return `${action.params.action || 'minimize'} ${action.params.appName || ''}`
    case 'system_sleep':
      return (action.params.action as string) || 'sleep'
    case 'set_volume':
      return `${action.params.action || 'set'} ${action.params.level || 50}%`
    case 'set_brightness':
      return `${action.params.level || 50}%`
    // Notification summaries
    case 'system_notification':
    case 'alert':
      return (action.params.title as string) || ''
    case 'beep':
      return `${action.params.frequency || 750}Hz`
    case 'speak_text': {
      const t = (action.params.text as string) || ''
      return t.length > 30 ? t.slice(0, 30) + '…' : t
    }
    case 'log':
      return (action.params.message as string) || ''
    // Variable summaries
    case 'set_variable':
      return `${action.params.variable || '?'} = "${action.params.value || ''}"`
    case 'set_variable_calc':
      return `${action.params.variable || '?'} = ${action.params.expression || '?'}`
    case 'search_replace':
      return `${action.params.variable}: "${action.params.search}" → "${action.params.replace}"`
    case 'filter_variable':
      return `${action.params.variable}: ${action.params.filter}`
    case 'set_dictionary_value':
      return `${action.params.variable}.${action.params.key} = "${action.params.value}"`
    // Web summaries
    case 'open_url': {
      const url = (action.params.url as string) || ''
      return url.length > 40 ? url.slice(0, 40) + '…' : url || '(no URL)'
    }
    case 'get_url_from_browser':
      return `→ ${action.params.variable || 'currentUrl'}`
    // Text summary
    case 'display_text': {
      const txt = (action.params.text as string) || ''
      return txt.length > 30 ? txt.slice(0, 30) + '…' : txt || '(empty)'
    }
    // Execute summaries
    case 'execute_shell_script': {
      const shell = (action.params.shell as string) || 'powershell'
      const script = (action.params.script as string) || ''
      const firstLine = script.split('\n')[0] || ''
      return `[${shell}] ${firstLine.length > 30 ? firstLine.slice(0, 30) + '…' : firstLine}`
    }
    case 'execute_javascript': {
      const script = (action.params.script as string) || ''
      const firstLine = script.split('\n')[0] || ''
      return firstLine.length > 35 ? firstLine.slice(0, 35) + '…' : firstLine
    }
    // Image / Screen summaries
    case 'find_image_on_screen': {
      const img = (action.params.imagePath as string) || ''
      const name = img.split('\\').pop() || img.split('/').pop() || '(no image)'
      return name.length > 30 ? '…' + name.slice(-27) : name
    }
    case 'capture_screen': {
      const sp = (action.params.savePath as string) || ''
      return sp ? sp.split('\\').pop() || sp : '(no path)'
    }
    case 'ocr_screen_region':
      return `→ ${action.params.variable || 'ocrText'}`
    case 'click_ui_element':
      return `"${action.params.elementName || '?'}" (${action.params.elementType || 'button'})`
    case 'select_menu_item':
      return (action.params.menuPath as string) || ''
    // Prompt summaries
    case 'approval': {
      const seconds = Number(action.params.timeoutSeconds ?? 0)
      return `${action.params.message || action.params.title || 'Approve?'}${seconds > 0 ? ` (${seconds} s)` : ''}`
    }
    case 'prompt_for_input':
      return `→ ${action.params.variable || 'userInput'}`
    case 'prompt_with_list':
      return `→ ${action.params.variable || 'selectedItem'}`
    case 'import_error':
      return `[${action.params.originalSource}] ${action.params.originalType}: ${action.params.message}`
    // B1: Control Flow gaps
    case 'break_from_loop': return 'exit loop'
    case 'continue_loop': return 'next iteration'
    case 'retry_this_loop': return 'restart iteration'
    case 'throw': return (action.params.message as string) || 'error'
    case 'assert': return (action.params.message as string) || 'assertion'
    case 'set_action_delay': return `${action.params.delay || 0}ms`
    case 'execute_subroutine': return (action.params.subroutineName as string) || '(none)'
    case 'return_from_subroutine': return (action.params.returnValue as string) || ''
    case 'semaphore_lock':
    case 'semaphore_unlock':
      return (action.params.semaphoreName as string) || 'default'
    // B2: Window Management
    case 'manipulate_window':
      return `${action.params.operation || 'maximize'} "${action.params.windowTitle || '?'}"`
    case 'bring_window_to_front':
    case 'select_window':
      return (action.params.windowTitle as string) || '(any)'
    case 'move_window':
      return `"${action.params.windowTitle || '?'}" to (${action.params.x}, ${action.params.y})`
    case 'resize_window':
      return `"${action.params.windowTitle || '?'}" ${action.params.width}x${action.params.height}`
    // B3: Variable Extensions
    case 'append_variable':
    case 'prepend_variable':
      return `${action.params.variable || '?'} += "${action.params.text || ''}"`
    case 'substring_variable':
      return `${action.params.variable || '?'}[${action.params.start || 0}:${action.params.length || ''}]`
    case 'set_json_value':
      return `${action.params.variable || '?'}.${action.params.path || '?'} = "${action.params.value || ''}"`
    case 'set_variables_from_json':
      return `from ${action.params.sourceVariable || '?'}`
    case 'split_path': {
      const p = (action.params.path as string) || ''
      return p.length > 30 ? '…' + p.slice(-27) : p || '(no path)'
    }
    // B4: Clipboard Extensions
    case 'search_replace_clipboard':
      return `"${action.params.search || ''}" → "${action.params.replace || ''}"`
    case 'remove_clipboard_flavors': return 'strip formatting'
    case 'display_clipboard': return 'show contents'
    case 'set_clipboard_to_past': return `history[${action.params.index || 0}]`
    case 'set_clipboard_to_image': {
      const img = (action.params.imagePath as string) || ''
      return img.split('\\').pop() || img.split('/').pop() || '(no image)'
    }
    // B5: File Extensions
    case 'rename_file':
      return `→ ${action.params.newName || '?'}`
    case 'duplicate_file': {
      const fp = (action.params.path as string) || ''
      return fp.split('\\').pop() || fp.split('/').pop() || '(no file)'
    }
    case 'reveal_file':
    case 'recursive_delete':
    case 'create_unique_file': {
      const fp2 = (action.params.path as string) || ''
      return fp2.length > 35 ? '…' + fp2.slice(-32) : fp2 || '(no path)'
    }
    case 'set_file_attribute':
      return `${action.params.attribute || '?'} = ${action.params.value || '?'}`
    // B6: System Extensions
    case 'restart_computer': return 'restart now'
    case 'shut_down_computer': return 'shut down now'
    case 'log_out': return 'log out'
    case 'toggle_mute': return 'toggle mute'
    case 'start_screen_saver': return 'activate'
    case 'sleep_screen': return 'display off'
    case 'wake_screen': return 'display on'
    case 'set_dark_mode': return action.params.enabled ? 'dark mode' : 'light mode'
    case 'set_desktop_image': {
      const wp = (action.params.path as string) || ''
      return wp.split('\\').pop() || wp.split('/').pop() || '(no image)'
    }
    case 'play_sound': {
      const sp = (action.params.path as string) || ''
      return sp.split('\\').pop() || sp.split('/').pop() || '(no file)'
    }
    case 'set_screen_resolution':
      return `${action.params.width || '?'}x${action.params.height || '?'}`
    case 'set_audio_device': return (action.params.deviceName as string) || '(default)'
    case 'activate_last_app': return 'Alt+Tab'
    case 'activate_next_app': return 'next app'
    case 'hide_all_apps': return 'Win+D'
    case 'show_all_apps': return 'restore all'
    case 'quit_all_apps': return 'close all'
    case 'quit_other_apps': return 'close others'
    case 'hide_other_apps': return 'minimize others'
    // B7: Prompt Extensions
    case 'prompt_for_file':
      return `→ ${action.params.variable || 'selectedFile'}`
    case 'prompt_for_screen_rectangle':
      return `→ ${action.params.variable || 'screenRect'}`
    case 'custom_html_prompt':
      return `→ ${action.params.variable || 'htmlResult'}`
    case 'display_progress':
      return `${action.params.operation || 'show'} ${action.params.progress || 0}%`
    // B8: Web/HTTP
    case 'http_request': {
      const url = (action.params.url as string) || ''
      return `${action.params.method || 'GET'} ${url.length > 30 ? url.slice(0, 30) + '…' : url}`
    }
    case 'ask_ai': {
      const question = (action.params.prompt as string) || '(no question)'
      return `${action.params.model || 'no model'}: ${question.length > 40 ? question.slice(0, 40) + '…' : question} → ${action.params.variable || 'aiAnswer'}`
    }
    case 'search_the_web':
      return `${action.params.engine || 'google'}: "${action.params.query || ''}"`
    // B9: Media Keys
    case 'media_play_pause': return 'play/pause'
    case 'media_next_track': return 'next track'
    case 'media_prev_track': return 'prev track'
    case 'media_stop': return 'stop'
    // B10: Browser Automation
    case 'new_browser_tab': return (action.params.url as string) || 'new tab'
    case 'next_browser_tab': return 'next tab'
    case 'prev_browser_tab': return 'prev tab'
    case 'select_browser_tab': return `tab ${action.params.tabIndex ?? action.params.tabTitle ?? '?'}`
    case 'set_browser_url': return (action.params.url as string) || ''
    case 'get_browser_field': return `${action.params.fieldName || '?'} → ${action.params.variable || '?'}`
    case 'set_browser_field': return `${action.params.fieldName || '?'} = "${action.params.value || ''}"`
    case 'set_browser_checkbox': return `${action.params.fieldName || '?'} = ${action.params.checked ? 'on' : 'off'}`
    case 'submit_browser_form': return 'submit'
    case 'click_browser_link': return (action.params.linkText as string) || '(link)'
    case 'focus_browser_field': return (action.params.fieldName as string) || '?'
    case 'wait_for_browser_load': return `timeout ${action.params.timeout || 30000}ms`
    case 'execute_js_in_browser': {
      const js = (action.params.script as string) || ''
      return js.length > 35 ? js.slice(0, 35) + '…' : js
    }
    // B11: Image Manipulation
    case 'create_image': return `${action.params.width || 0}x${action.params.height || 0}`
    case 'resize_image':
    case 'resize_image_to_fit':
      return `${action.params.width || '?'}x${action.params.height || '?'}`
    case 'crop_image':
      return `(${action.params.x},${action.params.y}) ${action.params.width}x${action.params.height}`
    case 'rotate_image': return `${action.params.degrees || 90}deg`
    case 'flip_image': return (action.params.direction as string) || 'horizontal'
    case 'trim_image': return 'auto-trim borders'
    case 'composite_image': return `overlay at (${action.params.x},${action.params.y})`
    case 'draw_shape': return `${action.params.shape || 'rectangle'}`
    case 'get_image_size': return `→ ${action.params.widthVariable || 'w'}, ${action.params.heightVariable || 'h'}`
    case 'resize_canvas': return `${action.params.width || '?'}x${action.params.height || '?'}`
    // B13: Macro Management
    case 'trigger_macro_by_name': return (action.params.macroName as string) || '(none)'
    case 'cancel_specific_macro': return (action.params.macroName as string) || '(none)'
    case 'cancel_all_macros': return 'stop all'
    case 'cancel_other_macros': return 'stop others'
    case 'enable_disable_macro':
      return `${action.params.enabled ? 'enable' : 'disable'} "${action.params.macroName || '?'}"`
    // B14: Misc
    case 'type_modifiers': return `${((action.params.modifiers as string[]) || []).join('+')} for ${action.params.duration || 100}ms`
    case 'simulate_hardware_key': return `scan code ${action.params.scanCode || 0}`
    case 'highlight_location': return `(${action.params.x}, ${action.params.y})`
    case 'clear_typed_string_buffer': return 'reset buffer'
    case 'debugger_breakpoint': return 'pause here'
    case 'apply_style_to_clipboard': return 'apply RTF style'
    case 'set_clipboard_to_file_ref': {
      const fp3 = (action.params.path as string) || ''
      return fp3.split('\\').pop() || fp3.split('/').pop() || '(no file)'
    }
    // Telegram
    case 'telegram_send_message': {
      const txt = (action.params.text as string) || ''
      return `→ ${action.params.chatId || '?'}: "${txt.length > 25 ? txt.slice(0, 25) + '…' : txt}"`
    }
    case 'telegram_read_messages':
      return `${action.params.chatId || '?'} → ${action.params.variable || 'telegramMessages'}`
    case 'telegram_send_photo':
      return `→ ${action.params.chatId || '?'}`
    case 'telegram_send_file': {
      const fp4 = (action.params.filePath as string) || ''
      return `→ ${action.params.chatId || '?'}: ${fp4.split('\\').pop() || fp4.split('/').pop() || '(no file)'}`
    }
    case 'telegram_get_updates':
      return `→ ${action.params.variable || 'telegramUpdates'}`
    case 'telegram_reply_to_message':
      return `reply #${action.params.messageId || '?'} in ${action.params.chatId || '?'}`
    default:
      return ''
  }
}
