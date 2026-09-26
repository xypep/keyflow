import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { PathInput } from '../common/PathInput'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function FileActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'open_file':
    case 'trash_file':
    case 'delete_file':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Path:</label>
          <PathInput
            value={(action.params.path as string) || ''}
            onChange={(path) => onChange({ path })}
            mode="file"
          />
        </div>
      )
    case 'create_folder':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Path:</label>
          <PathInput
            value={(action.params.path as string) || ''}
            onChange={(path) => onChange({ path })}
            mode="folder"
          />
        </div>
      )
    case 'move_file':
    case 'copy_file':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '80px' }}>Source:</label>
            <PathInput
              value={(action.params.source as string) || ''}
              onChange={(source) => onChange({ source })}
              mode="file"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '80px' }}>Destination:</label>
            <PathInput
              value={(action.params.destination as string) || ''}
              onChange={(destination) => onChange({ destination })}
              mode="folder"
            />
          </div>
        </div>
      )
    case 'read_file':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>File path:</label>
            <PathInput
              value={(action.params.path as string) || ''}
              onChange={(path) => onChange({ path })}
              mode="file"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Store in variable:</label>
            <input
              value={(action.params.variable as string) || 'fileContent'}
              onChange={(e) => onChange({ variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'write_file':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>File path:</label>
            <PathInput
              value={(action.params.path as string) || ''}
              onChange={(path) => onChange({ path })}
              mode="save"
            />
          </div>
          <textarea
            value={(action.params.text as string) || ''}
            onChange={(e) => onChange({ text: e.target.value })}
            placeholder="Text to write..."
            rows={3}
            style={textareaStyle}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', ...labelStyle, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={(action.params.append as boolean) || false}
              onChange={(e) => onChange({ append: e.target.checked })}
              style={{ accentColor: theme.accent }}
            />
            Append to file (instead of overwriting)
          </label>
        </div>
      )
    case 'get_file_attribute':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>File path:</label>
            <PathInput
              value={(action.params.path as string) || ''}
              onChange={(path) => onChange({ path })}
              mode="file"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Attribute:</label>
            <select
              value={(action.params.attribute as string) || 'size'}
              onChange={(e) => onChange({ attribute: e.target.value })}
              style={selectStyle}
            >
              <option value="size">File Size</option>
              <option value="modified">Modified Date</option>
              <option value="created">Created Date</option>
              <option value="is_file">Is File</option>
              <option value="is_dir">Is Directory</option>
              <option value="exists">Exists</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Store in variable:</label>
            <input
              value={(action.params.variable as string) || 'fileAttr'}
              onChange={(e) => onChange({ variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'rename_file':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Path:</label>
            <PathInput
              value={(action.params?.path as string) ?? ''}
              onChange={(path) => onChange({ ...action.params, path })}
              mode="file"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>New file name:</label>
            <input
              value={(action.params?.newName as string) ?? ''}
              onChange={(e) => onChange({ ...action.params, newName: e.target.value })}
              placeholder="newname.txt"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'duplicate_file':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Path:</label>
            <PathInput
              value={(action.params?.path as string) ?? ''}
              onChange={(path) => onChange({ ...action.params, path })}
              mode="file"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable to store new path:</label>
            <input
              value={(action.params?.variable as string) ?? 'duplicatedPath'}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'reveal_file':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>File or folder to reveal in Explorer:</label>
          <PathInput
            value={(action.params?.path as string) ?? ''}
            onChange={(path) => onChange({ ...action.params, path })}
            mode="file"
          />
        </div>
      )
    case 'create_unique_file':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Desired file path:</label>
            <PathInput
              value={(action.params?.path as string) ?? ''}
              onChange={(path) => onChange({ ...action.params, path })}
              mode="save"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable for actual path:</label>
            <input
              value={(action.params?.variable as string) ?? 'createdPath'}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'recursive_delete':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{padding: '8px 12px', background: '#3d2020', borderRadius: 4, marginBottom: 8, fontSize: 12, color: '#f48771'}}>
            This will permanently delete the folder and all its contents!
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Folder to delete recursively:</label>
            <PathInput
              value={(action.params?.path as string) ?? ''}
              onChange={(path) => onChange({ ...action.params, path })}
              mode="folder"
            />
          </div>
        </div>
      )
    case 'set_file_attribute':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Path:</label>
            <PathInput
              value={(action.params?.path as string) ?? ''}
              onChange={(path) => onChange({ ...action.params, path })}
              mode="file"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Attribute:</label>
            <select
              value={(action.params?.attribute as string) ?? 'readonly'}
              onChange={(e) => onChange({ ...action.params, attribute: e.target.value })}
              style={selectStyle}
            >
              <option value="readonly">Read Only</option>
              <option value="hidden">Hidden</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Value:</label>
            <input
              value={(action.params?.value as string) ?? ''}
              onChange={(e) => onChange({ ...action.params, value: e.target.value })}
              placeholder="true or false"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    default:
      return null
  }
}

const labelStyle: React.CSSProperties = { fontSize: '11px', color: theme.textDim }
const inputStyle: React.CSSProperties = { background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px' }
const selectStyle: React.CSSProperties = { ...inputStyle }
const textareaStyle: React.CSSProperties = { ...inputStyle, fontFamily: 'Consolas, monospace', resize: 'vertical' as const, minHeight: '50px', padding: '8px' }
