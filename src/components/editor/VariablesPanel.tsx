import { useState } from 'react'
import { useDebugStore } from '../../store/debugStore'
import { useMacroStore, type Macro } from '../../store/macroStore'
import { Button } from '../ui'

export function VariablesPanel({ macro }: { macro: Macro }) {
  const { addVariable, updateVariable, deleteVariable } = useMacroStore.getState()
  const [name, setName] = useState('')
  const debugging = useDebugStore((s) => s.active && s.macroId === macro.id)
  const taken = macro.variables.some((v) => v.name === name.trim())
  const add = () => {
    if (!name.trim() || taken) return
    addVariable(macro.id, name.trim())
    setName('')
  }
  return (
    <div className="pn-col">
      {debugging && <LiveValues />}
      <div className="pn-bhead">
        <h3 className="pn-h3">Variables</h3>
        <p className="pn-sub">Their values at the start of a run. Use them as <code className="inline">%name%</code>.</p>
      </div>
      {macro.variables.length > 0 && (
        <div className="vr-plist" role="list">
          {macro.variables.map((variable, i) => (
            <div key={i} className="vr-prow" role="listitem">
              <div className="vr-ptop">
                <input className="input input-sm input-mono vr-pname" aria-label="Name" spellCheck={false} value={variable.name} onChange={(e) => updateVariable(macro.id, i, { name: e.target.value })} />
                <Button variant="ghost" size="sm" icon="trash" tip={`Delete ${variable.name}`} onClick={() => deleteVariable(macro.id, i)} />
              </div>
              <input className="input input-sm input-mono" aria-label={`Value of ${variable.name}`} placeholder="Empty" spellCheck={false} value={variable.value} onChange={(e) => updateVariable(macro.id, i, { value: e.target.value })} />
            </div>
          ))}
        </div>
      )}
      <div className="vr-add">
        <div className="input-wrap mc-varwrap">
          <span className="mc-pct">%</span>
          <input className="input input-sm input-mono" aria-label="New variable" placeholder="New variable" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add() }} />
        </div>
        <Button size="sm" icon="plus" disabled={!name.trim() || taken} onClick={add}>Add</Button>
      </div>
      {taken && <p className="pn-sub">There is already a variable with this name.</p>}
    </div>
  )
}

/** What the variables contain while the debugger waits */
function LiveValues() {
  const variables = useDebugStore((s) => s.variables)
  const entries = Object.entries(variables)
  return (
    <section className="pn-dbg" aria-label="Values now">
      <h3 className="pn-h3">Values now</h3>
      {entries.length === 0 ? <p className="pn-sub">No variable has a value yet.</p> : (
        <div className="mc-insp">
          {entries.map(([key, value]) => (
            <div key={key} className="mc-insp-var">
              <span className="mc-insp-k" title={key}>{key}</span>
              <span className={`mc-insp-v ${value ? '' : 'is-empty'}`} title={value}>{value || 'empty'}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
