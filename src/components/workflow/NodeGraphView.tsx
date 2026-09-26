import { useMemo, useCallback, useEffect, useRef } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  type Node,
  type Edge,
  type NodeTypes,
  type Connection,
  type OnNodesChange,
  type OnEdgesChange,
  type OnConnect,
  useNodesState,
  useEdgesState,
  useReactFlow,
  addEdge,
  applyNodeChanges,
  applyEdgeChanges,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { MacroAction, useMacroStore } from '../../store/macroStore'
import { useAgentStore, type AgentGraphNode, type AgentGraphEdge, getNodeDef, PORT_COLORS } from '../../store/agentStore'
import { ActionNode } from './ActionNode'
import { NNNode } from './NNNode'
import { NodePalette } from './NodePalette'
import { NNPropertyPanel } from './NNPropertyPanel'
import { AgentToolbar } from './AgentToolbar'
import { layoutGraph } from '../../services/graphLayout'
import { theme } from '../../styles/theme'

interface NodeGraphViewProps {
  macroId: string
  actions: MacroAction[]
}

const nodeTypes: NodeTypes = {
  action: ActionNode,
  nn: NNNode,
}

const CONTAINER_ACTIONS = new Set([
  'if_then_else', 'repeat', 'while_loop', 'until_loop',
  'for_each', 'try_catch', 'group', 'switch_case',
])

