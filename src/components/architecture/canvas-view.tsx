"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import {
  ReactFlow, Background, Controls, MiniMap,
  useNodesState, useEdgesState, MarkerType,
  type Node, type Edge, type NodeProps, Handle, Position,
} from "@xyflow/react"
import "@xyflow/react/dist/style.css"
import {
  Box, Server, Cloud, Database, Shield, GitBranch, Minimize2, Maximize2,
  RotateCcw, ArrowDownUp, ArrowLeftRight, ChevronUp, PanelRightClose,
} from "lucide-react"
import { getLayoutedElements, type NodeSize } from "@/lib/canvas-layout"

const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  info: "#6366f1",
}

const TYPE_META: Record<string, { color: string; bg: string; border: string; gradient: string; icon: any; label: string }> = {
  module:   { color: "#818cf8", bg: "#818cf815", border: "#818cf840", gradient: "linear-gradient(135deg, #4f46e5, #6366f1)", icon: Box, label: "Module" },
  service:  { color: "#60a5fa", bg: "#60a5fa15", border: "#60a5fa40", gradient: "linear-gradient(135deg, #2563eb, #3b82f6)", icon: Server, label: "Service" },
  external: { color: "#a1a1aa", bg: "#a1a1aa15", border: "#a1a1aa40", gradient: "linear-gradient(135deg, #52525b, #71717a)", icon: Cloud, label: "External" },
  shared:   { color: "#4ade80", bg: "#4ade8015", border: "#4ade8040", gradient: "linear-gradient(135deg, #16a34a, #22c55e)", icon: Database, label: "Shared" },
  admin:    { color: "#fb923c", bg: "#fb923c15", border: "#fb923c40", gradient: "linear-gradient(135deg, #ea580c, #f97316)", icon: Shield, label: "Admin" },
}
const DEFAULT_META = TYPE_META.module

function NormalNode({ data }: NodeProps) {
  const d = data as { label: string; type: string; description?: string; connectionCount?: number }
  const m = TYPE_META[d.type] ?? DEFAULT_META
  const Icon = m.icon
  return (
    <div style={{ width: 270, backgroundColor: "var(--card)", border: `1.5px solid ${m.border}`, borderRadius: 14, overflow: "hidden", boxShadow: `0 4px 20px -4px ${m.color}20, 0 1px 3px rgba(0,0,0,0.1)` }}>
      <div style={{ padding: "10px 14px", background: m.gradient, display: "flex", alignItems: "center", gap: 10, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: -20, right: -20, width: 60, height: 60, borderRadius: "50%", background: "rgba(255,255,255,0.1)" }} />
        <div style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: "rgba(255,255,255,0.2)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon size={13} style={{ color: "#fff" }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block" }}>{d.label}</span>
          <span style={{ fontSize: 9, fontWeight: 600, color: "rgba(255,255,255,0.65)", textTransform: "uppercase", letterSpacing: "0.07em" }}>{m.label}</span>
        </div>
        {(d.connectionCount ?? 0) > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 3, padding: "2px 7px", borderRadius: 99, backgroundColor: "rgba(255,255,255,0.2)", flexShrink: 0 }}>
            <GitBranch size={8} style={{ color: "rgba(255,255,255,0.8)" }} />
            <span style={{ fontSize: 9, fontWeight: 700, color: "rgba(255,255,255,0.9)" }}>{d.connectionCount}</span>
          </div>
        )}
      </div>
      {d.description && <div style={{ padding: "10px 14px" }}><p style={{ fontSize: 11, color: C.sub, lineHeight: 1.55, margin: 0, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{d.description}</p></div>}
      <Handle type="target" position={Position.Top} style={{ background: m.color, width: 9, height: 9, border: "2.5px solid var(--card)", boxShadow: `0 0 6px ${m.color}40` }} />
      <Handle type="source" position={Position.Bottom} style={{ background: m.color, width: 9, height: 9, border: "2.5px solid var(--card)", boxShadow: `0 0 6px ${m.color}40` }} />
    </div>
  )
}

