import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { Condition, ConditionType } from '../../models/action'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function ControlFlowActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'if_then_else':
      return <ConditionConfig
        label="Execute Then actions if:"
        condition={(action.params.condition as Condition) || { type: 'true', value: '' }}
        onChange={(condition) => onChange({ condition })}
      />
    case 'repeat':
      return <RepeatConfig action={action} onChange={onChange} />
    case 'while_loop':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <ConditionConfig
            label="Repeat while:"
            condition={(action.params.condition as Condition) || { type: 'true', value: '' }}
            onChange={(condition) => onChange({ condition })}
          />
          <MaxIterationsInput
            value={(action.params.maxIterations as number) || 100}
            onChange={(maxIterations) => onChange({ maxIterations })}
          />
        </div>
      )
    case 'until_loop':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <ConditionConfig
            label="Repeat until:"
            condition={(action.params.condition as Condition) || { type: 'true', value: '' }}
            onChange={(condition) => onChange({ condition })}
          />
          <MaxIterationsInput
            value={(action.params.maxIterations as number) || 100}
            onChange={(maxIterations) => onChange({ maxIterations })}
          />
        </div>
      )
    case 'for_each':
      return <ForEachConfig action={action} onChange={onChange} />
    case 'try_catch':
      return <TryCatchInfo />
    case 'execute_macro':
      return <ExecuteMacroConfig action={action} onChange={onChange} />
    case 'cancel_macro':
      return <div style={{ color: theme.textDim, fontSize: '12px' }}>Stops the current macro immediately.</div>
    case 'comment':
      return <CommentConfig action={action} onChange={onChange} />
    case 'group':
      return <GroupConfig action={action} onChange={onChange} />
    case 'switch_case':
      return <SwitchCaseConfig action={action} onChange={onChange} />
    case 'pause_until':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <ConditionConfig
            label="Wait until:"
            condition={(action.params.condition as Condition) || { type: 'true', value: '' }}
            onChange={(condition) => onChange({ condition })}
          />
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <label style={{ fontSize: '11px', color: theme.textDim }}>Timeout (ms):</label>
            <input
              type="number"
              value={(action.params.timeout as number) || 30000}
              onChange={(e) => onChange({ timeout: parseInt(e.target.value) || 0 })}
              style={numInputStyle}
            />
            <label style={{ fontSize: '11px', color: theme.textDim }}>Check every (ms):</label>
            <input
              type="number"
              value={(action.params.checkInterval as number) || 500}
              onChange={(e) => onChange({ checkInterval: parseInt(e.target.value) || 500 })}
              style={numInputStyle}
            />
          </div>
        </div>
      )
    case 'break_from_loop':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Exit the current loop (repeat, while, until, for_each).</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'continue_loop':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Skip to the next iteration of the current loop.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'retry_this_loop':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Restart the current loop iteration.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'throw':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Error message to throw:</label>
          <input
            value={(action.params?.message as string) ?? ''}
            onChange={(e) => onChange({ ...action.params, message: e.target.value })}
            placeholder="Something went wrong..."
            style={textInputStyle}
          />
        </div>
      )
    case 'assert':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <ConditionConfig
            label="Assert that:"
            condition={(action.params?.condition as Condition) || { type: 'true', value: '' }}
            onChange={(condition) => onChange({ ...action.params, condition })}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ fontSize: '11px', color: theme.textDim }}>Message if assertion fails:</label>
            <input
              value={(action.params?.message as string) ?? ''}
              onChange={(e) => onChange({ ...action.params, message: e.target.value })}
              placeholder="Assertion failed"
              style={textInputStyle}
            />
          </div>
        </div>
      )
    case 'set_action_delay':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Delay in milliseconds between actions:</label>
          <input
            type="number"
            value={(action.params?.delay as number) ?? 0}
            onChange={(e) => onChange({ ...action.params, delay: parseInt(e.target.value) || 0 })}
            min={0}
            style={numInputStyle}
          />
        </div>
      )
    case 'execute_subroutine':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Name of the subroutine macro:</label>
          <input
            value={(action.params?.subroutineName as string) ?? ''}
            onChange={(e) => onChange({ ...action.params, subroutineName: e.target.value })}
            placeholder="My Subroutine"
            style={textInputStyle}
          />
        </div>
      )
    case 'return_from_subroutine':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Value to return:</label>
          <input
            value={(action.params?.returnValue as string) ?? ''}
            onChange={(e) => onChange({ ...action.params, returnValue: e.target.value })}
            placeholder="Return value..."
            style={textInputStyle}
          />
        </div>
      )
    case 'semaphore_lock':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Semaphore name:</label>
          <input
            value={(action.params?.semaphoreName as string) ?? ''}
            onChange={(e) => onChange({ ...action.params, semaphoreName: e.target.value })}
            placeholder="mySemaphore"
            style={textInputStyle}
          />
        </div>
      )
    case 'semaphore_unlock':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={{ fontSize: '11px', color: theme.textDim }}>Semaphore name:</label>
          <input
            value={(action.params?.semaphoreName as string) ?? ''}
            onChange={(e) => onChange({ ...action.params, semaphoreName: e.target.value })}
            placeholder="mySemaphore"
            style={textInputStyle}
          />
        </div>
      )
    default:
      return null
  }
}

