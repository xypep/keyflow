import { useState } from 'react'
import { Button, CategoryIcon, Empty, Icon, PageHead, SearchField, Select, Tactile, toast, type IconName } from '../components/ui'
import { CATEGORY_LABELS, actionCategory, actionName, describeAction, flattenActions } from '../models/actionInfo'
import { TRIGGERS, describeTrigger } from '../models/triggerInfo'
import { createFromTemplate, templates, type Template } from '../services/templateService'
import { openMacro } from '../services/runtime'
import { useMacroStore } from '../store/macroStore'
import { plural } from '../utils/format'

const ICONS: Record<Template['category'], IconName> = { Text: 'type', Files: 'folder', Windows: 'window', Productivity: 'sparkles', System: 'cpu' }
const CATEGORIES = Object.keys(ICONS) as Template['category'][]

const use = (template: Template, groupId?: string) => {
  openMacro(createFromTemplate(template, groupId))
  toast(`“${template.name}” created`, { type: 'success', description: 'It is disabled until you switch it on.' })
}

export function Templates() {
  const [category, setCategory] = useState<Template['category'] | null>(null)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(templates[0].id)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = templates.filter((t) => (!category || t.category === category) && words.every((w) => `${t.name} ${t.description}`.toLowerCase().includes(w)))
  const selected = shown.find((t) => t.id === selectedId) ?? shown[0]

  const move = (e: React.KeyboardEvent, t: Template) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (e.key === 'Enter') use(t)
    if (!step) return
    e.preventDefault()
    const next = shown[shown.indexOf(t) + step]
    if (!next) return
    setSelectedId(next.id)
    document.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus()
  }

  return (
    <div className="scr-templates page">
      <PageHead icon="template" title="Templates" sub={`${templates.length} starting points in ${CATEGORIES.length} categories`}>
        <SearchField className="tp-search" value={query} onChange={setQuery} placeholder="Search templates" />
      </PageHead>
      <div className="tp-layout">
        <div className="tp-left scroll">
          <div className="tp-toolbar">
            <div className="tp-chips" role="toolbar" aria-label="Category">
              <button type="button" className="chip" aria-pressed={!category} onClick={() => setCategory(null)}>All<span className="tp-chip-n">{templates.length}</span></button>
              {CATEGORIES.map((c) => (
                <button key={c} type="button" className="chip" aria-pressed={category === c} onClick={() => setCategory(c)}>
                  <Icon name={ICONS[c]} size={12} />{c}<span className="tp-chip-n">{templates.filter((t) => t.category === c).length}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="tp-grid" role="listbox" aria-label="Templates">
            {shown.length === 0 && <div className="tp-empty"><Empty icon="search" title="No template found" actions={<Button onClick={() => { setQuery(''); setCategory(null) }}>Show all</Button>} /></div>}
            {shown.map((t) => {
              const actions = flattenActions(t.actions)
              return (
                <div key={t.id} className="card card-link tp-card" role="option" aria-selected={t === selected} tabIndex={t === selected ? 0 : -1} data-id={t.id} onClick={() => setSelectedId(t.id)} onDoubleClick={() => use(t)} onKeyDown={(e) => move(e, t)}>
                  <div className="tp-card-top"><span className="tp-icon"><Icon name={ICONS[t.category]} /></span><span className="tp-card-cat">{t.category}</span></div>
                  <div className="tp-card-name">{t.name}</div>
                  <p className="tp-card-desc">{t.description}</p>
                  <div className="tp-card-foot">
                    <span className="tp-cats">{[...new Set(actions.map((a) => actionCategory(a.type)))].map((c) => <span key={c} className="cat-dot" data-cat={c} title={CATEGORY_LABELS[c]} />)}</span>
                    <span>{plural(actions.length, 'action')}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <div className="tp-right scroll">{selected && <Preview key={selected.id} template={selected} />}</div>
      </div>
    </div>
  )
}

function Preview({ template }: { template: Template }) {
  const groups = useMacroStore((s) => s.groups)
  const [groupId, setGroupId] = useState(groups[0]?.id)
  const actions = flattenActions(template.actions)
  return (
    <aside className="tp-preview" aria-label={template.name}>
      <div className="panel tp-pv">
        <div className="card tp-pv-card">
          <div className="tp-pv-head">
            <span className="tp-icon tp-icon-lg"><Icon name={ICONS[template.category]} /></span>
            <div><h2 className="tp-pv-name">{template.name}</h2><div className="tp-pv-meta">{template.category}</div></div>
          </div>
          <p className="tp-pv-desc">{template.description}</p>
          <div className="tp-pv-label">Trigger</div>
          {template.triggers.map((t) => (
            <div key={t.id} className="tp-trigger"><span className="tp-trigger-icon"><Icon name={TRIGGERS[t.type].icon} size={14} /></span><span>{TRIGGERS[t.type].label}</span><span className="spacer" /><span className="t-xs t-muted">{describeTrigger(t)}</span></div>
          ))}
          <div className="tp-pv-label">Actions · {actions.length}</div>
          <ol className="tp-steps">
            {actions.map((a, i) => (
              <li key={a.id} className="tp-step" data-cat={actionCategory(a.type)}>
                <span className="tp-step-n">{i + 1}</span>
                <CategoryIcon category={actionCategory(a.type)} size="sm" />
                <span className="tp-step-text"><span className="tp-step-name">{actionName(a.type)}</span><span className="tp-step-desc">{describeAction(a)}</span></span>
              </li>
            ))}
          </ol>
          {groups.length > 0 && <>
            <div className="tp-pv-label">Group</div>
            <Select label="Group" size="sm" width="100%" value={groupId} options={groups.map((g) => ({ value: g.id, label: g.name }))} onChange={setGroupId} />
          </>}
        </div>
        <div className="tp-pv-foot">
          <Tactile className="tp-use" variant="accent" icon="plus" onClick={() => use(template, groupId)}>Use template</Tactile>
          <p className="tp-pv-hint">Created <b>disabled</b> · or double-click a card</p>
        </div>
      </div>
    </aside>
  )
}
