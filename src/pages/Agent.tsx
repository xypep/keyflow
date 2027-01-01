import { memo, useCallback, useEffect, useRef, useState } from 'react'
import {
  Background, Handle, Panel, Position, ReactFlow, ReactFlowProvider, useEdgesState, useNodesState, useReactFlow,
  type Connection, type Edge, type EdgeChange, type Node, type NodeChange, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Zoom } from '../components/editor/ActionGraph'
import { Button, Empty, Field, Icon, Keys, Popover, SearchField, Select, Switch, Tabs, Tactile, toast, type IconName } from '../components/ui'
import { NN_NODE_DEFS, getNodeDef, useAgentStore, type AgentGraphNode, type NNNodeCategory, type PortDef } from '../store/agentStore'
import { useUiStore } from '../store/uiStore'

const CATEGORIES: Record<NNNodeCategory, { label: string; icon: IconName }> = {
  input: { label: 'Input', icon: 'monitor' },
  processing: { label: 'Processing', icon: 'sliders' },
  neural_network: { label: 'Neural network', icon: 'brain' },
  reward: { label: 'Reward', icon: 'star' },
  training: { label: 'Training', icon: 'gauge' },
  action: { label: 'Action', icon: 'pointer' },
  monitor: { label: 'Monitor', icon: 'chart' },
}

const DRAG_TYPE = 'application/keyflow-nn-node'
const FILTERS = [{ name: 'KeyFlow Weights', extensions: ['keyflow-weights'] }]

/** One line about the settings of a node */
function summary({ type, params: p }: Pick<AgentGraphNode, 'type' | 'params'>): string {
  const size = (list: unknown) => (Array.isArray(list) ? list.length : 0)
  switch (type) {
    case 'screen_capture': return `${p.width}×${p.height} · ${p.interval_ms} ms`
    case 'pixel_sampler': return `${size(p.coordinates)} points`
    case 'ocr_reader': return `${p.width}×${p.height} at ${p.x}, ${p.y}`
    case 'manual_input': return `${size(p.samples)} samples`
    case 'normalize': return p.range === '0_1' ? '0 to 1' : '−1 to 1'
    case 'resize': return `${p.width}×${p.height}`
    case 'dense_layer': return `${p.neurons} units · ${p.activation}`
    case 'conv_layer': return `${p.filters} × ${p.kernel_size}×${p.kernel_size} · stride ${p.stride}`
    case 'activation_fn': return String(p.activation)
    case 'dropout_layer': return `rate ${p.rate}`
    case 'output_layer': return `${p.size} outputs · ${p.activation}`
    case 'goal_node': return String(p.text)
    case 'binary_reward': return `${p.above ? 'above' : 'below'} ${p.threshold}`
    case 'custom_reward': return `× ${p.scale}, step ${p.step_penalty}`
    case 'training_config': return `${p.optimizer} · lr ${p.lr} · γ ${p.gamma}`
    case 'replay_buffer': return `${p.capacity} transitions`
    case 'policy_node': return String(p.strategy).replace('_', ' ')
    case 'action_space': return `${size(p.actions)} actions`
    case 'mouse_click': return `${p.button} at ${p.x}, ${p.y}`
    case 'mouse_move': return `to ${p.x}, ${p.y}`
    case 'key_press': return String(p.key)
    case 'heatmap_overlay': return `opacity ${p.opacity}`
    default: return ''
  }
}

export function Agent() {
  const status = useAgentStore((s) => s.status)
  return (
    <div className="scr-agent page">
      <ReactFlowProvider>
        <AgentBar />
        <div className="ag-editor">
          <Rail />
          <Stage running={status === 'running'} />
          <Inspector />
        </div>
      </ReactFlowProvider>
    </div>
  )
}

// ── Toolbar ──

const STATUS = { idle: 'Idle', starting: 'Starting', running: 'Running', paused: 'Paused', stopped: 'Stopped', error: 'Failed' }

