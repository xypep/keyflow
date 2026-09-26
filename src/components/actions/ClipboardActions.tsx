import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { ClipboardFilter } from '../../models/action'
import { PathInput } from '../common/PathInput'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function ClipboardActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'copy':
    case 'cut':
    case 'paste':
      return <NoParamsConfig action={action} />
    case 'set_clipboard_text':
      return <SetClipboardTextConfig action={action} onChange={onChange} />
    case 'filter_clipboard':
      return <FilterClipboardConfig action={action} onChange={onChange} />
    case 'named_clipboard_save':
    case 'named_clipboard_restore':
      return <NamedClipboardConfig action={action} onChange={onChange} />
    case 'search_replace_clipboard':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ fontSize: '11px', color: theme.textDim }}>Search:</label>
            <input
              value={(action.params?.search as string) ?? ''}
              onChange={(e) => onChange({ ...action.params, search: e.target.value })}
              placeholder="Find text..."
              style={{ background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px', flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ fontSize: '11px', color: theme.textDim }}>Replace:</label>
            <input
              value={(action.params?.replace as string) ?? ''}
              onChange={(e) => onChange({ ...action.params, replace: e.target.value })}
              placeholder="Replace with..."
              style={{ background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px', flex: 1 }}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: theme.textDim, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={(action.params?.regex as boolean) ?? false}
              onChange={(e) => onChange({ ...action.params, regex: e.target.checked })}
              style={{ accentColor: theme.accent }}
            />
            Use regex
          </label>
        </div>
      )
    case 'remove_clipboard_flavors':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Strip formatting and keep only plain text.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'display_clipboard':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Display the current clipboard contents.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'set_clipboard_to_past':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Clipboard history index (0 = most recent):</label>
          <input
            type="number"
            value={(action.params?.index as number) ?? 0}
            onChange={(e) => onChange({ ...action.params, index: parseInt(e.target.value) || 0 })}
            min={0}
            style={{ background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px', width: '80px' }}
          />
        </div>
      )
    case 'set_clipboard_to_image':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Path to image file:</label>
          <PathInput
            value={(action.params?.imagePath as string) ?? ''}
            onChange={(imagePath) => onChange({ ...action.params, imagePath })}
            mode="image"
          />
        </div>
      )
    default:
      return null
  }
}

function NoParamsConfig({ action }: { action: MacroAction }) {
  const labels: Record<string, string> = {
    copy: 'Simulates Ctrl+C to copy the current selection to the clipboard.',
    cut: 'Simulates Ctrl+X to cut the current selection to the clipboard.',
    paste: 'Simulates Ctrl+V to paste from the clipboard.',
  }
  return (
    <div style={{ padding: '8px 0', color: theme.textDim, fontSize: '12px' }}>
      {labels[action.type] || 'No configuration needed.'}
    </div>
  )
}

function SetClipboardTextConfig({ action, onChange }: ActionConfigProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label style={{ fontSize: '11px', color: theme.textDim }}>Text to set on clipboard:</label>
      <textarea
        value={(action.params.text as string) || ''}
        onChange={(e) => onChange({ text: e.target.value })}
        placeholder="Enter text..."
        rows={3}
        style={{
          background: theme.bgInput,
          border: `1px solid ${theme.borderLight}`,
          borderRadius: theme.radius,
          padding: '8px',
          color: theme.textBright,
          fontSize: '13px',
          fontFamily: 'Consolas, monospace',
          resize: 'vertical',
          minHeight: '60px',
        }}
      />
    </div>
  )
}

const FILTER_OPTIONS: { value: ClipboardFilter; label: string }[] = [
  { value: 'uppercase', label: 'UPPERCASE' },
  { value: 'lowercase', label: 'lowercase' },
  { value: 'trim', label: 'Trim Whitespace' },
  { value: 'sort_lines', label: 'Sort Lines' },
  { value: 'reverse_lines', label: 'Reverse Lines' },
  { value: 'remove_duplicate_lines', label: 'Remove Duplicate Lines' },
  { value: 'url_encode', label: 'URL Encode' },
  { value: 'url_decode', label: 'URL Decode' },
]

function FilterClipboardConfig({ action, onChange }: ActionConfigProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label style={{ fontSize: '11px', color: theme.textDim }}>Filter type:</label>
      <select
        value={(action.params.filter as string) || 'uppercase'}
        onChange={(e) => onChange({ filter: e.target.value })}
        style={{
          background: theme.bgInput,
          border: `1px solid ${theme.borderLight}`,
          borderRadius: theme.radius,
          padding: '6px 8px',
          color: theme.textBright,
          fontSize: '13px',
        }}
      >
        {FILTER_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  )
}

function NamedClipboardConfig({ action, onChange }: ActionConfigProps) {
  const isSave = action.type === 'named_clipboard_save'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label style={{ fontSize: '11px', color: theme.textDim }}>
        {isSave ? 'Save clipboard to named slot:' : 'Restore clipboard from named slot:'}
      </label>
      <input
        value={(action.params.clipboardName as string) || ''}
        onChange={(e) => onChange({ clipboardName: e.target.value })}
        placeholder="Clipboard name..."
        style={{
          background: theme.bgInput,
          border: `1px solid ${theme.borderLight}`,
          borderRadius: theme.radius,
          padding: '6px 8px',
          color: theme.textBright,
          fontSize: '13px',
        }}
      />
    </div>
  )
}
