import { create } from 'zustand'

// ── NN Node Types ──

export type NNNodeCategory =
  | 'input'
  | 'processing'
  | 'neural_network'
  | 'reward'
  | 'training'
  | 'action'
  | 'monitor'

export const NN_CATEGORY_COLORS: Record<NNNodeCategory, string> = {
  input: '#3794ff',
  processing: '#888888',
  neural_network: '#c586c0',
  reward: '#cca700',
  training: '#4ec9b0',
  action: '#ce9178',
  monitor: '#4ec9b0',
}

export interface NNNodeDef {
  type: string
  name: string
  category: NNNodeCategory
  defaultParams: Record<string, unknown>
  inputs: PortDef[]
  outputs: PortDef[]
}

export interface PortDef {
  id: string
  name: string
  type: 'image' | 'float_arr' | 'float' | 'action' | 'config' | 'metrics'
}

export const PORT_COLORS: Record<string, string> = {
  image: '#3794ff',
  float_arr: '#4ec9b0',
  float: '#cca700',
  action: '#f44747',
  config: '#888888',
  metrics: '#4ec9b0',
}

// ── All 25 Node Type Definitions ──

export const NN_NODE_DEFS: NNNodeDef[] = [
  // Input
  {
    type: 'screen_capture', name: 'Screen Capture', category: 'input',
    defaultParams: { x: 0, y: 0, width: 400, height: 400, interval_ms: 300 },
    inputs: [],
    outputs: [{ id: 'image', name: 'Image', type: 'image' }],
  },
  {
    type: 'pixel_sampler', name: 'Pixel Sampler', category: 'input',
    defaultParams: { coordinates: [] },
    inputs: [],
    outputs: [{ id: 'values', name: 'Values', type: 'float_arr' }],
  },
  {
    type: 'ocr_reader', name: 'OCR Reader', category: 'input',
    defaultParams: { x: 0, y: 0, width: 200, height: 50 },
    inputs: [],
    outputs: [{ id: 'value', name: 'Value', type: 'float' }],
  },
  {
    type: 'manual_input', name: 'Manual Input', category: 'input',
    defaultParams: { samples: [[0,0],[0,1],[1,0],[1,1]], labels: [[0],[1],[1],[0]] },
    inputs: [],
    outputs: [{ id: 'data', name: 'Data', type: 'float_arr' }],
  },
  // Processing
  {
    type: 'normalize', name: 'Normalize', category: 'processing',
    defaultParams: { range: '0_1' },
    inputs: [{ id: 'input', name: 'Input', type: 'float_arr' }],
    outputs: [{ id: 'output', name: 'Output', type: 'float_arr' }],
  },
  {
    type: 'flatten', name: 'Flatten', category: 'processing',
    defaultParams: {},
    inputs: [{ id: 'input', name: 'Input', type: 'image' }],
    outputs: [{ id: 'output', name: 'Output', type: 'float_arr' }],
  },
  {
    type: 'grayscale', name: 'Grayscale', category: 'processing',
    defaultParams: {},
    inputs: [{ id: 'input', name: 'Input', type: 'image' }],
    outputs: [{ id: 'output', name: 'Output', type: 'image' }],
  },
  {
    type: 'resize', name: 'Resize', category: 'processing',
    defaultParams: { width: 84, height: 84 },
    inputs: [{ id: 'input', name: 'Input', type: 'image' }],
    outputs: [{ id: 'output', name: 'Output', type: 'image' }],
  },
  // Neural Network
  {
    type: 'dense_layer', name: 'Dense Layer', category: 'neural_network',
    defaultParams: { neurons: 128, activation: 'relu' },
    inputs: [{ id: 'input', name: 'Input', type: 'float_arr' }],
    outputs: [{ id: 'output', name: 'Output', type: 'float_arr' }],
  },
  {
    type: 'conv_layer', name: 'Conv Layer', category: 'neural_network',
    defaultParams: { filters: 32, kernel_size: 3, stride: 1, padding: 0, activation: 'relu' },
    inputs: [{ id: 'input', name: 'Input', type: 'float_arr' }],
    outputs: [{ id: 'output', name: 'Output', type: 'float_arr' }],
  },
  {
    type: 'activation_fn', name: 'Activation', category: 'neural_network',
    defaultParams: { activation: 'relu' },
    inputs: [{ id: 'input', name: 'Input', type: 'float_arr' }],
    outputs: [{ id: 'output', name: 'Output', type: 'float_arr' }],
  },
  {
    type: 'dropout_layer', name: 'Dropout', category: 'neural_network',
    defaultParams: { rate: 0.5 },
    inputs: [{ id: 'input', name: 'Input', type: 'float_arr' }],
    outputs: [{ id: 'output', name: 'Output', type: 'float_arr' }],
  },
  {
    type: 'output_layer', name: 'Output Layer', category: 'neural_network',
    defaultParams: { size: 3, activation: 'none' },
    inputs: [{ id: 'input', name: 'Input', type: 'float_arr' }],
    outputs: [{ id: 'output', name: 'Output', type: 'float_arr' }],
  },
  // Reward
  {
    type: 'goal_node', name: 'Goal', category: 'reward',
    defaultParams: { text: 'Maximize cookies per second' },
    inputs: [],
    outputs: [{ id: 'reward', name: 'Reward', type: 'float' }],
  },
  {
    type: 'delta_reward', name: 'Delta Reward', category: 'reward',
    defaultParams: {},
    inputs: [{ id: 'value', name: 'Value', type: 'float' }],
    outputs: [{ id: 'reward', name: 'Reward', type: 'float' }],
  },
  {
    type: 'binary_reward', name: 'Binary Reward', category: 'reward',
    defaultParams: { threshold: 0.5, above: true },
    inputs: [{ id: 'value', name: 'Value', type: 'float' }],
    outputs: [{ id: 'reward', name: 'Reward', type: 'float' }],
  },
  {
    type: 'custom_reward', name: 'Custom Reward', category: 'reward',
    defaultParams: { scale: 1.0, step_penalty: -0.01 },
    inputs: [{ id: 'value', name: 'Value', type: 'float' }],
    outputs: [{ id: 'reward', name: 'Reward', type: 'float' }],
  },
  // Training
  {
    type: 'training_config', name: 'Training Config', category: 'training',
    defaultParams: {
      lr: 0.001, gamma: 0.99, batch_size: 32,
      optimizer: 'adam', epsilon_start: 1.0, epsilon_end: 0.01, epsilon_decay: 0.995,
      action_cooldown_ms: 100,
    },
    inputs: [],
    outputs: [{ id: 'config', name: 'Config', type: 'config' }],
  },
  {
    type: 'replay_buffer', name: 'Replay Buffer', category: 'training',
    defaultParams: { capacity: 10000 },
    inputs: [],
    outputs: [{ id: 'config', name: 'Config', type: 'config' }],
  },
  {
    type: 'policy_node', name: 'Policy', category: 'training',
    defaultParams: { strategy: 'epsilon_greedy', epsilon_start: 1.0, epsilon_end: 0.01, epsilon_decay: 0.995 },
    inputs: [{ id: 'q_values', name: 'Q-Values', type: 'float_arr' }],
    outputs: [{ id: 'action', name: 'Action', type: 'action' }],
  },
  // Action
  {
    type: 'action_space', name: 'Action Space', category: 'action',
    defaultParams: { actions: [] },
    inputs: [{ id: 'action', name: 'Action', type: 'action' }],
    outputs: [],
  },
  {
    type: 'mouse_click', name: 'Mouse Click', category: 'action',
    defaultParams: { x: 0, y: 0, button: 'left' },
    inputs: [], outputs: [],
  },
  {
    type: 'mouse_move', name: 'Mouse Move', category: 'action',
    defaultParams: { x: 0, y: 0 },
    inputs: [], outputs: [],
  },
  {
    type: 'key_press', name: 'Key Press', category: 'action',
    defaultParams: { key: 'space' },
    inputs: [], outputs: [],
  },
  // Monitor
  {
    type: 'reward_chart', name: 'Reward Chart', category: 'monitor',
    defaultParams: { window_size: 100 },
    inputs: [{ id: 'metrics', name: 'Metrics', type: 'metrics' }],
    outputs: [],
  },
  {
    type: 'action_log', name: 'Action Log', category: 'monitor',
    defaultParams: { max_entries: 50 },
    inputs: [{ id: 'metrics', name: 'Metrics', type: 'metrics' }],
    outputs: [],
  },
  {
    type: 'loss_display', name: 'Loss Display', category: 'monitor',
    defaultParams: { window_size: 100 },
    inputs: [{ id: 'metrics', name: 'Metrics', type: 'metrics' }],
    outputs: [],
  },
  {
    type: 'heatmap_overlay', name: 'Heatmap Overlay', category: 'monitor',
    defaultParams: { opacity: 0.5 },
    inputs: [{ id: 'image', name: 'Image', type: 'image' }, { id: 'activations', name: 'Activations', type: 'float_arr' }],
    outputs: [],
  },
]

