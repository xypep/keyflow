import type { IconName } from '../components/ui/Icon'
import type { MacroAction } from '../store/macroStore'
import type { ActionType } from './action'
import { flattenActions } from './actionInfo'

/** What a macro can do to the computer, for people who did not write it. */
export interface Permission {
  label: string
  icon: IconName
  /** Can do lasting damage or send data away */
  severe: boolean
  actions: (ActionType | 'unknown')[]
}

/** The most dangerous first. An action can belong to several. */
export const PERMISSIONS: Permission[] = [
  { label: 'Runs scripts or starts programs', icon: 'terminal', severe: true, actions: ['execute_shell_script', 'open_file', 'activate_app', 'execute_js_in_browser'] },
  { label: 'Sends text to an AI service', icon: 'sparkles', severe: true, actions: ['ask_ai'] },
  { label: 'Deletes files', icon: 'trash', severe: true, actions: ['delete_file', 'recursive_delete', 'trash_file'] },
  {
    label: 'Uses the internet', icon: 'globe', severe: true,
    actions: [
      'http_request', 'open_url', 'search_the_web', 'new_browser_tab', 'set_browser_url', 'set_browser_field', 'set_browser_checkbox',
      'submit_browser_form', 'click_browser_link', 'custom_html_prompt',
    ],
  },
  {
    label: 'Uses your Telegram bot', icon: 'send', severe: true,
    actions: ['telegram_send_message', 'telegram_read_messages', 'telegram_send_photo', 'telegram_send_file', 'telegram_get_updates', 'telegram_reply_to_message'],
  },
  { label: 'Does something this version does not know', icon: 'alert-triangle', severe: true, actions: ['unknown'] },
  {
    label: 'Controls keyboard and mouse', icon: 'keyboard', severe: false,
    actions: [
      'type_keystroke', 'type_text', 'insert_text_by_pasting', 'move_click_mouse', 'press_button', 'scroll_wheel', 'type_modifiers',
      'simulate_hardware_key', 'click_ui_element', 'select_menu_item', 'find_image_on_screen', 'copy', 'cut', 'paste',
    ],
  },
  {
    label: 'Creates or changes files', icon: 'file', severe: false,
    actions: [
      'write_file', 'move_file', 'copy_file', 'rename_file', 'duplicate_file', 'create_folder', 'create_unique_file', 'set_file_attribute',
      'capture_screen', 'create_image', 'resize_image', 'resize_image_to_fit', 'crop_image', 'rotate_image', 'flip_image', 'trim_image',
      'composite_image', 'draw_shape', 'resize_canvas',
    ],
  },
  {
    label: 'Reads files, the screen or the clipboard', icon: 'eye', severe: false,
    actions: [
      'read_file', 'capture_screen', 'ocr_screen_region', 'find_image_on_screen', 'get_url_from_browser', 'get_browser_field', 'copy', 'cut',
      'filter_clipboard', 'search_replace_clipboard', 'named_clipboard_save', 'display_clipboard',
    ],
  },
  {
    label: 'Closes programs or changes Windows settings', icon: 'power', severe: false,
    actions: [
      'shut_down_computer', 'restart_computer', 'log_out', 'system_sleep', 'quit_app', 'quit_all_apps', 'quit_other_apps', 'set_dark_mode',
      'set_screen_resolution', 'set_desktop_image', 'set_audio_device', 'set_brightness', 'set_volume', 'toggle_mute', 'sleep_screen', 'start_screen_saver',
    ],
  },
  {
    label: 'Starts, stops or switches other macros', icon: 'zap', severe: false,
    actions: [
      'trigger_macro_by_name', 'execute_macro', 'execute_subroutine', 'enable_disable_macro', 'cancel_specific_macro', 'cancel_all_macros',
      'cancel_other_macros', 'activate_neural_network',
    ],
  },
]

/** They only work inside of the macro, show something or arrange windows. */
export const HARMLESS: ActionType[] = [
  'set_clipboard_text', 'named_clipboard_restore', 'set_clipboard_to_image', 'set_clipboard_to_past', 'remove_clipboard_flavors', 'apply_style_to_clipboard',
  'set_clipboard_to_file_ref', 'pause', 'if_then_else', 'repeat', 'while_loop', 'until_loop', 'for_each', 'try_catch', 'cancel_macro', 'comment', 'group',
  'switch_case', 'pause_until', 'break_from_loop', 'continue_loop', 'throw', 'assert', 'set_action_delay', 'retry_this_loop', 'return_from_subroutine',
  'semaphore_lock', 'semaphore_unlock', 'debugger_breakpoint', 'clear_typed_string_buffer', 'get_file_attribute', 'reveal_file', 'hide_app', 'wake_screen',
  'play_sound', 'activate_last_app', 'activate_next_app', 'hide_all_apps', 'hide_other_apps', 'show_all_apps', 'system_notification', 'alert', 'beep',
  'speak_text', 'log', 'set_variable', 'set_variable_calc', 'search_replace', 'filter_variable', 'set_dictionary_value', 'append_variable',
  'prepend_variable', 'substring_variable', 'set_json_value', 'set_variables_from_json', 'split_path', 'random_variable', 'display_text',
  'highlight_location', 'prompt_for_input', 'approval', 'prompt_with_list', 'prompt_for_file', 'prompt_for_screen_rectangle', 'display_progress', 'manipulate_window',
  'bring_window_to_front', 'select_window', 'move_window', 'resize_window', 'media_play_pause', 'media_next_track', 'media_prev_track', 'media_stop',
  'next_browser_tab', 'prev_browser_tab', 'select_browser_tab', 'focus_browser_field', 'wait_for_browser_load', 'get_image_size', 'import_error',
  // Runs in a sandbox without files, programs and network
  'execute_javascript',
]

const KNOWN = new Set<string>([...HARMLESS, ...PERMISSIONS.flatMap((p) => p.actions)])

export interface Use { macro: string; action: MacroAction }
export interface UsedPermission extends Permission { uses: Use[] }

/** What the macros may do, also inside of blocks */
export function findPermissions(macros: { name: string; actions: MacroAction[] }[]): UsedPermission[] {
  const all = macros.flatMap((m) => flattenActions(m.actions).map((action): Use => ({ macro: m.name, action })))
  return PERMISSIONS
    .map((p) => ({ ...p, uses: all.filter(({ action }) => p.actions.includes(KNOWN.has(action.type) ? action.type as ActionType : 'unknown')) }))
    .filter((p) => p.uses.length > 0)
}

/** Everything the action was told, not shortened: what is left out could be the bad part */
export function fullDetails({ params }: MacroAction): string {
  const text = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value))
  return Object.entries(params ?? {})
    .filter(([, value]) => value !== '' && value !== null && value !== undefined && value !== false)
    .map(([key, value]) => `${key}: ${text(value)}`)
    .join('\n')
}
