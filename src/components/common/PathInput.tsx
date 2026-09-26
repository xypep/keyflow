import { theme } from '../../styles/theme'

type PathMode = 'file' | 'folder' | 'save' | 'program' | 'image'

interface PathInputProps {
  value: string
  onChange: (path: string) => void
  placeholder?: string
  mode?: PathMode
  label?: string
  /** Custom file filters for file/save modes */
  filters?: { name: string; extensions: string[] }[]
  style?: React.CSSProperties
}

const FILE_FILTERS: Record<string, { name: string; extensions: string[] }[]> = {
  image: [
    { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'webp', 'tiff'] },
    { name: 'All Files', extensions: ['*'] },
  ],
  program: [
    { name: 'Programs', extensions: ['exe', 'bat', 'cmd', 'ps1', 'lnk'] },
    { name: 'All Files', extensions: ['*'] },
  ],
}

export function PathInput({
  value,
  onChange,
  placeholder,
  mode = 'file',
  label,
  filters,
  style,
}: PathInputProps) {
  const browse = async () => {
    const d = window.keyflow?.dialog
    if (!d) return

    let result: { cancelled: boolean; path: string }

    switch (mode) {
      case 'folder':
        result = await d.openFolder({ title: label || 'Select Folder' })
        break
      case 'save':
        result = await d.saveFile({
          title: label || 'Save File',
          filters: filters || [{ name: 'All Files', extensions: ['*'] }],
          defaultPath: value || undefined,
        })
        break
      case 'program':
        result = await d.openProgram()
        break
      case 'image':
        result = await d.openFile({
          title: label || 'Select Image',
          filters: filters || FILE_FILTERS.image,
        })
        break
      default:
        result = await d.openFile({
          title: label || 'Select File',
          filters: filters || [{ name: 'All Files', extensions: ['*'] }],
          defaultPath: value || undefined,
        })
    }

    if (!result.cancelled && result.path) {
      onChange(result.path)
    }
  }

  const defaultPlaceholder = mode === 'folder'
    ? 'C:\\path\\to\\folder'
    : mode === 'program'
    ? 'C:\\Program Files\\...'
    : mode === 'image'
    ? 'C:\\path\\to\\image.png'
    : 'C:\\path\\to\\file'

  return (
    <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flex: 1, ...style }}>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || defaultPlaceholder}
        style={{
          flex: 1,
          background: theme.bgInput,
          border: `1px solid ${theme.borderLight}`,
          borderRadius: theme.radius,
          padding: '4px 8px',
          color: theme.textBright,
          fontSize: '13px',
          minWidth: 0,
        }}
      />
      <button
        onClick={browse}
        title="Browse..."
        style={{
          padding: '4px 8px',
          background: theme.bgInput,
          border: `1px solid ${theme.borderLight}`,
          borderRadius: theme.radius,
          color: theme.textDim,
          fontSize: '12px',
          cursor: 'pointer',
          flexShrink: 0,
          whiteSpace: 'nowrap',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = theme.bgHover
          e.currentTarget.style.color = theme.textBright
          e.currentTarget.style.borderColor = theme.accent
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = theme.bgInput
          e.currentTarget.style.color = theme.textDim
          e.currentTarget.style.borderColor = theme.borderLight
        }}
      >
        ...
      </button>
    </div>
  )
}