export function getNodeDef(type: string): NNNodeDef | undefined {
  return NN_NODE_DEFS.find(d => d.type === type)
}

// ── Agent Metrics ──

export interface AgentMetrics {
  episode: number
  step: number
  reward: number
  cumulative_reward: number
  loss: number
  epsilon: number
}

// ── Agent Graph Node (instance on canvas) ──

export interface AgentGraphNode {
  id: string
  type: string        // matches NNNodeDef.type
  params: Record<string, unknown>
  position: { x: number; y: number }
}

export interface AgentGraphEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string
  targetHandle?: string
}

// ── Agent Store ──

type AgentStatus = 'idle' | 'starting' | 'running' | 'paused' | 'stopped' | 'error'

interface AgentStore {
  // Graph data
  nodes: AgentGraphNode[]
  edges: AgentGraphEdge[]

  // Agent state
  status: AgentStatus
  metrics: AgentMetrics
  metricsHistory: AgentMetrics[]
  error: string | null

  // Selected node for property panel
  selectedNodeId: string | null

  // Training data save path
  weightsPath: string
  trainingDataPath: string

  // Actions
  addNode: (type: string, position: { x: number; y: number }) => void
  removeNode: (id: string) => void
  updateNodeParams: (id: string, params: Record<string, unknown>) => void
  updateNodePosition: (id: string, position: { x: number; y: number }) => void
  addEdge: (edge: AgentGraphEdge) => void
  removeEdge: (id: string) => void
  selectNode: (id: string | null) => void
  clearGraph: () => void
  loadGraph: (nodes: AgentGraphNode[], edges: AgentGraphEdge[]) => void