function AgentBar() {
  const { status, metrics, metricsHistory, error, nodes, startAgent, pauseAgent, resumeAgent, resetAgent, saveWeights, loadWeights } = useAgentStore()
  const active = status === 'running' || status === 'paused' || status === 'starting'

  const weights = async (save: boolean) => {
    const { dialog } = window.keyflow
    const { cancelled, path } = await (save ? dialog.saveFile({ title: 'Save weights', filters: FILTERS }) : dialog.openFile({ title: 'Load weights', filters: FILTERS }))
    if (cancelled) return
    useAgentStore.getState().setError(null)
    await (save ? saveWeights : loadWeights)(path)
    if (!useAgentStore.getState().error) toast(save ? 'Weights saved' : 'Weights loaded', { type: 'success' })
  }

  return (
    <div className="toolbar ag-bar">
      {status === 'running'
        ? <Tactile className="ag-main" variant="light" icon="pause" onClick={() => void pauseAgent()}>Pause</Tactile>
        : status === 'paused'
          ? <Tactile className="ag-main" variant="accent" icon="play" onClick={() => void resumeAgent()}>Resume</Tactile>
          : <Tactile className="ag-main" variant="accent" icon="play" disabled={status === 'starting' || nodes.length === 0} onClick={() => void startAgent()}>Start agent</Tactile>}
      <Button icon="stop" disabled={!active} onClick={() => void resetAgent()}>Stop</Button>
      <span className="ag-status" data-status={status} role="status">
        {status === 'starting' ? <span className="spinner ag-spin" /> : <span className={`dot ${status === 'running' ? 'dot-success' : status === 'paused' ? 'dot-warning' : status === 'error' ? 'dot-danger' : ''}`} />}
        {STATUS[status]}
      </span>
      <span className="divider-v" />
      <div className="ag-stats">
        <Stat label="Episode" value={metrics.episode} />
        <Stat label="Step" value={metrics.step} />
        <Stat label="Reward" value={metrics.reward.toFixed(2)} swatch="reward" />
        <Stat label="Loss" value={metrics.loss.toFixed(4)} swatch="loss" />
        <Stat label="Random" value={`${Math.round(metrics.epsilon * 100)}%`} tip="How often the agent tries something at random (ε)" />
      </div>
      <div className={`ag-live-wrap ${metricsHistory.length < 2 ? 'is-empty' : ''}`}>
        <Lines width={132} height={28} />
        <span className="ag-live-empty">No data yet</span>
      </div>
      <span className="grow t-xs t-danger t-trunc" role="alert" title={error ?? undefined}>{error}</span>
      <Button variant="ghost" size="sm" icon="folder" tip="Load weights" aria-label="Load weights" onClick={() => void weights(false)}><span className="ag-wide">Load weights</span></Button>
      <Button variant="ghost" size="sm" icon="save" tip="Save weights" aria-label="Save weights" onClick={() => void weights(true)}><span className="ag-wide">Save weights</span></Button>
    </div>
  )
}

function Stat({ label, value, swatch, tip }: { label: string; value: string | number; swatch?: string; tip?: string }) {
  return (
    <div className="ag-stat" data-tip={tip}>
      <span className="ag-stat-label">{swatch && <i className={`ag-swatch ag-swatch-${swatch}`} />}{label}</span>
      <span className="ag-stat-val t-num">{value}</span>
    </div>
  )
}

