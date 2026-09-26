import { type AgentGraphNode, type AgentGraphEdge } from '../store/agentStore'

interface AgentTemplate {
  name: string
  description: string
  nodes: AgentGraphNode[]
  edges: AgentGraphEdge[]
}

let _id = 1
const id = () => `tpl_${_id++}`

export const AGENT_TEMPLATES: AgentTemplate[] = [
  {
    name: 'Cookie Clicker Agent',
    description: 'Learns to maximize cookies per second by clicking and buying upgrades.',
    nodes: [
      // Input pipeline
      { id: id(), type: 'screen_capture', params: { x: 0, y: 0, width: 400, height: 400, interval_ms: 300 }, position: { x: 0, y: 0 } },
      { id: id(), type: 'grayscale', params: {}, position: { x: 0, y: 100 } },
      { id: id(), type: 'resize', params: { width: 84, height: 84 }, position: { x: 0, y: 180 } },
      { id: id(), type: 'flatten', params: {}, position: { x: 0, y: 260 } },
      // NN layers
      { id: id(), type: 'dense_layer', params: { neurons: 512, activation: 'relu' }, position: { x: 0, y: 340 } },
      { id: id(), type: 'dense_layer', params: { neurons: 256, activation: 'relu' }, position: { x: 0, y: 420 } },
      { id: id(), type: 'output_layer', params: { size: 3, activation: 'none' }, position: { x: 0, y: 500 } },
      // Policy -> Actions
      { id: id(), type: 'policy_node', params: { strategy: 'epsilon_greedy', epsilon_start: 1.0, epsilon_end: 0.1, epsilon_decay: 0.995 }, position: { x: 0, y: 580 } },
      { id: id(), type: 'action_space', params: {
        actions: [
          { type: 'mouse_click', x: 200, y: 300, button: 'left' },
          { type: 'mouse_click', x: 350, y: 200, button: 'left' },
          { type: 'noop' },
        ],
      }, position: { x: 0, y: 660 } },
      // Reward pipeline
      { id: id(), type: 'ocr_reader', params: { x: 10, y: 10, width: 200, height: 40 }, position: { x: 300, y: 0 } },
      { id: id(), type: 'delta_reward', params: {}, position: { x: 300, y: 100 } },
      // Training config
      { id: id(), type: 'training_config', params: { lr: 0.001, gamma: 0.99, batch_size: 32, optimizer: 'adam', epsilon_start: 1.0, epsilon_end: 0.1, epsilon_decay: 0.995, action_cooldown_ms: 100 }, position: { x: 300, y: 250 } },
      { id: id(), type: 'replay_buffer', params: { capacity: 10000 }, position: { x: 300, y: 350 } },
      // Monitor
      { id: id(), type: 'reward_chart', params: { window_size: 100 }, position: { x: 300, y: 500 } },
    ],
    edges: [],
  },
  {
    name: 'XOR Classifier',
    description: 'Learn the XOR function — classic NN benchmark for verifying the training pipeline.',
    nodes: [
      { id: id(), type: 'manual_input', params: { samples: [[0,0],[0,1],[1,0],[1,1]], labels: [[0],[1],[1],[0]] }, position: { x: 0, y: 0 } },
      { id: id(), type: 'dense_layer', params: { neurons: 4, activation: 'sigmoid' }, position: { x: 0, y: 120 } },
      { id: id(), type: 'output_layer', params: { size: 1, activation: 'sigmoid' }, position: { x: 0, y: 240 } },
      { id: id(), type: 'binary_reward', params: { threshold: 0.5, above: true }, position: { x: 250, y: 0 } },
      { id: id(), type: 'training_config', params: { lr: 0.1, gamma: 0.0, batch_size: 4, optimizer: 'sgd', epsilon_start: 0, epsilon_end: 0, epsilon_decay: 1.0, action_cooldown_ms: 0 }, position: { x: 250, y: 120 } },
      { id: id(), type: 'loss_display', params: { window_size: 200 }, position: { x: 250, y: 280 } },
      { id: id(), type: 'reward_chart', params: { window_size: 200 }, position: { x: 250, y: 400 } },
    ],
    edges: [],
  },
]

// Auto-wire edges based on node order within each template
function wireEdges(template: AgentTemplate): AgentTemplate {
  const edges: AgentGraphEdge[] = []
  const nodes = template.nodes
  let edgeId = 1

  // Simple heuristic: connect nodes in sequence within the same X column
  // Group by approximate X position
  const columns = new Map<number, AgentGraphNode[]>()
  for (const node of nodes) {
    const col = Math.round(node.position.x / 200) * 200
    if (!columns.has(col)) columns.set(col, [])
    columns.get(col)!.push(node)
  }

  for (const [_, colNodes] of columns) {
    // Sort by Y position
    colNodes.sort((a, b) => a.position.y - b.position.y)
    for (let i = 0; i < colNodes.length - 1; i++) {
      edges.push({
        id: `tpl_edge_${edgeId++}`,
        source: colNodes[i].id,
        target: colNodes[i + 1].id,
      })
    }
  }

  return { ...template, edges }
}

// Wire all templates
export function getTemplates(): AgentTemplate[] {
  return AGENT_TEMPLATES.map(wireEdges)
}
