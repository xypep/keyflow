import { useRef, useState } from 'react'
import { TriggerLabel } from '../components/TriggerLabel'
import { Button, Empty, Icon, PageHead, Select, Tactile, toast, type IconName } from '../components/ui'
import { flattenActions } from '../models/actionInfo'
import { SOURCES, addImportedMacros, readImportFile, type ImportPreview, type ImportSource } from '../services/importFile'
import { openMacro } from '../services/runtime'
import { useMacroStore } from '../store/macroStore'
import { useUiStore } from '../store/uiStore'
import { plural } from '../utils/format'

const ICONS: Record<ImportSource, IconName> = { keyflow: 'package', km: 'keyboard', pa: 'workflow', v1: 'history' }
const NEW_GROUP = ''

export function Import() {
  const [source, setSource] = useState<ImportSource>('keyflow')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [left, setLeft] = useState(new Set<number>())
  const [groupId, setGroupId] = useState(NEW_GROUP)
  const [over, setOver] = useState(false)
  const groups = useMacroStore((s) => s.groups)
  const picker = useRef<HTMLInputElement>(null)

  const reset = () => { setFile(null); setPreview(null); setLeft(new Set()) }
  const read = async (chosen: File | undefined) => {
    if (!chosen) return
    setLeft(new Set())
    setFile(chosen)
    try {
      const result = await readImportFile(chosen, source)
      setPreview(result)
      setSource(result.source)
    } catch (err) {
      setPreview({ source, macros: [], details: [], unsupported: 0, warnings: [], errors: [String(err)] })
    }
  }
  const choose = () => picker.current?.click()
  const macros = preview?.macros.filter((_, i) => !left.has(i)) ?? []

  const finish = () => {
    const ids = addImportedMacros(macros, groupId === NEW_GROUP ? { name: file!.name.replace(/\.\w+$/, '') } : { id: groupId })
    toast(`${plural(ids.length, 'macro')} imported`, { type: 'success', description: 'They are disabled until you switch them on.' })
    reset()
    if (ids.length === 1) openMacro(ids[0])
    else useUiStore.getState().go('macros')
  }

  return (
    <div
      className="scr-import page"
      data-over={over || undefined}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Element | null)) setOver(false) }}
      onDrop={(e) => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files[0]) }}
    >
      <PageHead icon="import" title="Import" sub="Preview first: nothing is added until you press Import" />
      <div className="page-body scroll">
        <input ref={picker} type="file" hidden accept={SOURCES[source].extensions.join(',')} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = '' }} />
        <div className="im-grid">
          <div className="im-main">
            <section className="panel" aria-labelledby="im-src-t">
              <div className="panel-head"><h2 id="im-src-t" className="panel-title">Source</h2></div>
              <div className="im-sources" role="radiogroup" aria-label="Source">
                {(Object.keys(SOURCES) as ImportSource[]).map((s) => (
                  <button key={s} type="button" className="im-source" role="radio" aria-checked={source === s} onClick={() => { setSource(s); if (preview?.source !== s) reset() }}>
                    <span className="im-source-icon"><Icon name={ICONS[s]} /></span>
                    <span className="im-source-text">
                      <span className="im-source-label">{SOURCES[s].label}</span>
                      <span className="im-ext">{SOURCES[s].extensions.join(' · ')}</span>
                      <span className="im-source-desc">{SOURCES[s].description}</span>
                    </span>
                    <span className="im-radio" />
                  </button>
                ))}
              </div>
            </section>
            {!file || !preview ? (
              <div className="card im-drop"><Empty icon="import" title="Choose a file" actions={<Button variant="primary" icon="folder" onClick={choose}>Choose file</Button>}>Or drop it here.</Empty></div>
            ) : <>
              <section className="im-ticket" aria-label="File">
                <div className="im-ticket-main">
                  <div className="im-fileicon"><Icon name="file" size={34} /></div>
                  <div className="im-fileinfo">
                    <div className="im-filename">{file.name}</div>
                    <dl className="im-meta">
                      <div><dt>Size</dt><dd>{(file.size / 1024).toFixed(1)} KB</dd></div>
                      <div><dt>Format</dt><dd>{SOURCES[preview.source].label}</dd></div>
                      {preview.details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                    </dl>
                  </div>
                  <div className="im-ticket-actions"><Button size="sm" icon="folder" onClick={choose}>Change</Button></div>
                </div>
                <div className="im-ticket-stub" aria-hidden="true"><span className="im-stub-label">Preview</span><span className="im-barcode" /></div>
              </section>
              {preview.errors.map((e) => <div key={e} className="im-safety is-error" role="alert"><Icon name="alert-circle" size={14} /><span>{e}</span></div>)}
              {preview.macros.length > 0 && <>
                <div className="im-safety" role="note"><Icon name="alert-triangle" size={14} /><span><b>Imported macros run with your permissions.</b> Check scripts and web requests before you enable them.</span></div>
                <section className="panel" aria-labelledby="im-c-t">
                  <div className="panel-head">
                    <h2 id="im-c-t" className="panel-title">Contents</h2>
                    <span className="im-counts"><span><b>{preview.macros.length}</b> {preview.macros.length === 1 ? 'macro' : 'macros'}</span></span>
                  </div>
                  <div className="card">
                    <div className="im-list">
                      {preview.macros.map((m, i) => {
                        const missing = flattenActions(m.actions).filter((a) => a.type === 'import_error').length
                        return (
                          <div key={i} className={`im-row ${left.has(i) ? 'is-off' : ''}`}>
                            <label className="check-label">
                              <input type="checkbox" className="checkbox" aria-label={`Import ${m.name}`} checked={!left.has(i)} onChange={() => setLeft((all) => { const next = new Set(all); if (!next.delete(i)) next.add(i); return next })} />
                            </label>
                            <div className="im-row-main">
                              <div className="im-row-top">
                                <span className="im-name">{m.name}</span>
                                {m.triggers.length > 0 && <span className="im-row-trig"><TriggerLabel triggers={m.triggers} /></span>}
                                <span className="im-acts">{plural(flattenActions(m.actions).length, 'action')}</span>
                                {missing > 0 && <span className="badge badge-warning">{missing} not supported</span>}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </section>
              </>}
              {preview.warnings.length > 0 && (
                <div className="im-hotkeys">
                  <div className="im-hk-head"><Icon name="info" size={14} /><b>{plural(preview.warnings.length, 'note')}</b></div>
                  {preview.warnings.map((w, i) => <div key={i} className="im-hk-row"><span className="im-hk-text">{w}</span></div>)}
                </div>
              )}
            </>}
          </div>
          <aside className="im-side" aria-label="Import">
            <section className="panel im-sum-panel">
              <div className="card card-pad">
                <div className="im-sum">
                  <SumRow icon="plus" label="Add" count={macros.length} />
                  <SumRow icon="x" label="Skip" count={left.size} />
                  <SumRow icon="alert-triangle" label="Not supported" count={preview?.unsupported ?? 0} />
                </div>
                <div className="divider" />
                <div className="field">
                  <span className="field-label">Into group</span>
                  <Select label="Into group" width="100%" value={groupId} onChange={setGroupId} options={[{ value: NEW_GROUP, label: 'New group' }, ...groups.map((g) => ({ value: g.id, label: g.name }))]} />
                </div>
              </div>
              <div className="im-actions">
                <Button disabled={!file} onClick={reset}>Cancel</Button>
                <Tactile className="im-go" variant="accent" icon="import" disabled={macros.length === 0} onClick={finish}>{macros.length ? `Import ${plural(macros.length, 'macro')}` : 'Import'}</Tactile>
              </div>
            </section>
            <p className="im-side-note"><Icon name="info" size={14} /><span>Imported macros start <b>disabled</b>.</span></p>
          </aside>
        </div>
      </div>
    </div>
  )
}

function SumRow({ icon, label, count }: { icon: IconName; label: string; count: number }) {
  return <div className={`im-sum-row ${count ? '' : 'is-zero'}`}><span><Icon name={icon} size={14} />{label}</span><b>{count}</b></div>
}
