import { MacroAction, useMacroStore } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { getActionMeta, getCategoryColor, getCategoryIcon, idealTextColor, tileGradient, shade, ActionType } from '../../models/action'
import { SortableActionList } from '../workflow/SequentialView'
import { ClipboardActionConfig } from './ClipboardActions'
import { InterfaceActionConfig } from './InterfaceActions'
import { ControlFlowActionConfig } from './ControlFlowActions'
import { FileActionConfig } from './FileActions'
import { SystemActionConfig } from './SystemActions'
import { NotificationActionConfig } from './NotificationActions'
import { VariableActionConfig } from './VariableActions'
import { WebActionConfig } from './WebActions'
import { TextActionConfig } from './TextActions'
import { PromptActionConfig } from './PromptActions'
import { ExecuteActionConfig } from './ExecuteActions'
import { ImageActionConfig } from './ImageActions'
import { WindowActionConfig } from './WindowActions'
import { MediaActionConfig } from './MediaActions'
import { BrowserActionConfig } from './BrowserActions'
import { ImageManipActionConfig } from './ImageManipActions'
import { TelegramActionConfig } from './TelegramActions'

interface ActionBlockProps {
  action: MacroAction
  macroId: string
  index: number
  depth?: number
}

// Actions that have child blocks
const CONTAINER_ACTIONS = new Set([
  'if_then_else', 'repeat', 'while_loop', 'until_loop',
  'for_each', 'try_catch', 'group', 'switch_case',
])

