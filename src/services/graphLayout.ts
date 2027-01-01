import dagre from 'dagre'
import type { Node, Edge } from '@xyflow/react'

/** Place the nodes from top to bottom. They need a width and a height. */
export function layoutGraph(nodes: Node[], edges: Edge[]): Node[] {
  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({ rankdir: 'TB', nodesep: 30, ranksep: 42 })
  nodes.forEach(({ id, width, height }) => g.setNode(id, { width, height }))
  edges.forEach((edge) => g.setEdge(edge.source, edge.target))
  dagre.layout(g)
  return nodes.map((node) => {
    // dagre knows the centre
    const { x, y } = g.node(node.id)
    return { ...node, position: { x: x - (node.width ?? 0) / 2, y: y - (node.height ?? 0) / 2 } }
  })
}
