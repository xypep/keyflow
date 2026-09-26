import { useState, createContext, useContext } from 'react'
import {
  DndContext,
  closestCenter,
  pointerWithin,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
  useDroppable,
  type CollisionDetection,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { MacroAction, useMacroStore, findActionDeep, ActionLocation } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { ActionBlock } from '../actions/ActionBlock'
import { ActionPicker } from '../common/ActionPicker'
import { getActionMeta, getCategoryColor, ActionType } from '../../models/action'

let actionIdCounter = 200

/** Context to pass macroId down to nested sortable lists */
export const MacroIdContext = createContext<string>('')

interface SequentialViewProps {
  macroId: string
  actions: MacroAction[]
}

/** Encode a container location as a string for dnd-kit data */
function encodeContainerId(containerId: string, slot: ActionLocation['slot']): string {
  return `${containerId}::${slot}`
}

/** Decode a container location string */
function decodeContainerId(encoded: string): { containerId: string; slot: ActionLocation['slot'] } {
  const [containerId, slot] = encoded.split('::')
  return { containerId, slot: slot as ActionLocation['slot'] }
}

/** Check if targetId is a descendant of parentId in the action tree */
function isDescendantOf(actions: MacroAction[], parentId: string, targetId: string): boolean {
  const parent = findActionDeep(actions, parentId)
  if (!parent) return false
  const search = (list: MacroAction[] | undefined): boolean => {
    if (!list) return false
    for (const a of list) {
      if (a.id === targetId) return true
      if (search(a.children) || search(a.thenActions) || search(a.elseActions)) return true
    }
    return false
  }
  return search(parent.action.children) || search(parent.action.thenActions) || search(parent.action.elseActions)
}

/**
 * Custom collision detection that prefers the smallest (deepest nested) droppable
 * the pointer is inside, falling back to closestCenter when pointer isn't inside any.
 */
const nestedCollisionDetection: CollisionDetection = (args) => {
  // First try pointerWithin — finds all droppables the pointer is inside
  const pointerCollisions = pointerWithin(args)

  if (pointerCollisions.length > 0) {
    // Filter out the active (dragged) item itself
    const filtered = pointerCollisions.filter((c) => c.id !== args.active.id)
    if (filtered.length > 0) {
      // Sort by bounding rect area ascending — smallest = deepest nested
      filtered.sort((a, b) => {
        const rectA = args.droppableRects.get(a.id)
        const rectB = args.droppableRects.get(b.id)
        const areaA = rectA ? rectA.width * rectA.height : Infinity
        const areaB = rectB ? rectB.width * rectB.height : Infinity
        return areaA - areaB
      })
      return [filtered[0]]
    }
  }

  // Fallback to closestCenter
  return closestCenter(args)
}

export function SequentialView({ macroId, actions }: SequentialViewProps) {
  const addAction = useMacroStore((s) => s.addAction)
  const moveActionDeep = useMacroStore((s) => s.moveActionDeep)
  const [showPicker, setShowPicker] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null)
    const { active, over } = event
    if (!over) return

    const activeActionId = active.id as string
    const overId = over.id as string

    // Same spot — no move
    if (activeActionId === overId) return

    // Get the container info from the over item's data
    const overData = over.data?.current as { containerId?: string; slot?: string; index?: number } | undefined

    // If dropping on an empty droppable zone (EmptyDropZone), insert at index 0
    if (overData?.containerId && overData?.slot && overData.index === undefined) {
      // Guard: don't drop a container into itself
      if (isDescendantOf(actions, activeActionId, overData.containerId) || activeActionId === overData.containerId) return
      moveActionDeep(
        macroId,
        activeActionId,
        overData.containerId,
        overData.slot as ActionLocation['slot'],
        0
      )
      return
    }

    // Check if overId is an encoded container::slot (from a non-empty SortableContext)
    if (overId.includes('::')) {
      const { containerId, slot } = decodeContainerId(overId)
      // Guard: don't drop a container into itself
      if (isDescendantOf(actions, activeActionId, containerId) || activeActionId === containerId) return
      // Find container to get child count and append at end
      const container = findActionDeep(actions, containerId)
      if (container) {
        const arr = slot === 'thenActions' ? container.action.thenActions
          : slot === 'elseActions' ? container.action.elseActions
          : container.action.children
        moveActionDeep(macroId, activeActionId, containerId, slot as ActionLocation['slot'], arr?.length || 0)
      }
      return
    }

    // Dropping on another action — find where that action lives and insert next to it
    const overLocation = findActionDeep(actions, overId)
    if (!overLocation) return

    const { location } = overLocation
    const activeLocation = findActionDeep(actions, activeActionId)
    if (!activeLocation) return

    // Guard: don't drop into a descendant of itself
    if (isDescendantOf(actions, activeActionId, location.containerId) || activeActionId === location.containerId) return

    // Determine target index: insert at over's position
    let targetIndex = location.index

    // If moving within the same container and from before the target, adjust index
    if (
      activeLocation.location.containerId === location.containerId &&
      activeLocation.location.slot === location.slot &&
      activeLocation.location.index < location.index
    ) {
      targetIndex = location.index
    }

    moveActionDeep(macroId, activeActionId, location.containerId, location.slot, targetIndex)
  }

  const handleAddAction = (actionType: string, defaultParams: Record<string, unknown>) => {
    // Neural Network activation can only be added to an empty macro
    if (actionType === 'activate_neural_network' && actions.length > 0) {
      return
    }
    const id = `act_${Date.now()}_${actionIdCounter++}`
    addAction(macroId, {
      id,
      type: actionType,
      params: { ...defaultParams },
    })
    setShowPicker(false)
  }

  const activeAction = activeId ? findActionDeep(actions, activeId)?.action : null

  if (actions.length === 0) {
    return (
      <>
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          color: theme.textMuted,
        }}>
          <div style={{
            width: '60px', height: '60px', borderRadius: '50%',
            border: `2px dashed ${theme.borderLight}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '24px',
          }}>
            +
          </div>
          <span style={{ fontSize: '13px' }}>No actions yet. Add your first action.</span>
          <button
            onClick={() => setShowPicker(true)}
            style={{
              padding: '8px 20px', background: theme.accent, color: 'white',
              borderRadius: theme.radius, fontSize: '13px', cursor: 'pointer',
            }}
          >
            + Add Action
          </button>
        </div>
        {showPicker && (
          <ActionPicker onSelect={handleAddAction} onClose={() => setShowPicker(false)} hideTypes={actions.length > 0 ? ['activate_neural_network'] : []} />
        )}
      </>
    )
  }

  return (
    <MacroIdContext.Provider value={macroId}>
      <DndContext
        sensors={sensors}
        collisionDetection={nestedCollisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <SortableActionList
          actions={actions}
          containerId="root"
          slot="actions"
        />

        {/* Drag overlay — the floating ghost */}
        <DragOverlay>
          {activeAction ? (
            <DragOverlayBlock action={activeAction} />
          ) : null}
        </DragOverlay>

        {/* Add action button at bottom */}
        <button
          onClick={() => setShowPicker(true)}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: '6px', padding: '8px', background: 'transparent',
            border: `1px dashed ${theme.borderLight}`, borderRadius: theme.radius,
            color: theme.textDim, fontSize: '12px', cursor: 'pointer', marginTop: '4px',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = theme.accent; e.currentTarget.style.color = theme.accent }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = theme.borderLight; e.currentTarget.style.color = theme.textDim }}
        >
          + Add Action
        </button>

        {showPicker && (
          <ActionPicker onSelect={handleAddAction} onClose={() => setShowPicker(false)} hideTypes={actions.length > 0 ? ['activate_neural_network'] : []} />
        )}
      </DndContext>
    </MacroIdContext.Provider>
  )
}

// ── Sortable action list (used at top-level and inside containers) ──

export function SortableActionList({ actions, containerId, slot }: {
  actions: MacroAction[]
  containerId: string
  slot: ActionLocation['slot']
}) {
  const droppableId = encodeContainerId(containerId, slot)

  if (actions.length === 0) {
    return <EmptyDropZone containerId={containerId} slot={slot} />
  }

  return (
    <SortableContext items={actions.map((a) => a.id)} strategy={verticalListSortingStrategy}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', minHeight: '8px' }}>
        {actions.map((action, i) => (
          <SortableActionBlock
            key={action.id}
            action={action}
            index={i}
            containerId={containerId}
            slot={slot}
          />
        ))}
      </div>
    </SortableContext>
  )
}

// ── Empty drop zone for containers with no children ──

function EmptyDropZone({ containerId, slot }: {
  containerId: string
  slot: ActionLocation['slot']
}) {
  const droppableId = encodeContainerId(containerId, slot)
  const { setNodeRef, isOver } = useDroppable({
    id: droppableId,
    data: { containerId, slot },
  })

  return (
    <div
      ref={setNodeRef}
      style={{
        padding: '8px 12px',
        color: isOver ? theme.accent : theme.textMuted,
        fontSize: '11px',
        fontStyle: 'italic',
        border: `1px dashed ${isOver ? theme.accent : 'transparent'}`,
        borderRadius: theme.radius,
        background: isOver ? `${theme.accent}11` : 'transparent',
        transition: 'all 0.15s',
        minHeight: '32px',
        display: 'flex',
        alignItems: 'center',
      }}
    >
      {isOver ? 'Drop here' : '(empty — drag actions here)'}
    </div>
  )
}

// ── Sortable wrapper around ActionBlock ──

function SortableActionBlock({ action, index, containerId, slot }: {
  action: MacroAction
  index: number
  containerId: string
  slot: ActionLocation['slot']
}) {
  const macroId = useContext(MacroIdContext)
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: action.id,
    data: { containerId, slot, index },
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : 1,
    position: 'relative',
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      {/* Drag handle indicator on the left (visual only) */}
      <div
        style={{
          position: 'absolute',
          left: '-4px',
          top: '0',
          bottom: '0',
          width: '16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: theme.textMuted,
          fontSize: '10px',
          opacity: 0,
          transition: 'opacity 0.15s',
          pointerEvents: 'none',
        }}
        className="drag-handle-indicator"
      >
        ⠿
      </div>
      <ActionBlock action={action} macroId={macroId} index={index} />
    </div>
  )
}

// ── Lightweight drag overlay (shows action name + color) ──

function DragOverlayBlock({ action }: { action: MacroAction }) {
  const meta = getActionMeta(action.type as ActionType)
  const color = meta ? getCategoryColor(meta.category) : theme.textDim

  return (
    <div style={{
      background: theme.bgPanel,
      border: `1px solid ${theme.borderFocus}`,
      borderLeft: `3px solid ${color}`,
      borderRadius: theme.radius,
      padding: '8px 12px',
      fontSize: '13px',
      fontWeight: 500,
      color: theme.textBright,
      boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
      cursor: 'grabbing',
    }}>
      {meta?.name || action.type}
    </div>
  )
}
