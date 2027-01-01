import { createContext, useContext, useMemo, useState, type KeyboardEvent } from 'react'
import {
  closestCenter, DndContext, DragOverlay, PointerSensor, pointerWithin, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { actionCategory, actionName, describeAction, flattenActions, lanesOf, type Slot } from '../../models/actionInfo'
import { createAction } from '../../models/createAction'
import { useDebugStore } from '../../store/debugStore'
import { findActionDeep, useMacroStore, type ActionLocation, type Macro, type MacroAction } from '../../store/macroStore'
import { ActionConfig } from '../actions/ActionConfig'
import { Button, CategoryIcon, Icon, Keys } from '../ui'
import type { PickerRequest } from './ActionPicker'

interface ListContext {
  macroId: string
  numbers: Map<string, number>
  openIds: Set<string>
  select: (id: string) => void
  toggleOpen: (id: string) => void
  pick: (request: PickerRequest) => void
}

const Context = createContext<ListContext>(null!)

interface Place { containerId: string; slot: ActionLocation['slot'] }

const contains = (parent: MacroAction, id: string) => flattenActions([parent]).some((a) => a.id === id)

/** The innermost target below the pointer, otherwise the nearest one */
const innermost: CollisionDetection = (args) => {
  const area = (id: string | number) => {
    const rect = args.droppableRects.get(id)
    return rect ? rect.width * rect.height : Infinity
  }
  const below = pointerWithin(args).filter((c) => c.id !== args.active.id).sort((a, b) => area(a.id) - area(b.id))
  return below.length ? [below[0]] : closestCenter(args)
}

interface ActionListProps {
  macro: Macro
  /** The side panel shows the settings of the selected action */
  panelOpen: boolean
  pick: (request: PickerRequest) => void
}

export function ActionList({ macro, panelOpen, pick }: ActionListProps) {
  const { addAction, moveActionDeep, setExpandedAction } = useMacroStore.getState()
  const [openIds, setOpenIds] = useState(new Set<string>())
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const numbers = useMemo(() => new Map(flattenActions(macro.actions).map((a, i) => [a.id, i + 1])), [macro.actions])

  const toggleOpen = (id: string) => setOpenIds((all) => {
    const next = new Set(all)
    if (!next.delete(id)) next.add(id)
    return next
  })
  const select = (id: string) => {
    const selected = useMacroStore.getState().expandedActionId === id
    if (!panelOpen) toggleOpen(id)
    setExpandedAction(selected && (panelOpen || openIds.has(id)) ? null : id)
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDraggedId(null)
    const moved = findActionDeep(macro.actions, String(active.id))
    if (!over || !moved || over.id === active.id) return
    // An empty block names its place, an action stands in one
    const target = (over.data.current as Place | undefined)?.containerId
      ? { ...(over.data.current as Place), index: 0 }
      : findActionDeep(macro.actions, String(over.id))?.location
    if (!target || contains(moved.action, target.containerId)) return
    moveActionDeep(macro.id, moved.action.id, target.containerId, target.slot, target.index)
  }

  const dragged = draggedId ? findActionDeep(macro.actions, draggedId)?.action : undefined
  return (
    <Context.Provider value={{ macroId: macro.id, numbers, openIds, select, toggleOpen, pick }}>
      {macro.actions.length === 0 ? (
        <div className="mc-aempty">
          <span className="mc-aempty-art"><Icon name="zap" size={20} /></span>
          <b>No actions yet</b>
          <span>Actions run one after the other, from top to bottom.</span>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={innermost}
          onDragStart={(e) => setDraggedId(String(e.active.id))}
          onDragCancel={() => setDraggedId(null)}
          onDragEnd={onDragEnd}
        >
          <Actions actions={macro.actions} root />
          <DragOverlay dropAnimation={null} className="scr-macros al-ghost-wrap">
            {dragged && <div className="al-item" data-cat={actionCategory(dragged.type)}><div className="al-card"><span className="al-stripe" /><Head action={dragged} /></div></div>}
          </DragOverlay>
        </DndContext>
      )}
      <button
        type="button"
        className="mc-addbig"
        id="add-action"
        aria-haspopup="dialog"
        onClick={(e) => pick({ anchor: e.currentTarget, onPick: (type) => addAction(macro.id, createAction(type)) })}
      >
        <Icon name="plus" />
        <span>Add action</span>
        <span className="mc-addbig-k"><Keys keys="A" /></span>
      </button>
    </Context.Provider>
  )
}

function Actions({ actions, root }: { actions: MacroAction[]; root?: boolean }) {
  return (
    <SortableContext items={actions.map((a) => a.id)} strategy={verticalListSortingStrategy}>
      <div className={`al-list ${root ? 'al-root' : ''}`} role={root ? 'tree' : 'group'} aria-label={root ? 'Actions' : undefined}>
        {actions.map((action) => <Item key={action.id} action={action} />)}
      </div>
    </SortableContext>
  )
}

function EmptyLane({ containerId, slot }: { containerId: string; slot: Slot }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${containerId}::${slot}`, data: { containerId, slot } satisfies Place })
  return <div ref={setNodeRef} className="al-list al-drop" data-over={isOver} />
}

function Item({ action }: { action: MacroAction }) {
  const { macroId, openIds, pick } = useContext(Context)
  const selected = useMacroStore((s) => s.expandedActionId === action.id)
  const status = useMacroStore((s) => s.actionStatuses[action.id])
  const paused = useDebugStore((s) => s.active && s.currentActionId === action.id)
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: action.id })
  const lanes = lanesOf(action.type)
  const shown = paused ? 'paused' : status === 'pending' ? undefined : status
  return (
    <div
      ref={setNodeRef}
      className={['al-item', lanes.length && 'is-container', selected && 'is-selected', isDragging && 'is-drag-source'].filter(Boolean).join(' ')}
      data-id={action.id}
      data-type={action.type}
      data-cat={actionCategory(action.type)}
      data-selected={selected}
      data-status={shown}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      role="none"
    >
      <div className="al-card">
        <span className="al-stripe" aria-hidden="true" />
        <Head action={action} listeners={listeners} />
        {openIds.has(action.id) && <ActionConfig action={action} macroId={macroId} className="is-entering" />}
      </div>
      {lanes.length > 0 && (
        <div className="al-lanes">
          {lanes.map(([slot, label]) => (
            <div key={slot} className="al-lane" data-slot={slot}>
              <div className="al-lane-head"><span className="al-lane-tag">{label}</span></div>
              {action[slot]?.length ? <Actions actions={action[slot]} /> : <EmptyLane containerId={action.id} slot={slot} />}
              <button
                type="button"
                className="al-lane-add"
                aria-haspopup="dialog"
                onClick={(e) => pick({
                  anchor: e.currentTarget,
                  onPick: (type) => useMacroStore.getState().addActionToContainer(macroId, createAction(type), action.id, slot, action[slot]?.length ?? 0),
                })}
              >
                <Icon name="plus" size={12} />
                <span>Add to {label.toLowerCase()}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Head({ action, listeners }: { action: MacroAction; listeners?: ReturnType<typeof useSortable>['listeners'] }) {
  const { macroId, numbers, openIds, select, toggleOpen } = useContext(Context)
  const { removeAction, duplicateAction } = useMacroStore.getState()
  const selected = useMacroStore((s) => s.expandedActionId === action.id)
  const open = openIds.has(action.id)
  const summary = describeAction(action)

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(action.id) }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey) {
      e.preventDefault()
      const heads = [...document.querySelectorAll<HTMLElement>('.al-root .al-head')]
      heads[heads.indexOf(e.currentTarget as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
    }
  }

  return (
    <div
      className="al-head"
      role="treeitem"
      tabIndex={selected || numbers.get(action.id) === 1 ? 0 : -1}
      aria-selected={selected}
      aria-expanded={open}
      {...listeners}
      onClick={() => select(action.id)}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => {
        if (e.button !== 1) return
        e.preventDefault()
        removeAction(macroId, action.id)
      }}
    >
      <span className="al-grip" aria-hidden="true"><Icon name="grip" /></span>
      <span className="al-num">{numbers.get(action.id)}</span>
      <CategoryIcon category={actionCategory(action.type)} />
      <span className="al-text">
        <span className="al-name">{actionName(action.type)}</span>
        {summary && <span className="al-sum t-trunc">{summary}</span>}
      </span>
      <span className="al-state">
        <i className="st-spin" />
        <Icon name="check" size={12} className="st-ok" />
        <Icon name="x" size={12} className="st-err" />
        <Icon name="pause" size={12} className="st-pz" />
      </span>
      <span className="al-tools" onPointerDown={(e) => e.stopPropagation()}>
        <Button variant="ghost" size="sm" icon="copy" tip="Duplicate" tipKeys="Ctrl+D" tabIndex={-1} onClick={(e) => { e.stopPropagation(); duplicateAction(macroId, action.id) }} />
        <Button variant="ghost" size="sm" icon="trash" tip="Delete" tipKeys="Del" tabIndex={-1} onClick={(e) => { e.stopPropagation(); removeAction(macroId, action.id) }} />
      </span>
      <button
        type="button"
        className="al-chev"
        tabIndex={-1}
        aria-label={open ? 'Hide options' : 'Show options here'}
        data-tip={open ? 'Hide options' : 'Show options here'}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); toggleOpen(action.id) }}
      >
        <Icon name="chevron-down" />
      </button>
    </div>
  )
}
