import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { PathInput } from '../common/PathInput'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

const imageBanner = (
  <div style={{ padding: '8px 12px', background: '#E8F3E8', border: '1px solid #CBE3CB', borderRadius: 4, marginBottom: 8, fontSize: 12, color: '#2E7D32' }}>
    Image manipulation requires the Rust image crate. Some operations may not be available yet.
  </div>
)

export function ImageManipActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'create_image':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Width:</label>
            <input
              type="number"
              value={(action.params.width as number) ?? 800}
              onChange={(e) => onChange({ ...action.params, width: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
            <label style={labelStyle}>Height:</label>
            <input
              type="number"
              value={(action.params.height as number) ?? 600}
              onChange={(e) => onChange({ ...action.params, height: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Color:</label>
            <input
              value={(action.params.color as string) || '#FFFFFF'}
              onChange={(e) => onChange({ ...action.params, color: e.target.value })}
              placeholder="#FFFFFF"
              style={{ ...inputStyle, width: '100px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Save path:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ ...action.params, savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['png', 'jpg', 'bmp', 'gif', 'webp'] }, { name: 'All Files', extensions: ['*'] }]}
            />
          </div>
        </div>
      )
    case 'resize_image':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Image path:</label>
            <PathInput
              value={(action.params.imagePath as string) || ''}
              onChange={(imagePath) => onChange({ ...action.params, imagePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Width:</label>
            <input
              type="number"
              value={(action.params.width as number) ?? 800}
              onChange={(e) => onChange({ ...action.params, width: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
            <label style={labelStyle}>Height:</label>
            <input
              type="number"
              value={(action.params.height as number) ?? 600}
              onChange={(e) => onChange({ ...action.params, height: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Save path:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ ...action.params, savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['png', 'jpg', 'bmp', 'gif', 'webp'] }, { name: 'All Files', extensions: ['*'] }]}
            />
          </div>
        </div>
      )
    case 'resize_image_to_fit':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Image path:</label>
            <PathInput
              value={(action.params.imagePath as string) || ''}
              onChange={(imagePath) => onChange({ ...action.params, imagePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Max width:</label>
            <input
              type="number"
              value={(action.params.maxWidth as number) ?? 1920}
              onChange={(e) => onChange({ ...action.params, maxWidth: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
            <label style={labelStyle}>Max height:</label>
            <input
              type="number"
              value={(action.params.maxHeight as number) ?? 1080}
              onChange={(e) => onChange({ ...action.params, maxHeight: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Save path:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ ...action.params, savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['png', 'jpg', 'bmp', 'gif', 'webp'] }, { name: 'All Files', extensions: ['*'] }]}
            />
          </div>
        </div>
      )
    case 'crop_image':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Image path:</label>
            <PathInput
              value={(action.params.imagePath as string) || ''}
              onChange={(imagePath) => onChange({ ...action.params, imagePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>X:</label>
            <input
              type="number"
              value={(action.params.x as number) ?? 0}
              onChange={(e) => onChange({ ...action.params, x: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '70px' }}
            />
            <label style={labelStyle}>Y:</label>
            <input
              type="number"
              value={(action.params.y as number) ?? 0}
              onChange={(e) => onChange({ ...action.params, y: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '70px' }}
            />
            <label style={labelStyle}>Width:</label>
            <input
              type="number"
              value={(action.params.width as number) ?? 100}
              onChange={(e) => onChange({ ...action.params, width: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '70px' }}
            />
            <label style={labelStyle}>Height:</label>
            <input
              type="number"
              value={(action.params.height as number) ?? 100}
              onChange={(e) => onChange({ ...action.params, height: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '70px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Save path:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ ...action.params, savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['png', 'jpg', 'bmp', 'gif', 'webp'] }, { name: 'All Files', extensions: ['*'] }]}
            />
          </div>
        </div>
      )
    case 'rotate_image':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Image path:</label>
            <PathInput
              value={(action.params.imagePath as string) || ''}
              onChange={(imagePath) => onChange({ ...action.params, imagePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Degrees:</label>
            <select
              value={(action.params.degrees as string) || '90'}
              onChange={(e) => onChange({ ...action.params, degrees: e.target.value })}
              style={selectStyle}
            >
              <option value="90">90</option>
              <option value="180">180</option>
              <option value="270">270</option>
              <option value="custom">Custom</option>
            </select>
          </div>
          {(action.params.degrees as string) === 'custom' && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <label style={labelStyle}>Custom degrees:</label>
              <input
                type="number"
                value={(action.params.customDegrees as number) ?? 45}
                onChange={(e) => onChange({ ...action.params, customDegrees: parseFloat(e.target.value) || 0 })}
                style={{ ...inputStyle, width: '80px' }}
              />
            </div>
          )}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Save path:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ ...action.params, savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['png', 'jpg', 'bmp', 'gif', 'webp'] }, { name: 'All Files', extensions: ['*'] }]}
            />
          </div>
        </div>
      )
    case 'flip_image':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Image path:</label>
            <PathInput
              value={(action.params.imagePath as string) || ''}
              onChange={(imagePath) => onChange({ ...action.params, imagePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Direction:</label>
            <select
              value={(action.params.direction as string) || 'horizontal'}
              onChange={(e) => onChange({ ...action.params, direction: e.target.value })}
              style={selectStyle}
            >
              <option value="horizontal">Horizontal</option>
              <option value="vertical">Vertical</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Save path:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ ...action.params, savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['png', 'jpg', 'bmp', 'gif', 'webp'] }, { name: 'All Files', extensions: ['*'] }]}
            />
          </div>
        </div>
      )
    case 'trim_image':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Image path:</label>
            <PathInput
              value={(action.params.imagePath as string) || ''}
              onChange={(imagePath) => onChange({ ...action.params, imagePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Save path:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ ...action.params, savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['png', 'jpg', 'bmp', 'gif', 'webp'] }, { name: 'All Files', extensions: ['*'] }]}
            />
          </div>
        </div>
      )
    case 'composite_image':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Base image:</label>
            <PathInput
              value={(action.params.basePath as string) || ''}
              onChange={(basePath) => onChange({ ...action.params, basePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Overlay image:</label>
            <PathInput
              value={(action.params.overlayPath as string) || ''}
              onChange={(overlayPath) => onChange({ ...action.params, overlayPath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>X:</label>
            <input
              type="number"
              value={(action.params.x as number) ?? 0}
              onChange={(e) => onChange({ ...action.params, x: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
            <label style={labelStyle}>Y:</label>
            <input
              type="number"
              value={(action.params.y as number) ?? 0}
              onChange={(e) => onChange({ ...action.params, y: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Save path:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ ...action.params, savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['png', 'jpg', 'bmp', 'gif', 'webp'] }, { name: 'All Files', extensions: ['*'] }]}
            />
          </div>
        </div>
      )
    case 'draw_shape':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Image path:</label>
            <PathInput
              value={(action.params.imagePath as string) || ''}
              onChange={(imagePath) => onChange({ ...action.params, imagePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Shape:</label>
            <select
              value={(action.params.shape as string) || 'rectangle'}
              onChange={(e) => onChange({ ...action.params, shape: e.target.value })}
              style={selectStyle}
            >
              <option value="rectangle">Rectangle</option>
              <option value="circle">Circle</option>
              <option value="line">Line</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>X:</label>
            <input
              type="number"
              value={(action.params.x as number) ?? 0}
              onChange={(e) => onChange({ ...action.params, x: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '70px' }}
            />
            <label style={labelStyle}>Y:</label>
            <input
              type="number"
              value={(action.params.y as number) ?? 0}
              onChange={(e) => onChange({ ...action.params, y: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '70px' }}
            />
            <label style={labelStyle}>Width:</label>
            <input
              type="number"
              value={(action.params.width as number) ?? 100}
              onChange={(e) => onChange({ ...action.params, width: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '70px' }}
            />
            <label style={labelStyle}>Height:</label>
            <input
              type="number"
              value={(action.params.height as number) ?? 100}
              onChange={(e) => onChange({ ...action.params, height: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '70px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Color:</label>
            <input
              value={(action.params.color as string) || '#FF0000'}
              onChange={(e) => onChange({ ...action.params, color: e.target.value })}
              placeholder="#FF0000"
              style={{ ...inputStyle, width: '100px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Save path:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ ...action.params, savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['png', 'jpg', 'bmp', 'gif', 'webp'] }, { name: 'All Files', extensions: ['*'] }]}
            />
          </div>
        </div>
      )
    case 'get_image_size':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Image path:</label>
            <PathInput
              value={(action.params.imagePath as string) || ''}
              onChange={(imagePath) => onChange({ ...action.params, imagePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Width variable:</label>
            <input
              value={(action.params.widthVariable as string) || ''}
              onChange={(e) => onChange({ ...action.params, widthVariable: e.target.value })}
              placeholder="imgWidth"
              style={{ ...inputStyle, width: '120px' }}
            />
            <label style={labelStyle}>Height variable:</label>
            <input
              value={(action.params.heightVariable as string) || ''}
              onChange={(e) => onChange({ ...action.params, heightVariable: e.target.value })}
              placeholder="imgHeight"
              style={{ ...inputStyle, width: '120px' }}
            />
          </div>
        </div>
      )
    case 'resize_canvas':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {imageBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Image path:</label>
            <PathInput
              value={(action.params.imagePath as string) || ''}
              onChange={(imagePath) => onChange({ ...action.params, imagePath })}
              mode="image"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Width:</label>
            <input
              type="number"
              value={(action.params.width as number) ?? 1920}
              onChange={(e) => onChange({ ...action.params, width: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
            <label style={labelStyle}>Height:</label>
            <input
              type="number"
              value={(action.params.height as number) ?? 1080}
              onChange={(e) => onChange({ ...action.params, height: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Anchor:</label>
            <select
              value={(action.params.anchor as string) || 'center'}
              onChange={(e) => onChange({ ...action.params, anchor: e.target.value })}
              style={selectStyle}
            >
              <option value="center">Center</option>
              <option value="top-left">Top Left</option>
              <option value="top-right">Top Right</option>
              <option value="bottom-left">Bottom Left</option>
              <option value="bottom-right">Bottom Right</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Background color:</label>
            <input
              value={(action.params.backgroundColor as string) || '#FFFFFF'}
              onChange={(e) => onChange({ ...action.params, backgroundColor: e.target.value })}
              placeholder="#FFFFFF"
              style={{ ...inputStyle, width: '100px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Save path:</label>
            <PathInput
              value={(action.params.savePath as string) || ''}
              onChange={(savePath) => onChange({ ...action.params, savePath })}
              mode="save"
              filters={[{ name: 'Images', extensions: ['png', 'jpg', 'bmp', 'gif', 'webp'] }, { name: 'All Files', extensions: ['*'] }]}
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