function CompactNode({ data }: NodeProps) {
  const d = data as { label: string; type: string; connectionCount?: number }
  const m = TYPE_META[d.type] ?? DEFAULT_META
  const Icon = m.icon
  return (
    <div style={{ width: 180, backgroundColor: "var(--card)", border: `1.5px solid ${m.border}`, borderRadius: 10, overflow: "hidden", boxShadow: `0 2px 10px -3px ${m.color}20` }}>
      <div style={{ padding: "8px 10px", background: m.gradient, display: "flex", alignItems: "center", gap: 7 }}>
        <div style={{ width: 20, height: 20, borderRadius: 5, backgroundColor: "rgba(255,255,255,0.2)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon size={10} style={{ color: "#fff" }} />
        </div>
        <span style={{ fontSize: 11, fontWeight: 700, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>{d.label}</span>
        {(d.connectionCount ?? 0) > 0 && <span style={{ fontSize: 8, fontWeight: 700, color: "rgba(255,255,255,0.8)", backgroundColor: "rgba(255,255,255,0.2)", padding: "1px 5px", borderRadius: 99, flexShrink: 0 }}>{d.connectionCount}</span>}
      </div>
      <Handle type="target" position={Position.Top} style={{ background: m.color, width: 7, height: 7, border: "2px solid var(--card)" }} />
      <Handle type="source" position={Position.Bottom} style={{ background: m.color, width: 7, height: 7, border: "2px solid var(--card)" }} />
    </div>
  )
}

const NODE_TYPES_NORMAL = { architectureNode: NormalNode }
const NODE_TYPES_COMPACT = { architectureNode: CompactNode }

function ToolbarBtn({ onClick, title, active, children }: { onClick: () => void; title: string; active?: boolean; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={title} style={{
      display: "flex", alignItems: "center", justifyContent: "center", width: 32, height: 32, borderRadius: 7,
      border: `1px solid ${active ? ACCENT + "50" : "var(--border)"}`, backgroundColor: active ? ACCENT + "15" : "var(--card)",
      cursor: "pointer", color: active ? ACCENT : "var(--muted-fg)", transition: "all 0.15s ease",
    }}>{children}</button>
  )
}

function StatsPanel({ nodes, edges }: { nodes: any[]; edges: any[] }) {
  const [collapsed, setCollapsed] = useState(true)
  const groups: Record<string, number> = {}
  nodes.forEach((n: any) => { groups[n.data?.type] = (groups[n.data?.type] ?? 0) + 1 })
  if (collapsed) {
    return (
      <div className="cv-stats" style={{ position: "absolute", top: 12, right: 12, zIndex: 10 }}>
        <button onClick={() => setCollapsed(false)} title="Show stats" style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: "var(--card)", border: "1px solid var(--border)", boxShadow: "0 4px 16px -4px rgba(0,0,0,0.2)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: C.muted }}>
          <PanelRightClose size={13} />
        </button>
      </div>
    )
  }
  return (
    <div className="cv-stats" style={{ position: "absolute", top: 12, right: 12, zIndex: 10, minWidth: 160 }}>
      <div style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 11, padding: "10px 12px", boxShadow: "0 8px 30px -8px rgba(0,0,0,0.2)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <p style={{ fontSize: 9, fontWeight: 700, color: ACCENT, textTransform: "uppercase", letterSpacing: "0.1em" }}>Stats</p>
          <button onClick={() => setCollapsed(true)} style={{ width: 20, height: 20, borderRadius: 4, border: "1px solid var(--border)", backgroundColor: "transparent", cursor: "pointer", color: C.muted, display: "flex", alignItems: "center", justifyContent: "center" }}><ChevronUp size={9} /></button>
        </div>
        <div style={{ display: "flex", gap: 12, marginBottom: 6 }}>
          <span style={{ fontSize: 10, color: C.muted }}>Nodes: <b style={{ color: ACCENT }}>{nodes.length}</b></span>
          <span style={{ fontSize: 10, color: C.muted }}>Edges: <b style={{ color: C.info }}>{edges.length}</b></span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          {Object.entries(groups).map(([type, count]) => {
            const m = TYPE_META[type] ?? DEFAULT_META
            return (
              <div key={type} style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <m.icon size={9} style={{ color: m.color }} />
                <span style={{ fontSize: 9, color: C.muted, flex: 1 }}>{m.label}</span>
                <span style={{ fontSize: 9, fontWeight: 700, color: m.color }}>{count}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function Legend() {
  return (
    <div className="cv-legend" style={{ position: "absolute", bottom: 12, left: 56, zIndex: 10, display: "flex", gap: 5, flexWrap: "wrap", padding: "7px 11px", backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 9, boxShadow: "0 4px 16px -4px rgba(0,0,0,0.12)" }}>
      {Object.entries(TYPE_META).map(([type, m]) => (
        <div key={type} style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <div style={{ width: 12, height: 12, borderRadius: 3, background: m.gradient, display: "flex", alignItems: "center", justifyContent: "center" }}><m.icon size={6} style={{ color: "#fff" }} /></div>
          <span style={{ fontSize: 9, fontWeight: 600, color: C.sub, textTransform: "capitalize" }}>{type}</span>
        </div>
      ))}
    </div>
  )
}

/**
 * CanvasView — embeddable architecture diagram.
 * Receives selectedVersion from parent (Architecture page).
 */
export default function CanvasView({ selectedVersion }: { selectedVersion: any }) {
  const [direction, setDirection] = useState<"TB" | "LR">("TB")
  const [nodeSize, setNodeSize] = useState<NodeSize>("normal")
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])

  const nodeTypes = useMemo(() => nodeSize === "compact" ? NODE_TYPES_COMPACT : NODE_TYPES_NORMAL, [nodeSize])

  useEffect(() => {
    if (!selectedVersion?.nodes) { setNodes([]); setEdges([]); return }

    const connCount: Record<string, number> = {}
    ;(selectedVersion.edges ?? []).forEach((e: any) => {
      connCount[e.fromNodeId] = (connCount[e.fromNodeId] ?? 0) + 1
      connCount[e.toNodeId] = (connCount[e.toNodeId] ?? 0) + 1
    })

    const rfNodes: Node[] = selectedVersion.nodes.map((n: any) => ({
      id: n.id, type: "architectureNode",
      data: { label: n.label, type: n.type, description: n.description, connectionCount: connCount[n.id] ?? 0 },
      position: { x: 0, y: 0 },
    }))

    const isLarge = selectedVersion.nodes.length > 20
    const showLabels = !isLarge && nodeSize !== "compact"

    const rfEdges: Edge[] = (selectedVersion.edges ?? []).map((e: any) => {
      const fromType = selectedVersion.nodes.find((n: any) => n.id === e.fromNodeId)?.type
      const edgeColor = TYPE_META[fromType]?.color ?? "#a1a1aa"
      return {
        id: e.id, source: e.fromNodeId, target: e.toNodeId,
        label: showLabels ? (e.label || undefined) : undefined,
        animated: !isLarge && nodeSize !== "compact", type: "smoothstep",
        style: { stroke: edgeColor, strokeWidth: nodeSize === "compact" ? 1 : isLarge ? 1.2 : 1.8, opacity: nodeSize === "compact" ? 0.4 : isLarge ? 0.45 : 0.7 },
        markerEnd: { type: MarkerType.ArrowClosed, color: edgeColor, width: nodeSize === "compact" ? 10 : 14, height: nodeSize === "compact" ? 10 : 14 },
        labelStyle: { fontSize: 10, fill: "var(--muted-fg)", fontWeight: 500 },
        labelBgStyle: { fill: "var(--card)", fillOpacity: 0.92, stroke: "var(--border)", strokeWidth: 0.5, rx: 6, ry: 6 },
        labelBgPadding: [5, 8] as [number, number], labelBgBorderRadius: 6,
      }
    })

    const layouted = getLayoutedElements(rfNodes, rfEdges, direction, nodeSize)
    setNodes(layouted.nodes)
    setEdges(layouted.edges)
  }, [selectedVersion, direction, nodeSize])

  const relayout = useCallback(() => {
    if (nodes.length === 0) return
    const layouted = getLayoutedElements(nodes, edges, direction, nodeSize)
    setNodes(layouted.nodes)
    setEdges(layouted.edges)
  }, [nodes, edges, direction, nodeSize])

  if (!selectedVersion?.nodes?.length) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--muted-fg)", fontSize: 13 }}>
        Generate architecture first to see the visual diagram.
      </div>
    )
  }

  return (
    <div style={{ height: "100%", position: "relative" }}>
      <style>{`
        .react-flow__controls { bottom: 12px !important; left: 12px !important; }
        .react-flow__minimap { bottom: 12px !important; right: 12px !important; }
        @media (max-width: 768px) {
          .cv-stats { top: 8px !important; right: 8px !important; }
          .cv-legend { bottom: 8px !important; left: 48px !important; padding: 5px 8px !important; gap: 3px !important; }
          .react-flow__minimap { display: none !important; }
        }
        @media (max-width: 480px) { .cv-stats { display: none !important; } .cv-legend { left: 8px !important; } }
      `}</style>

      {/* Floating toolbar */}
      <div style={{ position: "absolute", top: 12, left: 12, zIndex: 10, display: "flex", gap: 3, padding: 3, backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 9, boxShadow: "0 4px 16px -4px rgba(0,0,0,0.12)" }}>
        <ToolbarBtn onClick={() => setNodeSize(s => s === "normal" ? "compact" : "normal")} title={nodeSize === "normal" ? "Compact" : "Normal"} active={nodeSize === "compact"}>
          {nodeSize === "normal" ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </ToolbarBtn>
        <ToolbarBtn onClick={() => setDirection(d => d === "TB" ? "LR" : "TB")} title={direction === "TB" ? "Horizontal" : "Vertical"} active={direction === "LR"}>
          {direction === "TB" ? <ArrowLeftRight size={13} /> : <ArrowDownUp size={13} />}
        </ToolbarBtn>
        <ToolbarBtn onClick={relayout} title="Re-layout">
          <RotateCcw size={13} />
        </ToolbarBtn>
      </div>

      <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.35, maxZoom: 1 }}
        minZoom={0.1} maxZoom={1.5} proOptions={{ hideAttribution: true }}
        defaultEdgeOptions={{ type: "smoothstep" }} style={{ backgroundColor: "var(--bg)" }}
        snapToGrid snapGrid={[20, 20]}
      >
        <Background color="var(--border)" gap={28} size={1} />
        <Controls showInteractive={false} style={{ borderRadius: 9, border: "1px solid var(--border)", overflow: "hidden", boxShadow: "0 4px 16px -4px rgba(0,0,0,0.12)", backgroundColor: "var(--card)" }} />
        <MiniMap nodeColor={(n) => TYPE_META[(n.data as any)?.type]?.color ?? "#a1a1aa"} maskColor="rgba(0,0,0,0.25)"
          style={{ borderRadius: 9, border: "1px solid var(--border)", overflow: "hidden", backgroundColor: "var(--card)", width: 130, height: 80 }} />
      </ReactFlow>

      <StatsPanel nodes={nodes} edges={edges} />
      <Legend />
    </div>
  )
}
