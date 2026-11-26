"use client"

/**
 * Dagre-based auto-layout for React Flow nodes.
 * Supports normal + compact sizing, type-based subgraphs.
 */
import Dagre from "@dagrejs/dagre"
import type { Node, Edge } from "@xyflow/react"

export type NodeSize = "normal" | "compact"

const SIZE_CONFIG: Record<NodeSize, { width: number; height: number }> = {
  normal:  { width: 270, height: 110 },
  compact: { width: 180, height: 60 },
}

export function getLayoutedElements(
  nodes: Node[],
  edges: Edge[],
  direction: "TB" | "LR" = "TB",
  nodeSize: NodeSize = "normal"
): { nodes: Node[]; edges: Edge[] } {
  const { width, height } = SIZE_CONFIG[nodeSize]

  const g = new Dagre.graphlib.Graph({ compound: true }).setDefaultEdgeLabel(() => ({}))

  // Scale spacing based on node count + size mode
  const count = nodes.length
  const sizeScale = nodeSize === "compact" ? 0.7 : 1
  const countScale = count > 25 ? 1.6 : count > 15 ? 1.3 : 1
  const scale = sizeScale * countScale
  const nodesep = Math.round(100 * scale)
  const ranksep = Math.round(120 * scale)

  g.setGraph({
    rankdir: direction,
    nodesep,
    ranksep,
    marginx: 60,
    marginy: 60,
    align: "UL",
    acyclicer: "greedy",
    ranker: "network-simplex",
  })

  // Create type-group parent nodes
  const typeGroups = new Set(nodes.map(n => (n.data as any)?.type ?? "module"))
  typeGroups.forEach(type => {
    g.setNode(`__group_${type}`, { width: 0, height: 0 })
  })

  nodes.forEach((node) => {
    const type = (node.data as any)?.type ?? "module"
    g.setNode(node.id, { width, height })
    g.setParent(node.id, `__group_${type}`)
  })

  edges.forEach((edge) => {
    g.setEdge(edge.source, edge.target, { minlen: 2 })
  })

  Dagre.layout(g)

  const layouted = nodes.map((node) => {
    const pos = g.node(node.id)
    return {
      ...node,
      position: {
        x: pos.x - width / 2,
        y: pos.y - height / 2,
      },
    }
  })

  return { nodes: layouted, edges }
}