  // Agent control
  startAgent: () => Promise<void>
  pauseAgent: () => Promise<void>
  resumeAgent: () => Promise<void>
  resetAgent: () => Promise<void>
  saveWeights: (path: string) => Promise<void>
  loadWeights: (path: string) => Promise<void>

  // Metrics
  updateMetrics: (metrics: AgentMetrics) => void
  setStatus: (status: AgentStatus) => void
  setError: (error: string | null) => void
}

let nextNodeId = 1
function genNodeId() {
  return `nn_${Date.now()}_${nextNodeId++}`
}

export const useAgentStore = create<AgentStore>((set, get) => ({
  nodes: [],
  edges: [],
  status: 'idle',
  metrics: { episode: 0, step: 0, reward: 0, cumulative_reward: 0, loss: 0, epsilon: 1.0 },
  metricsHistory: [],
  error: null,
  selectedNodeId: null,
  weightsPath: '',
  trainingDataPath: '',

  addNode: (type, position) => {
    const def = getNodeDef(type)
    if (!def) return
    const node: AgentGraphNode = {
      id: genNodeId(),
      type,
      params: { ...def.defaultParams },
      position,
    }
    set(s => ({ nodes: [...s.nodes, node] }))
  },

  removeNode: (id) => set(s => ({
    nodes: s.nodes.filter(n => n.id !== id),
    edges: s.edges.filter(e => e.source !== id && e.target !== id),
    selectedNodeId: s.selectedNodeId === id ? null : s.selectedNodeId,
  })),

  updateNodeParams: (id, params) => set(s => ({
    nodes: s.nodes.map(n => n.id === id ? { ...n, params: { ...n.params, ...params } } : n),
  })),

  updateNodePosition: (id, position) => set(s => ({
    nodes: s.nodes.map(n => n.id === id ? { ...n, position } : n),
  })),

  addEdge: (edge) => set(s => ({
    edges: [...s.edges, edge],
  })),

  removeEdge: (id) => set(s => ({
    edges: s.edges.filter(e => e.id !== id),
  })),

  selectNode: (id) => set({ selectedNodeId: id }),

  clearGraph: () => set({
    nodes: [],
    edges: [],
    selectedNodeId: null,
    status: 'idle',
    metrics: { episode: 0, step: 0, reward: 0, cumulative_reward: 0, loss: 0, epsilon: 1.0 },
    metricsHistory: [],
    error: null,
  }),

  loadGraph: (nodes, edges) => set({
    nodes,
    edges,
    selectedNodeId: null,
  }),

  // ── Agent Control ──

  startAgent: async () => {
    const { nodes, edges } = get()
    set({ status: 'starting', error: null, metricsHistory: [] })

    // Convert to the graph format the Rust engine expects
    const graphNodes = nodes.map(n => ({
      id: n.id,
      type: n.type,
      params: n.params,
    }))
    const graphEdges = edges.map(e => ({
      source: e.source,
      target: e.target,
      source_handle: e.sourceHandle,
      target_handle: e.targetHandle,
    }))

    try {
      await window.keyflow.engine.call('start_agent', {
        nodes: graphNodes,
        edges: graphEdges,
      })
      set({ status: 'running' })
    } catch (err: any) {
      set({ status: 'error', error: err?.message || String(err) })
    }
  },

  pauseAgent: async () => {
    try {
      await window.keyflow.engine.call('pause_agent')
      set({ status: 'paused' })
    } catch (err: any) {
      set({ error: err?.message || String(err) })
    }
  },

  resumeAgent: async () => {
    try {
      await window.keyflow.engine.call('resume_agent')
      set({ status: 'running' })
    } catch (err: any) {
      set({ error: err?.message || String(err) })
    }
  },

  resetAgent: async () => {
    try {
      await window.keyflow.engine.call('reset_agent')
      set({
        status: 'idle',
        metrics: { episode: 0, step: 0, reward: 0, cumulative_reward: 0, loss: 0, epsilon: 1.0 },
        metricsHistory: [],
        error: null,
      })
    } catch (err: any) {
      set({ error: err?.message || String(err) })
    }
  },

  saveWeights: async (path) => {
    try {
      await window.keyflow.engine.call('save_weights', { path })
      set({ weightsPath: path })
    } catch (err: any) {
      set({ error: err?.message || String(err) })
    }
  },

  loadWeights: async (path) => {
    try {
      await window.keyflow.engine.call('load_weights', { path })
      set({ weightsPath: path })
    } catch (err: any) {
      set({ error: err?.message || String(err) })
    }
  },

  updateMetrics: (metrics) => set(s => ({
    metrics,
    metricsHistory: [...s.metricsHistory.slice(-499), metrics],
  })),

  setStatus: (status) => set({ status }),
  setError: (error) => set({ error }),
}))