export function ActionBlock({ action, macroId, index, depth = 0 }: ActionBlockProps) {
  const expandedActionId = useMacroStore((s) => s.expandedActionId)
  const setExpandedAction = useMacroStore((s) => s.setExpandedAction)
  const removeAction = useMacroStore((s) => s.removeAction)
  const updateAction = useMacroStore((s) => s.updateAction)
  const actionStatus = useMacroStore((s) => s.actionStatuses[action.id])

  const meta = getActionMeta(action.type as ActionType)
  const isExpanded = expandedActionId === action.id
  const categoryColor = meta ? getCategoryColor(meta.category) : theme.textDim
  const isContainer = CONTAINER_ACTIONS.has(action.type)

  const handleChange = (params: Record<string, unknown>) => {
    updateAction(macroId, action.id, params)
  }

  const getSummary = (): string => {
    switch (action.type) {
      case 'set_clipboard_text': {
        const text = (action.params.text as string) || ''
        return text ? `"${text.length > 40 ? text.slice(0, 40) + '...' : text}"` : '(empty)'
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
        return text ? `"${text.length > 30 ? text.slice(0, 30) + '...' : text}"` : '(empty)'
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
      case 'if_then_else': {
        const cond = action.params.condition as Record<string, unknown> | undefined
        return cond ? `${cond.type}` : ''
      }
      case 'repeat':
        return `${action.params.count || 5}x`
      case 'while_loop':
      case 'until_loop': {
        const cond = action.params.condition as Record<string, unknown> | undefined
        return cond ? `${cond.type}` : ''
      }
      case 'for_each':
        return `${action.params.source} -> ${action.params.variable || 'item'}`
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
        return p.length > 40 ? '...' + p.slice(-37) : p || '(no path)'
      }
      case 'move_file':
      case 'copy_file': {
        const s = (action.params.source as string) || '?'
        const d = (action.params.destination as string) || '?'
        return `${s.split('\\').pop()} -> ${d.split('\\').pop()}`
      }
      case 'read_file':
        return `-> ${action.params.variable || 'fileContent'}`
      case 'write_file':
        return action.params.append ? 'append' : 'overwrite'
      case 'get_file_attribute':
        return `${action.params.attribute} -> ${action.params.variable || 'fileAttr'}`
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
        return t.length > 30 ? t.slice(0, 30) + '...' : t
      }
      case 'log':
        return (action.params.message as string) || ''
      // Variable summaries
      case 'set_variable':
        return `${action.params.variable || '?'} = "${action.params.value || ''}"`
      case 'set_variable_calc':
        return `${action.params.variable || '?'} = ${action.params.expression || '?'}`
      case 'search_replace':
        return `${action.params.variable}: "${action.params.search}" -> "${action.params.replace}"`
      case 'filter_variable':
        return `${action.params.variable}: ${action.params.filter}`
      case 'set_dictionary_value':
        return `${action.params.variable}.${action.params.key} = "${action.params.value}"`
      // Web summaries
      case 'open_url': {
        const url = (action.params.url as string) || ''
        return url.length > 40 ? url.slice(0, 40) + '...' : url || '(no URL)'
      }
      case 'get_url_from_browser':
        return `-> ${action.params.variable || 'currentUrl'}`
      // Text summary
      case 'display_text': {
        const txt = (action.params.text as string) || ''
        return txt.length > 30 ? txt.slice(0, 30) + '...' : txt || '(empty)'
      }
      // Execute summaries
      case 'execute_shell_script': {
        const shell = (action.params.shell as string) || 'powershell'
        const script = (action.params.script as string) || ''
        const firstLine = script.split('\n')[0] || ''
        return `[${shell}] ${firstLine.length > 30 ? firstLine.slice(0, 30) + '...' : firstLine}`
      }
      case 'execute_javascript': {
        const script = (action.params.script as string) || ''
        const firstLine = script.split('\n')[0] || ''
        return firstLine.length > 35 ? firstLine.slice(0, 35) + '...' : firstLine
      }
      // Image / Screen summaries
      case 'find_image_on_screen': {
        const img = (action.params.imagePath as string) || ''
        const name = img.split('\\').pop() || img.split('/').pop() || '(no image)'
        return name.length > 30 ? '...' + name.slice(-27) : name
      }
      case 'capture_screen': {
        const sp = (action.params.savePath as string) || ''
        return sp ? sp.split('\\').pop() || sp : '(no path)'
      }
      case 'ocr_screen_region':
        return `-> ${action.params.variable || 'ocrText'}`
      case 'click_ui_element':
        return `"${action.params.elementName || '?'}" (${action.params.elementType || 'button'})`
      case 'select_menu_item':
        return (action.params.menuPath as string) || ''
      // Prompt summaries
      case 'prompt_for_input':
        return `-> ${action.params.variable || 'userInput'}`
      case 'prompt_with_list':
        return `-> ${action.params.variable || 'selectedItem'}`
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
        return `${action.params.operation || 'move'} "${action.params.windowTitle || '?'}"`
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
        return p.length > 30 ? '...' + p.slice(-27) : p || '(no path)'
      }
      // B4: Clipboard Extensions
      case 'search_replace_clipboard':
        return `"${action.params.search || ''}" -> "${action.params.replace || ''}"`
      case 'remove_clipboard_flavors': return 'strip formatting'
      case 'display_clipboard': return 'show contents'
      case 'set_clipboard_to_past': return `history[${action.params.index || 0}]`
      case 'set_clipboard_to_image': {
        const img = (action.params.imagePath as string) || ''
        return img.split('\\').pop() || img.split('/').pop() || '(no image)'
      }
      // B5: File Extensions
      case 'rename_file':
        return `-> ${action.params.newName || '?'}`
      case 'duplicate_file': {
        const fp = (action.params.path as string) || ''
        return fp.split('\\').pop() || fp.split('/').pop() || '(no file)'
      }
      case 'reveal_file':
      case 'recursive_delete':
      case 'create_unique_file': {
        const fp2 = (action.params.path as string) || ''
        return fp2.length > 35 ? '...' + fp2.slice(-32) : fp2 || '(no path)'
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
        return `-> ${action.params.variable || 'selectedFile'}`
      case 'prompt_for_screen_rectangle':
        return `-> ${action.params.variable || 'screenRect'}`
      case 'custom_html_prompt':
        return `-> ${action.params.variable || 'htmlResult'}`
      case 'display_progress':
        return `${action.params.operation || 'show'} ${action.params.progress || 0}%`
      // B8: Web/HTTP
      case 'http_request': {
        const url = (action.params.url as string) || ''
        return `${action.params.method || 'GET'} ${url.length > 30 ? url.slice(0, 30) + '...' : url}`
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
      case 'get_browser_field': return `${action.params.fieldName || '?'} -> ${action.params.variable || '?'}`
      case 'set_browser_field': return `${action.params.fieldName || '?'} = "${action.params.value || ''}"`
      case 'set_browser_checkbox': return `${action.params.fieldName || '?'} = ${action.params.checked ? 'on' : 'off'}`
      case 'submit_browser_form': return 'submit'
      case 'click_browser_link': return (action.params.linkText as string) || '(link)'
      case 'focus_browser_field': return (action.params.fieldName as string) || '?'
      case 'wait_for_browser_load': return `timeout ${action.params.timeout || 30000}ms`
      case 'execute_js_in_browser': {
        const js = (action.params.script as string) || ''
        return js.length > 35 ? js.slice(0, 35) + '...' : js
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
      case 'get_image_size': return `-> ${action.params.widthVariable || 'w'}, ${action.params.heightVariable || 'h'}`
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
        return `-> ${action.params.chatId || '?'}: "${txt.length > 25 ? txt.slice(0, 25) + '...' : txt}"`
      }
      case 'telegram_read_messages':
        return `${action.params.chatId || '?'} -> ${action.params.variable || 'telegramMessages'}`
      case 'telegram_send_photo':
        return `-> ${action.params.chatId || '?'}`
      case 'telegram_send_file': {
        const fp4 = (action.params.filePath as string) || ''
        return `-> ${action.params.chatId || '?'}: ${fp4.split('\\').pop() || fp4.split('/').pop() || '(no file)'}`
      }
      case 'telegram_get_updates':
        return `-> ${action.params.variable || 'telegramUpdates'}`
      case 'telegram_reply_to_message':
        return `reply #${action.params.messageId || '?'} in ${action.params.chatId || '?'}`
      default:
        return ''
    }
  }

  const statusColor = actionStatus === 'running' ? theme.warning
    : actionStatus === 'done' ? theme.success
    : actionStatus === 'error' ? theme.error
    : 'transparent'

  const headerText = idealTextColor(categoryColor)
  const isWhiteText = headerText === '#ffffff'
  const subtleOnHeader = isWhiteText ? 'rgba(255,255,255,0.82)' : 'rgba(0,0,0,0.62)'
  const fainterOnHeader = isWhiteText ? 'rgba(255,255,255,0.58)' : 'rgba(0,0,0,0.42)'
  const tileBorder = shade(categoryColor, -16)

  return (
    <div style={{
      background: theme.bgPanel,
      border: `1px solid ${isExpanded ? theme.borderFocus : tileBorder}`,
      borderRadius: theme.radius,
      overflow: 'hidden',
      boxShadow: isExpanded
        ? '0 0 0 3px rgba(10,130,225,0.20), 0 1px 2px rgba(0,0,0,0.14)'
        : '0 1px 2px rgba(0,0,0,0.16)',
      transition: 'box-shadow 0.15s, border-color 0.15s',
    }}>
      {/* Header (always visible) — glossy KM tile bar; middle-click to delete */}
      <div
        onClick={() => setExpandedAction(isExpanded ? null : action.id)}
        onMouseDown={(e) => {
          if (e.button === 1) {
            e.preventDefault()
            removeAction(macroId, action.id)
          }
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '7px 10px',
          cursor: 'pointer',
          userSelect: 'none',
          background: tileGradient(categoryColor),
          color: headerText,
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28)',
        }}
        onMouseEnter={(e) => (e.currentTarget.style.filter = 'brightness(1.05)')}
        onMouseLeave={(e) => (e.currentTarget.style.filter = 'none')}
      >
        {/* Disclosure triangle */}
        <span style={{
          fontSize: '9px', color: subtleOnHeader, width: '10px', flexShrink: 0,
          transform: isExpanded ? 'rotate(90deg)' : 'none',
          transition: 'transform 0.15s',
        }}>
          ▶
        </span>

        {/* Status dot (while running) or category icon */}
        {actionStatus ? (
          <span style={{
            width: '8px', height: '8px', borderRadius: '50%',
            background: statusColor, flexShrink: 0,
            boxShadow: '0 0 0 1.5px rgba(255,255,255,0.55)',
          }} />
        ) : (
          <span style={{ fontSize: '12px', width: '16px', textAlign: 'center', flexShrink: 0, opacity: 0.95 }}>
            {meta ? getCategoryIcon(meta.category) : '•'}
          </span>
        )}

        <span style={{
          fontSize: '13px', fontWeight: 600, flexShrink: 0,
          textShadow: isWhiteText ? '0 1px 1px rgba(0,0,0,0.18)' : 'none',
        }}>
          {meta?.name || action.type}
        </span>

        <span style={{
          fontSize: '12px', color: subtleOnHeader, flex: 1, minWidth: 0,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {getSummary()}
        </span>

        {/* Gear / options affordance */}
        <span style={{ fontSize: '12px', color: fainterOnHeader, flexShrink: 0 }}>⚙</span>

        <button
          onClick={(e) => { e.stopPropagation(); removeAction(macroId, action.id) }}
          title="Delete action"
          style={{
            background: 'transparent', border: 'none', color: fainterOnHeader,
            fontSize: '15px', cursor: 'pointer', padding: '0 1px', lineHeight: 1, flexShrink: 0,
          }}
          onMouseEnter={(e) => e.currentTarget.style.color = isWhiteText ? '#fff' : '#000'}
          onMouseLeave={(e) => e.currentTarget.style.color = fainterOnHeader}
        >
          ×
        </button>
      </div>

      {/* Expanded config (accordion body) */}
      {isExpanded && (
        <div style={{
          padding: '10px 12px 12px 14px',
          borderTop: `1px solid ${theme.border}`,
          background: '#F6F6F7',
        }}>
          <ActionConfigRouter action={action} onChange={handleChange} />
        </div>
      )}

      {/* Nested children for container actions */}
      {isContainer && (
        <div style={{
          background: '#F6F6F7',
          borderTop: `1px solid ${theme.border}`,
          paddingLeft: '14px', paddingRight: '8px', paddingBottom: '6px',
        }}>
          {(action.type === 'if_then_else' || action.type === 'try_catch') ? (
            <>
              <ChildBlockLabel label={action.type === 'try_catch' ? 'Try' : 'Then'} color={theme.success} />
              <div style={{ padding: '2px 6px 6px' }}>
                <SortableActionList
                  actions={action.thenActions || []}
                  containerId={action.id}
                  slot="thenActions"
                />
              </div>
              <ChildBlockLabel label={action.type === 'try_catch' ? 'Catch' : 'Else'} color={theme.warning} />
              <div style={{ padding: '2px 6px 6px' }}>
                <SortableActionList
                  actions={action.elseActions || []}
                  containerId={action.id}
                  slot="elseActions"
                />
              </div>
            </>
          ) : (
            <>
              <ChildBlockLabel label="Actions" color={categoryColor} />
              <div style={{ padding: '2px 6px 6px' }}>
                <SortableActionList
                  actions={action.children || []}
                  containerId={action.id}
                  slot="children"
                />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function ChildBlockLabel({ label, color }: { label: string; color: string }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      padding: '4px 8px',
      fontSize: '10px',
      fontWeight: 600,
      textTransform: 'uppercase',
      letterSpacing: '0.5px',
      color,
    }}>
      <span style={{
        width: '6px', height: '1px',
        background: color, opacity: 0.5,
      }} />
      {label}
    </div>
  )
}

function ActionConfigRouter({ action, onChange }: { action: MacroAction; onChange: (params: Record<string, unknown>) => void }) {
  const meta = getActionMeta(action.type as ActionType)
  if (!meta) {
    return <div style={{ color: theme.textDim, fontSize: '12px' }}>Unknown action type: {action.type}</div>
  }

  switch (meta.category) {
    case 'clipboard':
      return <ClipboardActionConfig action={action} onChange={onChange} />
    case 'interface':
      return <InterfaceActionConfig action={action} onChange={onChange} />
    case 'control_flow':
      return <ControlFlowActionConfig action={action} onChange={onChange} />
    case 'file':
      return <FileActionConfig action={action} onChange={onChange} />
    case 'system':
      return <SystemActionConfig action={action} onChange={onChange} />
    case 'notification':
      return <NotificationActionConfig action={action} onChange={onChange} />
    case 'variable':
      return <VariableActionConfig action={action} onChange={onChange} />
    case 'web':
      return <WebActionConfig action={action} onChange={onChange} />
    case 'text':
      return <TextActionConfig action={action} onChange={onChange} />
    case 'execute':
      return <ExecuteActionConfig action={action} onChange={onChange} />
    case 'prompt':
      return <PromptActionConfig action={action} onChange={onChange} />
    case 'image':
      return <ImageActionConfig action={action} onChange={onChange} />
    case 'window':
      return <WindowActionConfig action={action} onChange={onChange} />
    case 'media':
      return <MediaActionConfig action={action} onChange={onChange} />
    case 'browser':
      return <BrowserActionConfig action={action} onChange={onChange} />
    case 'image_manip':
      return <ImageManipActionConfig action={action} onChange={onChange} />
    case 'telegram':
      return <TelegramActionConfig action={action} onChange={onChange} />
    default:
      return <div style={{ color: theme.textDim, fontSize: '12px' }}>Config not available for this action type.</div>
  }
}