/** Reward and loss of the last steps, each on its own scale */
function Lines({ width, height }: { width: number; height: number }) {
  const history = useAgentStore((s) => s.metricsHistory)
  const line = (key: 'reward' | 'loss') => {
    const values = history.slice(-120).map((m) => m[key])
    const min = Math.min(...values)
    const range = Math.max(...values) - min || 1
    return values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * width).toFixed(1)} ${(height - 2 - ((v - min) / range) * (height - 4)).toFixed(1)}`).join('')
  }
  return (
    <svg className="ag-live" viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
      {history.length > 1 && <><path className="ag-live-loss" d={line('loss')} /><path className="ag-live-reward" d={line('reward')} /></>}
    </svg>
  )
}

// ── Node palette ──

function Rail() {
  const [open, setOpen] = useState<{ category: NNNodeCategory | null; anchor: Element } | null>(null)
  const toggle = (category: NNNodeCategory | null) => (e: React.MouseEvent) => {
    const anchor = e.currentTarget
    setOpen((now) => (now && now.category === category ? null : { category, anchor }))
  }
  return (
    <nav className="ag-rail" aria-label="Add a node">
      <button type="button" className="ag-rail-btn" aria-label="All nodes" data-tip="All nodes" data-tip-side="right" aria-expanded={open?.category === null} onClick={toggle(null)}><Icon name="plus" /></button>
      <span className="ag-rail-sep" />
      {(Object.keys(CATEGORIES) as NNNodeCategory[]).map((c) => (
        <button key={c} type="button" className="ag-rail-btn" data-nn={c} aria-label={CATEGORIES[c].label} data-tip={CATEGORIES[c].label} data-tip-side="right" aria-expanded={open?.category === c} onClick={toggle(c)}>
          <span className="ag-rail-ic"><Icon name={CATEGORIES[c].icon} /></span>
        </button>
      ))}
      {open && <Palette key={String(open.category)} category={open.category} anchor={open.anchor} onClose={() => setOpen(null)} />}
    </nav>
  )
}

function Palette({ category, anchor, onClose }: { category: NNNodeCategory | null; anchor: Element; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const { screenToFlowPosition } = useReactFlow()
  const defs = NN_NODE_DEFS.filter((d) => (!category || d.category === category) && d.name.toLowerCase().includes(query.trim().toLowerCase()))
  const add = (type: string) => {
    const box = document.querySelector('.ag-stage')!.getBoundingClientRect()
    const { nodes, addNode } = useAgentStore.getState()
    const spot = screenToFlowPosition({ x: box.left + box.width / 2 - 86, y: box.top + box.height / 3 })
    // To the right until nothing is below it
    while (nodes.some(({ position: p }) => Math.abs(p.x - spot.x) < 180 && Math.abs(p.y - spot.y) < 110)) spot.x += 210
    addNode(type, spot)
    onClose()
  }
  return (
    <Popover anchor={anchor} placement="right-start" width={256} className="ag-pal" label="Add a node" onClose={onClose}>
      <div className="ag-pal-head"><SearchField size="sm" value={query} onChange={setQuery} placeholder={category ? CATEGORIES[category].label : 'Search nodes'} /></div>
      <div className="ag-pal-list scroll">
        {defs.map((d) => (
          <button
            key={d.type} type="button" className="menu-item" data-nn={d.category} draggable
            onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, d.type); e.dataTransfer.effectAllowed = 'move' }}
            onDragEnd={onClose}
            onClick={() => add(d.type)}
          >
            <span className="ag-rail-ic"><Icon name={CATEGORIES[d.category].icon} /></span>{d.name}
          </button>
        ))}
        {defs.length === 0 && <p className="t-xs t-muted ag-pal-none">No node found</p>}
      </div>
      <p className="ag-pal-foot t-xs t-faint">Click to add, or drag onto the canvas</p>
    </Popover>
  )
}

// ── Canvas ──

type NNFlowNode = Node<{ node: AgentGraphNode }, 'nn'>

const PORTS: Record<PortDef['type'], { label: string; color: string }> = {
  image: { label: 'image', color: 'var(--nn-input)' },
  float_arr: { label: 'float[]', color: 'var(--nn-training)' },
  float: { label: 'float', color: 'var(--nn-reward)' },
  action: { label: 'action', color: 'var(--nn-action)' },
  config: { label: 'config', color: 'var(--gs-9)' },
  metrics: { label: 'metrics', color: 'var(--nn-monitor)' },
}

/** Nodes without declared ports can be connected to anything. */
const ANY = { id: '', name: '', type: 'config' as const }

const NNNode = memo(function NNNode({ data: { node }, selected, dragging }: NodeProps<NNFlowNode>) {
  const def = getNodeDef(node.type)!
  const text = summary(node)
  const inputs = def.inputs.length ? def.inputs : def.outputs.length ? [] : [{ ...ANY, id: 'in' }]
  const outputs = def.outputs.length ? def.outputs : def.inputs.length ? [] : [{ ...ANY, id: 'out' }]
  return (
    <div className={`ag-node ${dragging ? 'is-dragging' : ''}`} data-nn={def.category} data-id={node.id} aria-pressed={selected}>
      <div className="ag-node-head">
        <span className="ag-node-ic"><Icon name={CATEGORIES[def.category].icon} /></span>
        <span className="ag-node-name t-trunc">{def.name}</span>
      </div>
      <div className="ag-ports">
        {Array.from({ length: Math.max(inputs.length, outputs.length) }, (_, i) => (
          <div key={i} className="ag-prow">
            {inputs[i] && <Handle id={inputs[i].id} type="target" position={Position.Left} className="ag-port ag-port-in" style={{ '--pc': PORTS[inputs[i].type].color } as React.CSSProperties} />}
            <span className="ag-plabel">{inputs[i]?.name}</span>
            <span className="ag-plabel">{outputs[i]?.name}</span>
            {outputs[i] && <Handle id={outputs[i].id} type="source" position={Position.Right} className="ag-port ag-port-out" style={{ '--pc': PORTS[outputs[i].type].color } as React.CSSProperties} />}
          </div>
        ))}
      </div>
      {text && <div className="ag-node-sum t-trunc">{text}</div>}
    </div>
  )
})

const nodeTypes = { nn: NNNode }
const noAttribution = { hideAttribution: true }

function portOf(nodeId: string | null, handle: string | null | undefined, side: 'inputs' | 'outputs'): PortDef | undefined {
  const node = useAgentStore.getState().nodes.find((n) => n.id === nodeId)
  return node && getNodeDef(node.type)?.[side].find((p) => p.id === handle)
}

/** Only ports of the same kind fit together, and nothing twice. */
export function canConnect({ source, target, sourceHandle, targetHandle }: Connection | Edge): boolean {
  if (source === target) return false
  const from = portOf(source, sourceHandle, 'outputs')
  const to = portOf(target, targetHandle, 'inputs')
  if (from && to && from.type !== to.type) return false
  return !useAgentStore.getState().edges.some((e) => e.source === source && e.target === target && e.sourceHandle === sourceHandle && e.targetHandle === targetHandle)
}

function Stage({ running }: { running: boolean }) {
  const store = useAgentStore()
  const [nodes, setNodes, onNodesChange] = useNodesState<NNFlowNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const { screenToFlowPosition } = useReactFlow()
  const [over, setOver] = useState(false)

  useEffect(() => {
    setNodes((now) => store.nodes.map((node) => ({
      ...now.find((n) => n.id === node.id), id: node.id, type: 'nn', position: node.position, data: { node }, selected: node.id === store.selectedNodeId,
    })))
  }, [store.nodes, store.selectedNodeId, setNodes])
  useEffect(() => {
    setEdges(store.edges.map((e) => ({
      ...e, animated: running,
      style: { stroke: `color-mix(in oklab, ${PORTS[portOf(e.source, e.sourceHandle, 'outputs')?.type ?? 'config'].color} 55%, var(--gs-8))` },
    })))
  }, [store.edges, running, setEdges])

  const nodesChanged = useCallback((changes: NodeChange<NNFlowNode>[]) => {
    onNodesChange(changes)
    const { updateNodePosition, removeNode } = useAgentStore.getState()
    for (const c of changes) {
      if (c.type === 'position' && c.position && !c.dragging) updateNodePosition(c.id, c.position)
      else if (c.type === 'remove') removeNode(c.id)
    }
  }, [onNodesChange])
  const edgesChanged = useCallback((changes: EdgeChange[]) => {
    onEdgesChange(changes)
    for (const c of changes) if (c.type === 'remove') useAgentStore.getState().removeEdge(c.id)
  }, [onEdgesChange])

  return (
    <div
      className={`ag-stage ${over ? 'is-drop' : ''}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); setOver(true) } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false)
        const type = e.dataTransfer.getData(DRAG_TYPE)
        if (type) store.addNode(type, screenToFlowPosition({ x: e.clientX - 86, y: e.clientY - 16 }))
      }}
    >
      <ReactFlow
        className="ag-flow"
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        proOptions={noAttribution}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        fitView={store.nodes.length > 0}
        fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={2}
        snapToGrid
        snapGrid={[10, 10]}
        deleteKeyCode={['Delete', 'Backspace']}
        isValidConnection={canConnect}
        onNodesChange={nodesChanged}
        onEdgesChange={edgesChanged}
        onConnect={(c) => store.addEdge({
          id: `edge_${crypto.randomUUID()}`, source: c.source, target: c.target,
          sourceHandle: c.sourceHandle ?? undefined, targetHandle: c.targetHandle ?? undefined,
        })}
        onNodeClick={(_, node) => store.selectNode(node.id)}
        onNodeDragStart={(_, node) => store.selectNode(node.id)}
        onPaneClick={() => store.selectNode(null)}
      >
        <Background gap={20} size={1.8} color="var(--gs-6)" />
        <Panel position="bottom-right"><Zoom /></Panel>
      </ReactFlow>
      {store.nodes.length === 0 && (
        <div className="ag-start"><Empty icon="network" title="Build an agent">Add nodes from the bar on the left, then connect the ports of the same colour. An agent needs inputs, a network that ends in an output layer, and actions.</Empty></div>
      )}
      <div className="ag-legend" aria-hidden="true">
        {Object.values(PORTS).map((p) => <span key={p.label} className="ag-legend-item" style={{ '--pc': p.color } as React.CSSProperties}><i className="ag-pdot" />{p.label}</span>)}
      </div>
    </div>
  )
}

