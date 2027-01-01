import { memo, useEffect, useMemo } from 'react'
import {
  Background, Handle, MarkerType, MiniMap, Panel, Position, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, useViewport,
  type Edge, type Node, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { actionCategory, actionName, describeAction, lanesOf } from '../../models/actionInfo'
import { describeTrigger } from '../../models/triggerInfo'
import { layoutGraph } from '../../services/graphLayout'
import { useDebugStore } from '../../store/debugStore'
import { useMacroStore, type Macro, type MacroAction } from '../../store/macroStore'
import { Button, CategoryIcon, Icon } from '../ui'

type ActionNodeType = Node<{ action: MacroAction }, 'action'>
type EndNodeType = Node<{ end: boolean; hint?: string }, 'terminal'>

// As in the style sheet
const ACTION_SIZE = { width: 208, height: 60 }
const TERMINAL_SIZE = { width: 160, height: 40 }

/** The actions as a graph: a container leads to its blocks, the last action of each leads on. */
export function buildGraph(actions: MacroAction[], hint?: string): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [{ id: 'start', type: 'terminal', position: { x: 0, y: 0 }, ...TERMINAL_SIZE, data: { end: false, hint } }]
  const edges: Edge[] = []
  interface Exit { from: string; label?: string }

  const connect = (exits: Exit[], target: string) => {
    for (const { from, label } of exits) {
      edges.push({ id: `${from}>${target}${label ? `:${label}` : ''}`, source: from, target, label })
    }
  }
  const walk = (list: MacroAction[], entries: Exit[]): Exit[] => {
    for (const action of list) {
      nodes.push({ id: action.id, type: 'action', position: { x: 0, y: 0 }, ...ACTION_SIZE, data: { action } })
      connect(entries, action.id)
      const lanes = lanesOf(action.type)
      entries = lanes.length
        ? lanes.flatMap(([slot, label]) => walk(action[slot] ?? [], [{ from: action.id, label }]))
        : [{ from: action.id }]
    }
    return entries
  }
  const last = walk(actions, [{ from: 'start' }])
  nodes.push({ id: 'end', type: 'terminal', position: { x: 0, y: 0 }, ...TERMINAL_SIZE, data: { end: true } })
  connect(last, 'end')
  return { nodes, edges }
}

const ActionNode = memo(function ActionNode({ data: { action } }: NodeProps<ActionNodeType>) {
  const selected = useMacroStore((s) => s.expandedActionId === action.id)
  const status = useMacroStore((s) => s.actionStatuses[action.id])
  const paused = useDebugStore((s) => s.active && s.currentActionId === action.id)
  const category = actionCategory(action.type)
  const summary = describeAction(action)
  return (
    <div
      className={`gv-node ${lanesOf(action.type).length ? 'is-container' : ''} ${selected ? 'is-selected' : ''}`}
      data-cat={category}
      data-id={action.id}
      data-status={paused ? 'paused' : status === 'pending' ? undefined : status}
    >
      <Handle type="target" position={Position.Top} className="gv-port is-in" isConnectable={false} />
      <CategoryIcon category={category} />
      <span className="gv-ntext">
        <span className="gv-nname t-trunc">{actionName(action.type)}</span>
        {summary && <span className="gv-nsum t-trunc">{summary}</span>}
      </span>
      <span className="gv-nstate">
        <i className="st-spin" />
        <Icon name="check" size={10} className="st-ok" />
        <Icon name="x" size={10} className="st-err" />
        <Icon name="pause" size={10} className="st-pz" />
      </span>
      <Handle type="source" position={Position.Bottom} className="gv-port is-out" isConnectable={false} />
    </div>
  )
})

const TerminalNode = memo(function TerminalNode({ data: { end, hint } }: NodeProps<EndNodeType>) {
  return (
    <div className={`gv-node gv-term ${end ? 'is-end' : 'is-start'}`}>
      {end && <Handle type="target" position={Position.Top} className="gv-port is-in" isConnectable={false} />}
      <span className="gv-term-ic"><Icon name={end ? 'check' : 'play'} size={14} /></span>
      <span className="gv-term-t"><b>{end ? 'End' : 'Start'}</b>{hint && <span className="t-trunc">{hint}</span>}</span>
      {!end && <Handle type="source" position={Position.Bottom} className="gv-port is-out" isConnectable={false} />}
    </div>
  )
})

const nodeTypes = { action: ActionNode, terminal: TerminalNode }
const miniColor = (node: Node) =>
  `color-mix(in oklab, ${node.type === 'action' ? `var(--cat-${actionCategory((node as ActionNodeType).data.action.type)})` : 'var(--gs-8)'} 70%, var(--bg-card))`
const noAttribution = { hideAttribution: true }

export function ActionGraph({ macro }: { macro: Macro }) {
  const trigger = macro.triggers.find((t) => t.enabled)
  return <ReactFlowProvider><Graph actions={macro.actions} hint={trigger && describeTrigger(trigger)} /></ReactFlowProvider>
}

function Graph({ actions, hint }: { actions: MacroAction[]; hint?: string }) {
  const select = useMacroStore((s) => s.setExpandedAction)
  const { fitView } = useReactFlow()
  const graph = useMemo(() => {
    const { nodes, edges } = buildGraph(actions, hint)
    return { nodes: layoutGraph(nodes, edges), edges }
  }, [actions, hint])
  // React Flow keeps the measured sizes in the nodes, the edges need them
  const [nodes, setNodes, onNodesChange] = useNodesState(graph.nodes)
  useEffect(() => setNodes((now) => graph.nodes.map((node) => ({ ...now.find((n) => n.id === node.id), ...node }))), [graph, setNodes])
  const count = graph.nodes.length
  useEffect(() => { requestAnimationFrame(() => void fitView({ padding: 0.15, maxZoom: 1 })) }, [count, fitView])

  return (
    <div className="gv-body">
      <ReactFlow
        className="gv-flow"
        nodes={nodes}
        edges={graph.edges}
        onNodesChange={onNodesChange}
        nodeTypes={nodeTypes}
        proOptions={noAttribution}
        defaultEdgeOptions={{ type: 'smoothstep', className: 'gv-edge', markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--gs-8)' } }}
        fitView
        fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={2}
        nodesDraggable={false}
        nodesConnectable={false}
        deleteKeyCode={null}
        onNodeClick={(_, node) => select(node.type === 'action' ? node.id : null)}
        onPaneClick={() => select(null)}
      >
        <Background gap={20} size={1.8} color="var(--gs-7)" />
        <MiniMap className="gv-mini" pannable zoomable nodeColor={miniColor} maskColor="color-mix(in oklab, var(--bg-panel) 70%, transparent)" />
        <Panel position="bottom-left"><Zoom /></Panel>
      </ReactFlow>
    </div>
  )
}

/** Shared with the agent graph */
export function Zoom() {
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  const { zoom } = useViewport()
  return (
    <div className="gv-zoom" role="group" aria-label="Zoom">
      <Button variant="ghost" size="sm" icon="zoom-out" tip="Zoom out" onClick={() => void zoomOut({ duration: 150 })} />
      <span className="gv-zoomlbl">{Math.round(zoom * 100)}%</span>
      <Button variant="ghost" size="sm" icon="zoom-in" tip="Zoom in" onClick={() => void zoomIn({ duration: 150 })} />
      <span className="divider-v" />
      <Button variant="ghost" size="sm" icon="fit" tip="Fit to view" onClick={() => void fitView({ padding: 0.15, maxZoom: 1, duration: 200 })} />
    </div>
  )
}