// ── Condition Editor (reused by If, While, Until, PauseUntil) ──

const CONDITION_TYPES: { value: ConditionType; label: string; needsValue: boolean; needsVariable: boolean }[] = [
  { value: 'true', label: 'Always True', needsValue: false, needsVariable: false },
  { value: 'variable_equals', label: 'Variable Equals', needsValue: true, needsVariable: true },
  { value: 'variable_contains', label: 'Variable Contains', needsValue: true, needsVariable: true },
  { value: 'variable_is_empty', label: 'Variable Is Empty / No Results', needsValue: false, needsVariable: true },
  { value: 'variable_not_empty', label: 'Variable Is Not Empty / Has Results', needsValue: false, needsVariable: true },
  { value: 'clipboard_contains', label: 'Clipboard Contains', needsValue: true, needsVariable: false },
  { value: 'clipboard_equals', label: 'Clipboard Equals', needsValue: true, needsVariable: false },
  { value: 'window_title_contains', label: 'Window Title Contains', needsValue: true, needsVariable: false },
  { value: 'app_is_running', label: 'Application Is Running', needsValue: true, needsVariable: false },
  { value: 'file_exists', label: 'File Exists', needsValue: true, needsVariable: false },
]

function ConditionConfig({ label, condition, onChange }: {
  label: string
  condition: Condition
  onChange: (condition: Condition) => void
}) {
  const meta = CONDITION_TYPES.find((c) => c.value === condition.type) || CONDITION_TYPES[0]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label style={{ fontSize: '11px', color: theme.textDim }}>{label}</label>
      <select
        value={condition.type}
        onChange={(e) => onChange({ ...condition, type: e.target.value as ConditionType })}
        style={selectStyle}
      >
        {CONDITION_TYPES.map((ct) => (
          <option key={ct.value} value={ct.value}>{ct.label}</option>
        ))}
      </select>
      <div style={{ display: 'flex', gap: '8px' }}>
        {meta.needsVariable && (
          <input
            value={condition.variable || ''}
            onChange={(e) => onChange({ ...condition, variable: e.target.value })}
            placeholder="Variable name..."
            style={{ ...textInputStyle, flex: 1 }}
          />
        )}
        {meta.needsValue && (
          <input
            value={condition.value || ''}
            onChange={(e) => onChange({ ...condition, value: e.target.value })}
            placeholder={meta.value === 'app_is_running' ? 'notepad.exe' : meta.value === 'file_exists' ? 'C:\\path\\to\\file' : 'Value...'}
            style={{ ...textInputStyle, flex: 1 }}
          />
        )}
      </div>
    </div>
  )
}

function MaxIterationsInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
      <label style={{ fontSize: '11px', color: theme.textDim }}>Max iterations (safety limit):</label>
      <input
        type="number"
        min={1}
        max={10000}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value) || 100)}
        style={numInputStyle}
      />
    </div>
  )
}

// ── Individual action configs ──

function RepeatConfig({ action, onChange }: ActionConfigProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={{ fontSize: '11px', color: theme.textDim }}>Repeat</label>
        <input
          type="number"
          min={1}
          max={10000}
          value={(action.params.count as number) || 5}
          onChange={(e) => onChange({ count: parseInt(e.target.value) || 1 })}
          style={{ ...numInputStyle, width: '80px' }}
        />
        <label style={{ fontSize: '11px', color: theme.textDim }}>times</label>
      </div>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={{ fontSize: '11px', color: theme.textDim }}>Counter variable (optional):</label>
        <input
          value={(action.params.variable as string) || ''}
          onChange={(e) => onChange({ variable: e.target.value })}
          placeholder="i"
          style={{ ...textInputStyle, width: '100px' }}
        />
      </div>
    </div>
  )
}

function ForEachConfig({ action, onChange }: ActionConfigProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={{ fontSize: '11px', color: theme.textDim }}>Source:</label>
        <select
          value={(action.params.source as string) || 'lines'}
          onChange={(e) => onChange({ source: e.target.value })}
          style={selectStyle}
        >
          <option value="lines">Lines of Text</option>
          <option value="files_in_folder">Files in Folder</option>
          <option value="list_items">Comma-Separated List</option>
        </select>
      </div>
      <textarea
        value={(action.params.value as string) || ''}
        onChange={(e) => onChange({ value: e.target.value })}
        placeholder={(action.params.source as string) === 'files_in_folder' ? 'C:\\path\\to\\folder' : 'Enter items...'}
        rows={3}
        style={textareaStyle}
      />
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={{ fontSize: '11px', color: theme.textDim }}>Store each item in variable:</label>
        <input
          value={(action.params.variable as string) || 'item'}
          onChange={(e) => onChange({ variable: e.target.value })}
          placeholder="item"
          style={{ ...textInputStyle, width: '100px' }}
        />
      </div>
    </div>
  )
}