// ── Inspector ──

function Inspector() {
  const emergencyKey = useUiStore((s) => s.emergencyKey)
  const [tab, setTab] = useState<'node' | 'training'>('node')
  const node = useAgentStore((s) => s.nodes.find((n) => n.id === s.selectedNodeId))
  const id = node?.id
  useEffect(() => { if (id) setTab('node') }, [id])
  return (
    <aside className="ag-insp" aria-label="Details">
      <div className="ag-insp-tabs"><Tabs label="Details" value={tab} onChange={setTab} tabs={[{ value: 'node', label: 'Node' }, { value: 'training', label: 'Training' }]} /></div>
      <div className="ag-insp-body scroll" role="tabpanel">
        {tab === 'training' ? <Training /> : node ? <NodeSettings key={node.id} node={node} /> : (
          <div className="ag-empty">
            <Empty icon="pointer" title="No node selected">Click a node to see its settings.</Empty>
            <Shortcut label="Connect">Drag from port to port</Shortcut>
            <Shortcut label="Delete the selection"><Keys keys="Delete" /></Shortcut>
            <Shortcut label="Stop everything">{emergencyKey && <Keys keys={emergencyKey} />}</Shortcut>
          </div>
        )}
      </div>
    </aside>
  )
}

function Shortcut({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="ag-sc"><span>{label}</span><span>{children}</span></div>
}

function Training() {
  const { metrics, metricsHistory, weightsPath } = useAgentStore()
  const rows: [string, string][] = [
    ['Episode', String(metrics.episode)], ['Step', String(metrics.step)], ['Reward', metrics.reward.toFixed(3)],
    ['Reward in this episode', metrics.cumulative_reward.toFixed(2)], ['Loss', metrics.loss.toFixed(5)], ['Random moves (ε)', `${Math.round(metrics.epsilon * 100)} %`],
  ]
  return <>
    <div className="card card-pad">
      <div className="t-label">Reward and loss</div>
      {metricsHistory.length > 1 ? <Lines width={240} height={80} /> : <p className="t-xs t-muted">Start the agent to see how it learns.</p>}
    </div>
    <div className="card card-pad">
      {rows.map(([label, value]) => <Shortcut key={label} label={label}><b className="t-num">{value}</b></Shortcut>)}
    </div>
    {weightsPath && <p className="t-xs t-muted t-trunc" title={weightsPath}>Weights: {weightsPath}</p>}
  </>
}

const CHOICES: Record<string, [string, string][]> = {
  activation: [['relu', 'ReLU'], ['sigmoid', 'Sigmoid'], ['tanh', 'Tanh'], ['softmax', 'Softmax'], ['none', 'None']],
  optimizer: [['adam', 'Adam'], ['sgd', 'SGD']],
  strategy: [['epsilon_greedy', 'Epsilon greedy'], ['greedy', 'Greedy'], ['softmax', 'Softmax']],
  button: [['left', 'Left'], ['right', 'Right'], ['double', 'Double']],
  range: [['0_1', '0 to 1'], ['-1_1', '−1 to 1']],
}

const JSON_HINTS: Record<string, string> = {
  coordinates: 'Pixels as [[x, y], …]',
  actions: 'e.g. [{"type":"key_press","key":"space"},{"type":"noop"}]',
}

function NodeSettings({ node }: { node: AgentGraphNode }) {
  const def = getNodeDef(node.type)!
  const { updateNodeParams, removeNode } = useAgentStore.getState()
  return <>
    <div className="ag-node-title" data-nn={def.category}>
      <span className="ag-rail-ic"><Icon name={CATEGORIES[def.category].icon} /></span>
      <span className="grow"><b>{def.name}</b><span className="t-xs t-muted">{CATEGORIES[def.category].label}</span></span>
      <Button variant="ghost" size="sm" icon="trash" tip="Delete node" onClick={() => removeNode(node.id)} />
    </div>
    <div className="card card-pad form-stack">
      {Object.entries(def.defaultParams).map(([key, initial]) => (
        <Param key={key} name={key} initial={initial} value={node.params[key] ?? initial} onChange={(value) => updateNodeParams(node.id, { [key]: value })} />
      ))}
      {Object.keys(def.defaultParams).length === 0 && <p className="t-xs t-muted">This node has no settings.</p>}
    </div>
  </>
}

function Param({ name, initial, value, onChange }: { name: string; initial: unknown; value: unknown; onChange: (value: unknown) => void }) {
  const words = name.replace(/_/g, ' ')
  const label = words[0].toUpperCase() + words.slice(1)
  if (CHOICES[name]) {
    return <div className="field"><span className="field-label">{label}</span><Select label={label} width="100%" value={String(value)} options={CHOICES[name].map(([v, l]) => ({ value: v, label: l }))} onChange={onChange} /></div>
  }
  if (typeof initial === 'boolean') return <Switch label={label} showLabel checked={Boolean(value)} onChange={onChange} />
  if (typeof initial === 'number') {
    return <Field label={label}>{(id) => <input id={id} className="input" type="number" step={Number.isInteger(initial) && initial > 1 ? 1 : 'any'} value={Number(value)} onChange={(e) => onChange(parseFloat(e.target.value) || 0)} />}</Field>
  }
  if (typeof initial === 'string') return <Field label={label}>{(id) => <input id={id} className="input" value={String(value)} onChange={(e) => onChange(e.target.value)} />}</Field>
  return <JsonParam label={label} hint={JSON_HINTS[name]} value={value} onChange={onChange} />
}

/** Keeps what is typed until it is a valid list. */
function JsonParam({ label, hint, value, onChange }: { label: string; hint?: string; value: unknown; onChange: (value: unknown) => void }) {
  const [text, setText] = useState(() => JSON.stringify(value))
  const [valid, setValid] = useState(true)
  const latest = useRef(onChange)
  latest.current = onChange
  const change = (next: string) => {
    setText(next)
    try {
      const parsed: unknown = JSON.parse(next)
      setValid(Array.isArray(parsed))
      if (Array.isArray(parsed)) latest.current(parsed)
    } catch {
      setValid(false)
    }
  }
  return (
    <Field label={label} hint={valid ? hint : 'Not a valid list yet, the last valid one is used'}>
      {(id) => <textarea id={id} className="textarea t-mono" rows={4} spellCheck={false} aria-invalid={!valid} value={text} onChange={(e) => change(e.target.value)} />}
    </Field>
  )
}
