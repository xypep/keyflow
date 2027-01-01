import { Fragment, useEffect, useMemo, useState } from 'react'
import { useSnapshots } from '../../hooks/useSnapshots'
import { actionCategory, actionName, describeAction, flattenActions } from '../../models/actionInfo'
import { deleteSnapshot, diffSnapshots, saveSnapshot, type DiffEntry, type Snapshot } from '../../services/snapshotService'
import { useMacroStore, type Macro } from '../../store/macroStore'
import { dayKey, formatAgo, formatDate, formatTime, plural } from '../../utils/format'
import { Button, CategoryIcon, Empty, Icon, confirmDialog, textDialog, toast } from '../ui'

const failed = (err: unknown) => toast('The version could not be saved', { type: 'error', description: String(err) })

const dayName = (time: number) => {
  const today = dayKey(Date.now())
  const day = dayKey(time)
  if (day === today) return 'Today'
  return day === dayKey(Date.now() - 86_400_000) ? 'Yesterday' : formatDate(time)
}

export function HistoryPanel({ macro }: { macro: Macro }) {
  const snapshots = useSnapshots(macro.id)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = snapshots.find((s) => s.id === selectedId) ?? snapshots[0]
  useEffect(() => setSelectedId(null), [macro.id])

  const create = async () => {
    const label = await textDialog({ title: 'Save this version', label: 'Name', value: `Version of ${formatTime(Date.now())}`, confirmLabel: 'Save' })
    if (label) await saveSnapshot(macro, label).catch(failed)
  }

  return (
    <div className="scr-history hs-root is-compact">
      <section className="hs-side">
        <div className="hs-side-head">
          <span className="hs-h">Versions</span>
          <span className="hs-count t-num">{snapshots.length}</span>
          <span className="grow" />
          <Button variant="ghost" size="sm" icon="plus" tip="Save the current version" onClick={() => void create()}>Snapshot</Button>
        </div>
        <div className="hs-tl-scroll scroll">
          <div className="hs-tl" role="listbox" aria-label="Versions">
            {snapshots.map((s, i) => (
              <Fragment key={s.id}>
                {(i === 0 || dayName(s.timestamp) !== dayName(snapshots[i - 1].timestamp)) && <div className="hs-day" role="presentation">{dayName(s.timestamp)}</div>}
                <button type="button" className="hs-item" role="option" aria-selected={s === selected} data-last={i === snapshots.length - 1} onClick={() => setSelectedId(s.id)}>
                  <span className="hs-rail"><span className="hs-node" /></span>
                  <span className="hs-body">
                    <span className="hs-row1"><span className="hs-label t-trunc">{s.label || 'Saved automatically'}</span></span>
                    <span className="hs-meta t-num">{formatTime(s.timestamp)} · {formatAgo(s.timestamp)}</span>
                  </span>
                </button>
              </Fragment>
            ))}
          </div>
        </div>
      </section>
      <section className="hs-main">
        {selected ? <Changes key={selected.id} snapshot={selected} macro={macro} /> : (
          <div className="hs-empty"><Empty icon="history" title="No versions yet">KeyFlow saves a version two seconds after you change the actions.</Empty></div>
        )}
      </section>
    </div>
  )
}

const SIGNS = { added: '+', removed: '−', modified: '~', unchanged: '' }

function Changes({ snapshot, macro }: { snapshot: Snapshot; macro: Macro }) {
  const [showSame, setShowSame] = useState(false)
  const entries = useMemo(() => diffSnapshots(snapshot.data, macro), [snapshot, macro])
  const count = (type: DiffEntry['type']) => entries.filter((e) => e.type === type).length
  const same = count('unchanged')
  const identical = same === entries.length

  const restore = async () => {
    const ok = await confirmDialog({
      title: 'Restore this version?',
      description: 'Name, actions, triggers and variables become what they were. Ctrl+Z takes it back.',
      confirmLabel: 'Restore',
    })
    if (!ok) return
    const { pushUndo, updateMacro } = useMacroStore.getState()
    const { name, actions, variables, triggers } = snapshot.data
    pushUndo()
    updateMacro(macro.id, { name, actions, variables, triggers })
    toast('Version restored', { type: 'success' })
  }

  return <>
    <div className="hs-head">
      <div className="hs-head-t">
        <span className="hs-head-k">Changes since</span>
        <span className="hs-head-title t-trunc">{snapshot.label || `${formatDate(snapshot.timestamp)}, ${formatTime(snapshot.timestamp)}`}</span>
        <span className="hs-head-sub t-num">{flattenActions(snapshot.data.actions).length} → {plural(flattenActions(macro.actions).length, 'action')}</span>
      </div>
      <div className="hs-head-tools">
        <Button size="sm" icon="undo" onClick={() => void restore()}>Restore</Button>
        <Button size="sm" variant="ghost" icon="trash" tip="Delete this version" onClick={() => void deleteSnapshot(macro.id, snapshot.id).catch(failed)} />
      </div>
    </div>
    <div className="hs-stats t-num">
      <span className={`hs-chip is-add ${count('added') ? '' : 'is-zero'}`}>+{count('added')} added</span>
      <span className={`hs-chip is-rem ${count('removed') ? '' : 'is-zero'}`}>−{count('removed')} removed</span>
      <span className={`hs-chip is-mod ${count('modified') ? '' : 'is-zero'}`}>~{count('modified')} changed</span>
    </div>
    <div className="card hs-card">
      <div className="hs-scroll scroll">
        <div className="hs-grid hs-grid-unified">
          {identical && !showSame && <p className="hs-identical">Same actions as now</p>}
          {entries.map((entry, i) => {
            if (entry.type === 'unchanged' && !showSame) return null
            const action = (entry.after ?? entry.before)!
            const before = entry.type === 'modified' ? describeAction(entry.before!) : ''
            const now = describeAction(action)
            return (
              <div key={`${action.id}${entry.type}`} className="hs-u" data-op={entry.type === 'unchanged' ? 'same' : entry.type}>
                <span className="hs-sign">{SIGNS[entry.type]}</span>
                <span className="hs-n t-num">{i + 1}</span>
                <span className="hs-act">
                  <CategoryIcon category={actionCategory(action.type)} size="sm" />
                  <span className="hs-name">{actionName(action.type)}</span>
                  <span className="hs-text">{before !== now && before ? <><del className="hs-del">{before}</del> <ins className="hs-ins">{now}</ins></> : entry.type === 'modified' ? `${now} (options changed)` : now}</span>
                </span>
              </div>
            )
          })}
          {same > 0 && (
            <button type="button" className="hs-fold" onClick={() => setShowSame(!showSame)}>
              <Icon name="chevrons-up-down" size={12} />{showSame ? 'Hide' : 'Show'} {plural(same, 'unchanged action')}
            </button>
          )}
        </div>
      </div>
    </div>
  </>
}