function TryCatchInfo() {
  return (
    <div style={{ color: theme.textDim, fontSize: '12px', lineHeight: 1.5 }}>
      <div>Place actions in the <strong style={{ color: theme.textBright }}>Then</strong> block to try them.</div>
      <div>If any action fails, the <strong style={{ color: theme.textBright }}>Else</strong> block runs instead.</div>
      <div style={{ marginTop: '4px', fontSize: '11px', color: theme.textMuted }}>
        The error message is stored in the <code style={{ color: theme.actionVariable }}>__error</code> variable.
      </div>
    </div>
  )
}

function ExecuteMacroConfig({ action, onChange }: ActionConfigProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label style={{ fontSize: '11px', color: theme.textDim }}>Macro name to execute:</label>
      <input
        value={(action.params.macroName as string) || ''}
        onChange={(e) => onChange({ macroName: e.target.value })}
        placeholder="Enter macro name..."
        style={textInputStyle}
      />
    </div>
  )
}

function CommentConfig({ action, onChange }: ActionConfigProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <textarea
        value={(action.params.text as string) || ''}
        onChange={(e) => onChange({ text: e.target.value })}
        placeholder="Write a note..."
        rows={2}
        style={{
          ...textareaStyle,
          fontStyle: 'italic',
          color: (action.params.color as string) || theme.actionControl,
        }}
      />
    </div>
  )
}

function GroupConfig({ action, onChange }: ActionConfigProps) {
  return (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
      <label style={{ fontSize: '11px', color: theme.textDim }}>Group name:</label>
      <input
        value={(action.params.name as string) || 'Action Group'}
        onChange={(e) => onChange({ name: e.target.value })}
        style={textInputStyle}
      />
    </div>
  )
}

function SwitchCaseConfig({ action, onChange }: ActionConfigProps) {
  const cases = (action.params.cases as { value: string }[]) || [{ value: '' }]

  const updateCase = (index: number, value: string) => {
    const newCases = [...cases]
    newCases[index] = { value }
    onChange({ cases: newCases })
  }

  const addCase = () => {
    onChange({ cases: [...cases, { value: '' }] })
  }

  const removeCase = (index: number) => {
    if (cases.length <= 1) return
    onChange({ cases: cases.filter((_, i) => i !== index) })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={{ fontSize: '11px', color: theme.textDim }}>Switch on variable:</label>
        <input
          value={(action.params.variable as string) || ''}
          onChange={(e) => onChange({ variable: e.target.value })}
          placeholder="Variable name..."
          style={{ ...textInputStyle, width: '140px' }}
        />
      </div>
      <label style={{ fontSize: '11px', color: theme.textDim, marginTop: '4px' }}>Cases:</label>
      {cases.map((c, i) => (
        <div key={i} style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <span style={{ fontSize: '11px', color: theme.textMuted, width: '40px' }}>
            {i === cases.length - 1 ? 'default' : `case`}
          </span>
          <input
            value={c.value}
            onChange={(e) => updateCase(i, e.target.value)}
            placeholder={i === cases.length - 1 ? '(default — leave empty)' : 'Match value...'}
            style={{ ...textInputStyle, flex: 1 }}
          />
          {cases.length > 1 && (
            <button
              onClick={() => removeCase(i)}
              style={{ background: 'transparent', border: 'none', color: theme.textMuted, cursor: 'pointer', fontSize: '12px' }}
            >
              x
            </button>
          )}
        </div>
      ))}
      <button
        onClick={addCase}
        style={{
          background: 'transparent',
          border: `1px dashed ${theme.borderLight}`,
          borderRadius: theme.radius,
          color: theme.textDim,
          fontSize: '11px',
          padding: '4px',
          cursor: 'pointer',
        }}
      >
        + Add Case
      </button>
    </div>
  )
}

// ── Shared styles ──

const numInputStyle: React.CSSProperties = {
  width: '80px',
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  padding: '4px 8px',
  color: theme.textBright,
  fontSize: '13px',
  fontFamily: 'Consolas, monospace',
}

const textInputStyle: React.CSSProperties = {
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  padding: '4px 8px',
  color: theme.textBright,
  fontSize: '13px',
}

const selectStyle: React.CSSProperties = {
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  padding: '4px 8px',
  color: theme.textBright,
  fontSize: '13px',
}

const textareaStyle: React.CSSProperties = {
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  padding: '8px',
  color: theme.textBright,
  fontSize: '13px',
  fontFamily: 'Consolas, monospace',
  resize: 'vertical',
  minHeight: '50px',
}