function getNodeSummary(action: MacroAction): string {
  const p = action.params
  switch (action.type) {
    case 'set_clipboard_text': {
      const t = (p.text as string) || ''
      return t.length > 25 ? `"${t.slice(0, 25)}..."` : t ? `"${t}"` : ''
    }
    case 'type_keystroke': {
      const mods = (p.modifiers as string[]) || []
      const key = (p.key as string) || '?'
      return mods.length ? `${mods.join('+')}+${key}` : key
    }
    case 'type_text':
    case 'insert_text_by_pasting': {
      const t = (p.text as string) || ''
      return t.length > 25 ? `"${t.slice(0, 25)}..."` : t ? `"${t}"` : ''
    }
    case 'pause': {
      const ms = (p.duration as number) || 0
      return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`
    }
    case 'repeat':
      return `${p.count || 5}x`
    case 'if_then_else':
    case 'while_loop':
    case 'until_loop': {
      const c = p.condition as Record<string, unknown> | undefined
      return c ? `${c.type}` : ''
    }
    case 'for_each':
      return `${p.source} -> ${p.variable || 'item'}`
    case 'comment':
      return (p.text as string) || ''
    case 'execute_macro':
      return (p.macroName as string) || ''
    case 'set_variable':
      return `${p.variable || '?'} = "${p.value || ''}"`
    case 'execute_shell_script':
      return `[${p.shell || 'ps'}]`
    case 'execute_javascript':
      return 'JS'
    default:
      return ''
  }
}

function buildGraph(actions: MacroAction[]): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = []
  const edges: Edge[] = []
  let nodeCounter = 0

  const startId = '__start__'
  nodes.push({
    id: startId,
    type: 'action',
    position: { x: 0, y: 0 },
    data: { label: 'Start', actionType: '__start__', summary: '', index: -1, isContainer: false },
  })

  function processActions(
    actionList: MacroAction[], parentId: string, sourceHandle?: string, branchLabel?: string,
  ): string {
    let prevId = parentId
    actionList.forEach((action, i) => {
      const nodeId = `action-${nodeCounter++}`
      nodes.push({
        id: nodeId,
        type: 'action',
        position: { x: 0, y: 0 },
        data: {
          label: action.type, actionType: action.type,
          macroActionId: action.id,
          summary: getNodeSummary(action), index: i,
          isContainer: CONTAINER_ACTIONS.has(action.type),
          branchLabel: i === 0 ? branchLabel : undefined,
        },
      })
      edges.push({
        id: `edge-${prevId}-${nodeId}`,
        source: prevId, target: nodeId,
        sourceHandle: prevId === parentId ? sourceHandle : undefined,
        animated: false,
        style: { stroke: theme.borderLight, strokeWidth: 1.5 },
      })
      if (CONTAINER_ACTIONS.has(action.type)) {
        if (action.type === 'if_then_else' || action.type === 'try_catch') {
          const thenLabel = action.type === 'try_catch' ? 'Try' : 'Then'
          const elseLabel = action.type === 'try_catch' ? 'Catch' : 'Else'
          const thenHandle = action.type === 'try_catch' ? 'try' : 'then'
          const catchHandle = action.type === 'try_catch' ? 'catch' : 'else'
          if (action.thenActions?.length) processActions(action.thenActions, nodeId, thenHandle, thenLabel)
          if (action.elseActions?.length) processActions(action.elseActions, nodeId, catchHandle, elseLabel)
        } else if (action.children?.length) {
          processActions(action.children, nodeId, undefined, 'Body')
        }
      }
      prevId = nodeId
    })
    return prevId
  }

  const lastId = processActions(actions, startId)

  const endId = '__end__'
  nodes.push({
    id: endId,
    type: 'action',
    position: { x: 0, y: 0 },
    data: { label: 'End', actionType: '__end__', summary: '', index: -1, isContainer: false },
  })
  edges.push({
    id: actions.length > 0 ? `edge-${lastId}-${endId}` : `edge-${startId}-${endId}`,
    source: actions.length > 0 ? lastId : startId,
    target: endId,
    style: { stroke: theme.borderLight, strokeWidth: 1.5 },
  })

  return { nodes, edges }
}

export function NodeGraphView(props: NodeGraphViewProps) {
  return (
    <ReactFlowProvider>
      <NodeGraphViewInner {...props} />
    </ReactFlowProvider>
  )
}

function NodeGraphViewInner({ macroId, actions }: NodeGraphViewProps) {
  // Check if the macro has an "Activate Neural Network" action
  const nnActive = useMemo(() => {
    const findNN = (acts: MacroAction[]): boolean =>
      acts.some(a =>
        a.type === 'activate_neural_network'
        || (a.children && findNN(a.children))
        || (a.thenActions && findNN(a.thenActions))
        || (a.elseActions && findNN(a.elseActions))
      )
    return findNN(actions)
  }, [actions])

  // ── Macro action graph (auto-laid-out from action tree) ──
  const { actionNodes, actionEdges } = useMemo(() => {
    const { nodes: rawNodes, edges } = buildGraph(actions)
    const laid = layoutGraph(rawNodes, edges)
    return { actionNodes: laid, actionEdges: edges }
  }, [actions])

  // ── NN agent graph (free-form, user-placed) ──
  const nnNodes = useAgentStore(s => s.nodes)
  const nnEdges = useAgentStore(s => s.edges)
  const addNNNode = useAgentStore(s => s.addNode)
  const addNNEdge = useAgentStore(s => s.addEdge)
  const removeNNNode = useAgentStore(s => s.removeNode)
  const removeNNEdge = useAgentStore(s => s.removeEdge)
  const updateNodePosition = useAgentStore(s => s.updateNodePosition)
  const selectNode = useAgentStore(s => s.selectNode)
  const selectedNodeId = useAgentStore(s => s.selectedNodeId)

  // Merge both sets of nodes (NN nodes only if activated)
  const allNodes: Node[] = useMemo(() => {
    const macroNodes = actionNodes
    if (!nnActive) return macroNodes
    const nnFlowNodes: Node[] = nnNodes.map(n => ({
      id: n.id,
      type: 'nn',
      position: n.position,
      data: { nnType: n.type, params: n.params },
      selected: n.id === selectedNodeId,
    }))
    return [...macroNodes, ...nnFlowNodes]
  }, [actionNodes, nnNodes, selectedNodeId, nnActive])

  const allEdges: Edge[] = useMemo(() => {
    if (!nnActive) return actionEdges
    const nnFlowEdges: Edge[] = nnEdges.map(e => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle,
      animated: true,
      style: { stroke: theme.accent, strokeWidth: 2 },
    }))
    return [...actionEdges, ...nnFlowEdges]
  }, [actionEdges, nnEdges])

  const [nodes, setNodes, onNodesChange] = useNodesState(allNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(allEdges)

  // Sync when allNodes/allEdges change
  useEffect(() => { setNodes(allNodes) }, [allNodes])
  useEffect(() => { setEdges(allEdges) }, [allEdges])

  // Handle new connections between NN nodes
  const onConnect: OnConnect = useCallback((connection: Connection) => {
    const edge: AgentGraphEdge = {
      id: `edge_${Date.now()}`,
      source: connection.source!,
      target: connection.target!,
      sourceHandle: connection.sourceHandle || undefined,
      targetHandle: connection.targetHandle || undefined,
    }
    addNNEdge(edge)
  }, [addNNEdge])

  // Handle node changes — sync position and deletion back to stores
  const removeAction = useMacroStore(s => s.removeAction)

  const isNNNodeId = useCallback((id: string) => {
    return !id.startsWith('__') && !id.startsWith('action-')
  }, [])

  // Check if a graph node is the activate_neural_network action
  const isNNActivationNode = useCallback((nodeId: string) => {
    const node = nodes.find(n => n.id === nodeId)
    return node?.type === 'action' && (node.data as any)?.actionType === 'activate_neural_network'
  }, [nodes])

  const handleNodesChange: OnNodesChange = useCallback((changes) => {
    // Allow removal of NN nodes and the activate_neural_network action node
    const filtered = changes.filter(c => {
      if (c.type === 'remove') {
        return isNNNodeId(c.id) || isNNActivationNode(c.id)
      }
      return true
    })
    onNodesChange(filtered)

    for (const change of filtered) {
      if (change.type === 'position' && change.position && 'id' in change && isNNNodeId(change.id)) {
        updateNodePosition(change.id, change.position)
      } else if (change.type === 'remove') {
        if (isNNNodeId(change.id)) {
          removeNNNode(change.id)
        } else if (isNNActivationNode(change.id)) {
          // Remove the activate_neural_network action from the macro
          const node = nodes.find(n => n.id === change.id)
          const macroActionId = (node?.data as any)?.macroActionId
          if (macroActionId) {
            removeAction(macroId, macroActionId)
          }
        }
      }
    }
  }, [onNodesChange, updateNodePosition, removeNNNode, isNNNodeId, isNNActivationNode, removeAction, macroId, nodes])

  // Handle node click for selection
  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    if (node.type === 'nn') {
      selectNode(node.id)
    } else {
      selectNode(null)
    }
  }, [selectNode])

  // Handle pane click to deselect
  const onPaneClick = useCallback(() => {
    selectNode(null)
  }, [selectNode])

  // Handle drop from palette
  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }, [])

  const reactFlowWrapper = useRef<HTMLDivElement>(null)
  const { screenToFlowPosition } = useReactFlow()

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    const nodeType = e.dataTransfer.getData('application/keyflow-nn-node')
    if (!nodeType) return

    // Convert screen coords to flow coords (accounts for zoom/pan)
    const position = screenToFlowPosition({
      x: e.clientX,
      y: e.clientY,
    })
    addNNNode(nodeType, position)
  }, [addNNNode, screenToFlowPosition])

  // Handle delete key for NN edges
  const handleEdgesChange: OnEdgesChange = useCallback((changes) => {
    onEdgesChange(changes)
    for (const change of changes) {
      if (change.type === 'remove' && !change.id.startsWith('edge-')) {
        removeNNEdge(change.id)
      }
    }
  }, [onEdgesChange, removeNNEdge])

  // Listen for agent metrics events
  useEffect(() => {
    const updateMetrics = useAgentStore.getState().updateMetrics
    const setStatus = useAgentStore.getState().setStatus
    const setError = useAgentStore.getState().setError

    const unsub = window.keyflow.engine.onEvent((event: string, data: unknown) => {
      const d = data as Record<string, unknown>
      if (event === 'agent:metrics') {
        updateMetrics(d as any)
      } else if (event === 'agent:status') {
        const status = d.status as string
        if (status === 'stopped' || status === 'finished') setStatus('stopped')
      } else if (event === 'agent:error') {
        setError(d.error as string)
      }
    })
    return unsub
  }, [])

  const proOptions = useMemo(() => ({ hideAttribution: true }), [])

  const handleAddFromPalette = useCallback((type: string, _position: { x: number; y: number }) => {
    // Place at center of current viewport instead of hardcoded position
    const wrapper = reactFlowWrapper.current
    if (wrapper) {
      const bounds = wrapper.getBoundingClientRect()
      const center = screenToFlowPosition({
        x: bounds.left + bounds.width / 2,
        y: bounds.top + bounds.height / 2,
      })
      addNNNode(type, center)
    } else {
      addNNNode(type, _position)
    }
  }, [addNNNode, screenToFlowPosition])

  return (
    <div style={{ display: 'flex', width: '100%', height: '100%' }}>
      {nnActive && <NodePalette onAddNode={handleAddFromPalette} />}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {nnActive && <AgentToolbar />}
        <div
          ref={reactFlowWrapper}
          style={{ flex: 1 }}
          onDragOver={nnActive ? onDragOver : undefined}
          onDrop={nnActive ? onDrop : undefined}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={nnActive ? onConnect : undefined}
            onNodeClick={nnActive ? onNodeClick : undefined}
            onPaneClick={nnActive ? onPaneClick : undefined}
            nodeTypes={nodeTypes}
            proOptions={proOptions}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.2}
            maxZoom={3}
            defaultEdgeOptions={{
              type: 'smoothstep',
              animated: nnActive,
            }}
            deleteKeyCode={nnActive ? 'Delete' : undefined}
            snapToGrid={nnActive}
            snapGrid={[10, 10]}
          >
            <Background color={theme.border} gap={20} size={1} />
            <Controls
              showInteractive={false}
              style={{
                background: theme.bgPanel,
                border: `1px solid ${theme.border}`,
                borderRadius: theme.radius,
              }}
            />
            <MiniMap
              style={{
                background: theme.bgPanel,
                border: `1px solid ${theme.border}`,
              }}
              maskColor="rgba(0,0,0,0.3)"
              nodeColor={(node) => {
                if (node.type === 'nn') {
                  const def = getNodeDef((node.data as any).nnType)
                  return def ? (PORT_COLORS as any)[def.category] || theme.borderLight : theme.borderLight
                }
                return theme.borderLight
              }}
            />
          </ReactFlow>
        </div>
      </div>
      {nnActive && <NNPropertyPanel />}
    </div>
  )
}
