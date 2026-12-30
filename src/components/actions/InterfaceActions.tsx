import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function InterfaceActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'type_keystroke':
      return <TypeKeystrokeConfig action={action} onChange={onChange} />
    case 'type_text':
    case 'insert_text_by_pasting':
      return <TypeTextConfig action={action} onChange={onChange} />
    case 'move_click_mouse':
      return <MoveClickMouseConfig action={action} onChange={onChange} />
    case 'press_button':
      return <PressButtonConfig action={action} onChange={onChange} />
    case 'scroll_wheel':
      return <ScrollWheelConfig action={action} onChange={onChange} />
    case 'pause':
      return <PauseConfig action={action} onChange={onChange} />
    default:
      return null
  }
}

function TypeKeystrokeConfig({ action, onChange }: ActionConfigProps) {
  const modifiers = (action.params.modifiers as string[]) || []
  const key = (action.params.key as string) || ''

  const toggleModifier = (mod: string) => {
    const newMods = modifiers.includes(mod)
      ? modifiers.filter((m) => m !== mod)
      : [...modifiers, mod]
    onChange({ modifiers: newMods })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <label style={{ fontSize: '11px', color: theme.textDim }}>Keystroke:</label>
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
        {['ctrl', 'alt', 'shift', 'win'].map((mod) => (
          <button
            key={mod}
            onClick={() => toggleModifier(mod)}
            style={{
              padding: '4px 10px',
              borderRadius: theme.radius,
              fontSize: '11px',
              fontWeight: 500,
              background: modifiers.includes(mod) ? theme.accent : theme.bgInput,
              color: modifiers.includes(mod) ? 'white' : theme.textDim,
              border: `1px solid ${modifiers.includes(mod) ? theme.accent : theme.borderLight}`,
              cursor: 'pointer',
              textTransform: 'uppercase',
            }}
          >
            {mod}
          </button>
        ))}
        <span style={{ color: theme.textDim, margin: '0 4px' }}>+</span>
        <input
          value={key}
          onChange={(e) => onChange({ key: e.target.value.toUpperCase() })}
          placeholder="Key"
          maxLength={12}
          style={{
            width: '80px',
            background: theme.bgInput,
            border: `1px solid ${theme.borderLight}`,
            borderRadius: theme.radius,
            padding: '4px 8px',
            color: theme.textBright,
            fontSize: '13px',
            textAlign: 'center',
            fontFamily: 'Consolas, monospace',
          }}
        />
      </div>
    </div>
  )
}

function TypeTextConfig({ action, onChange }: ActionConfigProps) {
  const isPaste = action.type === 'insert_text_by_pasting'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label style={{ fontSize: '11px', color: theme.textDim }}>
        {isPaste ? 'Text to insert (via clipboard paste):' : 'Text to type:'}
      </label>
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
      {isPaste && (
        <span style={{ fontSize: '11px', color: theme.textMuted }}>
          Faster than typing — sets clipboard then pastes with Ctrl+V
        </span>
      )}
    </div>
  )
}

function MoveClickMouseConfig({ action, onChange }: ActionConfigProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>X</label>
          <input
            type="number"
            value={(action.params.x as number) || 0}
            onChange={(e) => onChange({ x: parseInt(e.target.value) || 0 })}
            style={numInputStyle}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Y</label>
          <input
            type="number"
            value={(action.params.y as number) || 0}
            onChange={(e) => onChange({ y: parseInt(e.target.value) || 0 })}
            style={numInputStyle}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Button</label>
          <select
            value={(action.params.button as string) || 'left'}
            onChange={(e) => onChange({ button: e.target.value })}
            style={selectStyle}
          >
            <option value="left">Left</option>
            <option value="right">Right</option>
            <option value="middle">Middle</option>
          </select>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Click</label>
          <select
            value={(action.params.clickType as string) || 'single'}
            onChange={(e) => onChange({ clickType: e.target.value })}
            style={selectStyle}
          >
            <option value="single">Single</option>
            <option value="double">Double</option>
            <option value="none">Move only</option>
          </select>
        </div>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: theme.text, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={(action.params.relative as boolean) || false}
          onChange={(e) => onChange({ relative: e.target.checked })}
        />
        Relative to active window
      </label>
    </div>
  )
}

function PressButtonConfig({ action, onChange }: ActionConfigProps) {
  return (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label style={{ fontSize: '11px', color: theme.textDim }}>Button</label>
        <select
          value={(action.params.button as string) || 'left'}
          onChange={(e) => onChange({ button: e.target.value })}
          style={selectStyle}
        >
          <option value="left">Left</option>
          <option value="right">Right</option>
          <option value="middle">Middle</option>
        </select>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label style={{ fontSize: '11px', color: theme.textDim }}>Action</label>
        <select
          value={(action.params.action as string) || 'down'}
          onChange={(e) => onChange({ action: e.target.value })}
          style={selectStyle}
        >
          <option value="down">Press Down</option>
          <option value="up">Release Up</option>
        </select>
      </div>
    </div>
  )
}

function ScrollWheelConfig({ action, onChange }: ActionConfigProps) {
  return (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label style={{ fontSize: '11px', color: theme.textDim }}>Direction</label>
        <select
          value={(action.params.direction as string) || 'down'}
          onChange={(e) => onChange({ direction: e.target.value })}
          style={selectStyle}
        >
          <option value="up">Up</option>
          <option value="down">Down</option>
        </select>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label style={{ fontSize: '11px', color: theme.textDim }}>Lines</label>
        <input
          type="number"
          min={1}
          max={100}
          value={(action.params.amount as number) || 3}
          onChange={(e) => onChange({ amount: parseInt(e.target.value) || 3 })}
          style={numInputStyle}
        />
      </div>
    </div>
  )
}

function PauseConfig({ action, onChange }: ActionConfigProps) {
  const durationMs = (action.params.duration as number) || 1000

  return (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
      <label style={{ fontSize: '11px', color: theme.textDim }}>Wait for</label>
      <input
        type="number"
        min={0}
        step={100}
        value={durationMs}
        onChange={(e) => onChange({ duration: parseInt(e.target.value) || 0 })}
        style={{ ...numInputStyle, width: '100px' }}
      />
      <span style={{ fontSize: '12px', color: theme.textDim }}>ms</span>
      <span style={{ fontSize: '11px', color: theme.textMuted, marginLeft: '8px' }}>
        ({(durationMs / 1000).toFixed(1)}s)
      </span>
    </div>
  )
}

const numInputStyle: React.CSSProperties = {
  width: '70px',
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  padding: '4px 8px',
  color: theme.textBright,
  fontSize: '13px',
  fontFamily: 'Consolas, monospace',
}

const selectStyle: React.CSSProperties = {
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  padding: '4px 8px',
  color: theme.textBright,
  fontSize: '13px',
}
