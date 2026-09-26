import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { PathInput } from '../common/PathInput'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

function RegionInputs({ action, onChange }: ActionConfigProps) {
  const region = (action.params.region as Record<string, number>) || { x: 0, y: 0, width: 0, height: 0 }
  const updateRegion = (field: string, value: number) => {
    onChange({ region: { ...region, [field]: value } })
  }

  return (
    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
      <label style={labelStyle}>Region:</label>
      {(['x', 'y', 'width', 'height'] as const).map((f) => (
        <div key={f} style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
          <span style={{ fontSize: '10px', color: theme.textMuted }}>{f}:</span>
          <input
            type="number"
            value={region[f] || 0}
            onChange={(e) => updateRegion(f, parseInt(e.target.value) || 0)}
            style={{ ...inputStyle, width: '60px' }}
          />
        </div>
      ))}
      <span style={{ fontSize: '10px', color: theme.textMuted }}>(0 = full screen)</span>
    </div>
  )
}

export function ImageActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'find_image_on_screen':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Image path:</label>
            <PathInput
              value={(action.params.imagePath as string) || ''}
              onChange={(imagePath) => onChange({ imagePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Threshold:</label>
            <input
              type="range"
              min={0.5}
              max={1.0}
              step={0.05}
              value={(action.params.threshold as number) || 0.9}
              onChange={(e) => onChange({ threshold: parseFloat(e.target.value) })}
              style={{ width: '120px' }}
            />
            <span style={{ fontSize: '11px', color: theme.textDim }}>
              {((action.params.threshold as number) || 0.9).toFixed(2)}
            </span>
          </div>
          <RegionInputs action={action} onChange={onChange} />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label>
              <input
                type="checkbox"
                checked={(action.params.clickResult as boolean) || false}
                onChange={(e) => onChange({ clickResult: e.target.checked })}
              />
              <span style={{ ...labelStyle, marginLeft: '4px' }}>Click on found image</span>
            </label>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Store position in:</label>
            <input
              value={(action.params.variable as string) || 'imagePos'}
              onChange={(e) => onChange({ variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'capture_screen':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Save to:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['bmp', 'png', 'jpg'] }, { name: 'All Files', extensions: ['*'] }]}
            />
          </div>
          <RegionInputs action={action} onChange={onChange} />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Monitor:</label>
            <input
              type="number"
              value={(action.params.monitor as number) || 0}
              onChange={(e) => onChange({ monitor: parseInt(e.target.value) || 0 })}
              min={0}
              style={{ ...inputStyle, width: '60px' }}
            />
            <span style={{ fontSize: '10px', color: theme.textMuted }}>(0 = primary)</span>
          </div>
        </div>
      )
    case 'ocr_screen_region':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <RegionInputs action={action} onChange={onChange} />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Language:</label>
            <select
              value={(action.params.language as string) || 'en'}
              onChange={(e) => onChange({ language: e.target.value })}
              style={selectStyle}
            >
              <option value="en">English</option>
              <option value="de">German</option>
              <option value="fr">French</option>
              <option value="es">Spanish</option>
              <option value="ja">Japanese</option>
              <option value="zh">Chinese</option>
              <option value="ko">Korean</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Store text in:</label>
            <input
              value={(action.params.variable as string) || 'ocrText'}
              onChange={(e) => onChange({ variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'click_ui_element':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Element name:</label>
            <input
              value={(action.params.elementName as string) || ''}
              onChange={(e) => onChange({ elementName: e.target.value })}
              placeholder="OK"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Element type:</label>
            <select
              value={(action.params.elementType as string) || 'button'}
              onChange={(e) => onChange({ elementType: e.target.value })}
              style={selectStyle}
            >
              <option value="button">Button</option>
              <option value="checkbox">Checkbox</option>
              <option value="radio">Radio Button</option>
              <option value="link">Hyperlink</option>
              <option value="tab">Tab Item</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>App name:</label>
            <input
              value={(action.params.appName as string) || ''}
              onChange={(e) => onChange({ appName: e.target.value })}
              placeholder="(foreground window)"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'select_menu_item':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Menu path:</label>
            <input
              value={(action.params.menuPath as string) || ''}
              onChange={(e) => onChange({ menuPath: e.target.value })}
              placeholder="File > Save As"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>App name:</label>
            <input
              value={(action.params.appName as string) || ''}
              onChange={(e) => onChange({ appName: e.target.value })}
              placeholder="Notepad"
              style={{ ...inputStyle, flex: 1 }}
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
const selectStyle: React.CSSProperties = { ...inputStyle, cursor: 'pointer' }
