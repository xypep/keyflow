import type { IconName } from '../components/ui/Icon'
import type { MacroTrigger } from '../store/macroStore'

export type TriggerType = MacroTrigger['type']

interface TriggerInfo {
  label: string
  icon: IconName
  description: string
  defaults: Record<string, unknown>
}

export const TRIGGERS: Record<TriggerType, TriggerInfo> = {
  hotkey: { label: 'Hotkey', icon: 'command', description: 'Press a key combination', defaults: { key: '', modifiers: [] } },
  typed_string: { label: 'Typed text', icon: 'text-cursor', description: 'Type a short text in any program', defaults: { string: '', caseSensitive: false } },
  app_focus: { label: 'Application focus', icon: 'window', description: 'An application comes to the front or leaves it', defaults: { appName: '', onFocus: true } },
  timer: {
    label: 'Timer', icon: 'timer', description: 'At a time or on an interval',
    defaults: { mode: 'interval', intervalMs: 60000, repeat: true, scheduleTime: '09:00', scheduleDays: [1, 2, 3, 4, 5] },
  },
  file_watch: { label: 'File change', icon: 'file-search', description: 'Something changes in a folder', defaults: { path: '', watchType: 'any' } },
  window_watch: { label: 'Window', icon: 'eye', description: 'A window appears or closes', defaults: { titleContains: '', onAppear: true } },
  clipboard_changed: { label: 'Clipboard', icon: 'clipboard', description: 'The content of the clipboard changes', defaults: {} },
  script: { label: 'Script', icon: 'code', description: 'A script starts this macro', defaults: {} },
  execute_macro: { label: 'Other macro', icon: 'zap', description: 'Another macro starts this one', defaults: {} },
  telegram_message: { label: 'Telegram message', icon: 'send', description: 'Your Telegram bot receives a message', defaults: { chatId: '', filterText: '' } },
}

export const TRIGGER_TYPES = Object.keys(TRIGGERS) as TriggerType[]

export const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "Ctrl+Shift+U", empty while no key is chosen */
export function hotkeyText(config: Record<string, unknown>): string {
  const key = (config.key as string) || ''
  const modifiers = (config.modifiers as string[]) || []
  return [...modifiers.map(capitalize), ...(key ? [key === ' ' ? 'Space' : capitalize(key)] : [])].join('+')
}

function describeDays(days: number[]): string {
  const sorted = [...days].sort().join('')
  if (sorted === '0123456') return 'every day'
  if (sorted === '12345') return 'weekdays'
  return days.map((d) => WEEKDAYS[d]).join(', ') || 'never'
}

export function describeTrigger({ type, config }: MacroTrigger): string {
  const text = (key: string) => (config[key] as string) || ''
  switch (type) {
    case 'hotkey': return hotkeyText(config) || 'Not set'
    case 'typed_string': return text('string') ? `“${text('string')}”` : 'Not set'
    case 'app_focus': return text('appName') ? `${text('appName')} ${config.onFocus === false ? 'loses' : 'gets'} focus` : 'Not set'
    case 'timer': {
      if (config.mode === 'schedule') {
        return `${describeDays((config.scheduleDays as number[]) ?? [])} at ${text('scheduleTime') || '09:00'}`
      }
      const ms = (config.intervalMs as number) || 60000
      const time = ms >= 60000 ? `${+(ms / 60000).toFixed(1)} min` : `${+(ms / 1000).toFixed(1)} s`
      return config.repeat === false ? `once after ${time}` : `every ${time}`
    }
    case 'file_watch': return text('path') || 'Not set'
    case 'window_watch': return text('titleContains') ? `“${text('titleContains')}” ${config.onAppear === false ? 'closes' : 'appears'}` : 'Not set'
    case 'telegram_message': return !text('chatId').trim() ? 'Not set' : `chat ${text('chatId')}${text('filterText') ? `, contains “${text('filterText')}”` : ''}`
    default: return TRIGGERS[type]?.label ?? type
  }
}
