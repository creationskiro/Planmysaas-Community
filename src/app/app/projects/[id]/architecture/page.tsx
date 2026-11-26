"use client"

import { useState, useEffect, lazy, Suspense } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import { useGenerateStage } from "@/hooks/use-generate-stage"
import { DepErrorBanner } from "@/components/shared/dep-error-banner"
import { UpgradeContextBadge } from "@/components/upgrade/upgrade-context-badge"
import {
  Network, Play, Loader2, Box, ArrowRight, Globe, Server, Package,
  Layers, Shield, Lock, Clock, CheckCircle2,
  GitBranch, Database, Cloud, Activity, Target, Map,
} from "lucide-react"
import { GenerationProgress } from "@/components/generation/generation-progress"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"
import { VersionDropdown } from "@/components/shared/version-dropdown"

// Lazy-load canvas view (heavy: ReactFlow + dagre)
const CanvasView = lazy(() => import("@/components/architecture/canvas-view"))

// ── Design Tokens (CSS-var — light & dark safe) ──────────────────────────────
const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14,
  padding: "20px 22px", position: "relative", overflow: "hidden",
  transition: "all 0.2s ease", ...extra,
})

const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", pink: "#ec4899", teal: "#14b8a6",
}

type ArchTab = "overview" | "context" | "containers" | "components" | "connections" | "locks" | "canvas"

const TABS: { id: ArchTab; label: string; icon: any }[] = [
  { id: "overview",    label: "Overview",         icon: Activity },
  { id: "canvas",      label: "Visual Canvas",    icon: Map },
  { id: "context",     label: "System Context",   icon: Globe },
  { id: "containers",  label: "Containers",       icon: Server },
  { id: "components",  label: "Components",       icon: Package },
  { id: "connections",  label: "Connections",       icon: GitBranch },
  { id: "locks",        label: "Locked Nodes",     icon: Lock },
]

const typeConfig: Record<string, { color: string; bg: string; border: string; icon: any }> = {
  module:   { color: "#4338ca", bg: "#4338ca12", border: "#4338ca30", icon: Box },
  service:  { color: "#1d4ed8", bg: "#1d4ed815", border: "#1d4ed830", icon: Server },
  external: { color: "#71717a", bg: "#71717a12", border: "#71717a30", icon: Cloud },
  shared:   { color: "#15803d", bg: "#15803d12", border: "#15803d30", icon: Database },
  admin:    { color: "#c2410c", bg: "#c2410c12", border: "#c2410c30", icon: Shield },
}

const typeLabels: Record<string, string> = {
  module: "Core Modules", service: "Services",
  external: "External Integrations", shared: "Shared Infrastructure", admin: "Admin Modules",
}

// ── Premium Visual Components ────────────────────────────────────────────────

function ScoreRing({ score, max = 100, size = 72, color = ACCENT, label }: {
  score: number; max?: number; size?: number; color?: string; label?: string
}) {
  const s = Math.max(0, Math.min(max, score))
  const r = (size - 10) / 2
  const circ = 2 * Math.PI * r
  const dash = (s / max) * circ
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth="8" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="8"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 6px ${color}60)` }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: size < 60 ? 12 : size < 80 ? 16 : 22, fontWeight: 800, color: C.text }}>{s}</span>
        {label && <span style={{ fontSize: 9, color: C.muted, textAlign: "center", marginTop: 1 }}>{label}</span>}
      </div>
    </div>
  )
}

function PremiumCard({ title, children, color, glowColor }: {
  title?: string; children: React.ReactNode; color?: string; glowColor?: string
}) {
  return (
    <div
      style={{ ...card(), ...(glowColor ? { boxShadow: `0 0 30px -10px ${glowColor}20` } : {}) }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = (color || ACCENT) + "50"; e.currentTarget.style.transform = "translateY(-1px)" }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none" }}
    >
      {glowColor && <div style={{ position: "absolute", top: -30, right: -30, width: 100, height: 100, borderRadius: "50%", background: `radial-gradient(circle, ${glowColor}15, transparent 70%)`, pointerEvents: "none" }} />}
      {title && <p style={{ fontSize: 10, fontWeight: 700, color: color || C.muted, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 14, position: "relative" }}>{title}</p>}
      <div style={{ position: "relative" }}>{children}</div>
    </div>
  )
}

function KPICard({ label, value, icon: Icon, color, sub }: {
  label: string; value: string | number; icon: React.ElementType; color: string; sub?: string
}) {
  const str = String(value)
  const isShort = str.length <= 12
  return (
    <div
      style={{ ...card(), cursor: "default" }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}50`; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${color}30` }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
    >
      <div style={{ position: "absolute", top: -24, right: -24, width: 90, height: 90, borderRadius: "50%", background: `radial-gradient(circle, ${color}15, transparent 70%)` }} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
        <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon size={14} style={{ color }} />
        </div>
      </div>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4, position: "relative" }}>{label}</div>
      <div style={{ fontSize: isShort ? 22 : 13, fontWeight: isShort ? 800 : 600, color: C.text, letterSpacing: isShort ? "-0.03em" : "0", lineHeight: isShort ? 1.1 : 1.5, position: "relative" }}>{value}</div>
      {sub && <div style={{ fontSize: 10, color: C.muted, marginTop: 4, position: "relative", opacity: 0.7 }}>{sub}</div>}
    </div>
  )
}

function Tag({ label, color = ACCENT }: { label: string; color?: string }) {
  return (
    <span style={{ display: "inline-block", padding: "4px 12px", backgroundColor: `${color}15`, border: `1px solid ${color}30`, borderRadius: 99, fontSize: 11, color, fontWeight: 600 }}>
      {label}
    </span>
  )
}

function BarScore({ score, max = 100, color = ACCENT }: { score: number; max?: number; color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ flex: 1, height: 8, backgroundColor: "var(--border)", borderRadius: 99, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${Math.min(100, (score / max) * 100)}%`, borderRadius: 99, background: `linear-gradient(90deg, ${color}, ${color}cc)`, boxShadow: `0 0 10px ${color}40`, transition: "width 0.8s cubic-bezier(0.4,0,0.2,1)" }} />
      </div>
      <span style={{ fontSize: 13, fontWeight: 700, color: C.text, minWidth: 24, textAlign: "right" }}>{score}</span>
    </div>
  )
}

function NodeCard({ node, edges, allNodes }: { node: any; edges: any[]; allNodes: any[] }) {
  const tc = typeConfig[node.type] ?? typeConfig.module
  const Icon = tc.icon
  const inbound = edges.filter((e: any) => e.toNodeId === node.id)
  const outbound = edges.filter((e: any) => e.fromNodeId === node.id)
  const totalConnections = inbound.length + outbound.length

  return (
    <div
      style={{ ...card({ borderLeft: `3px solid ${tc.color}` }) }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${tc.color}40`; e.currentTarget.style.borderLeftColor = tc.color; e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${tc.color}25` }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = tc.color; e.currentTarget.style.transform = "none"; e.currentTarget.style.boxShadow = "none" }}
    >
      <div style={{ position: "absolute", top: -15, right: -15, width: 60, height: 60, borderRadius: "50%", background: `radial-gradient(circle, ${tc.color}10, transparent 70%)` }} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, position: "relative" }}>
        <div style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: tc.bg, border: `1px solid ${tc.border}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon size={14} style={{ color: tc.color }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: C.text, lineHeight: 1.3 }}>{node.label}</p>
          <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 6px", borderRadius: 99, backgroundColor: tc.bg, color: tc.color, border: `1px solid ${tc.border}` }}>{node.type}</span>
        </div>
        {totalConnections > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
            <GitBranch size={10} style={{ color: C.muted }} />
            <span style={{ fontSize: 10, fontWeight: 600, color: C.muted }}>{totalConnections}</span>
          </div>
        )}
      </div>
      {node.description && <p style={{ fontSize: 11.5, color: C.sub, lineHeight: 1.6, position: "relative" }}>{node.description}</p>}
      {(inbound.length > 0 || outbound.length > 0) && (
        <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap", position: "relative" }}>
          {outbound.slice(0, 3).map((e: any) => {
            const target = allNodes.find((n: any) => n.id === e.toNodeId)
            return target ? (
              <span key={e.id} style={{ fontSize: 9, padding: "2px 8px", borderRadius: 99, backgroundColor: "var(--bg)", border: "1px solid var(--border)", color: C.muted, display: "flex", alignItems: "center", gap: 3 }}>
                <ArrowRight size={8} />{target.label}
              </span>
            ) : null
          })}
          {outbound.length > 3 && <span style={{ fontSize: 9, color: C.muted, padding: "2px 6px" }}>+{outbound.length - 3} more</span>}
        </div>
      )}
    </div>
  )
}

// ── Main Page ────────────────────────────────────────────────────────────────
export default function ArchitecturePage() {
  const params = useParams()
  const projectId = params?.id as string

  // Support ?view=canvas for redirect from old /canvas page
  const initialTab: ArchTab = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("view") === "canvas" ? "canvas" : "overview"

  const { data: versions = [], mutate: mutateVersions } = useProjectApi(projectId, "architecture")
  const [selected, setSelected] = useState<any>(null)
  const [generating, setGenerating] = useState(false)
  const [showProgress, setShowProgress] = useState(false)
  const [tab, setTab] = useState<ArchTab>(initialTab)

  // Auto-refresh the moment Nova's background regenerate task lands a
  // new draft version. No more "click refresh after the toast."
  useNovaTaskEvents(projectId, ["architecture.regenerate"], {
    onComplete: () => { void mutateVersions() },
    onFailed:   () => { void mutateVersions() },
  })

  useEffect(() => {
    if (versions.length > 0 && !selected) {
      const latest = versions.find((v: any) => v.status !== "draft") ?? versions[0]
      setSelected(latest)
    }
  }, [versions, selected])

  useEffect(() => {
    const drafts = versions.filter((v: any) => v.status === "draft")
    if (!drafts.length) return
    const t = setInterval(() => mutateVersions(), 3000)
    return () => clearInterval(t)
  }, [versions, mutateVersions])

  // Premium upgrade: useGenerateStage gives us a typed error envelope that
  // <DepErrorBanner> renders into a real action card (deep-links to
  // missing upstreams, upgrade CTA on credits, etc.) instead of silently
  // swallowing a 422 like the old setGenerating(true)/finally pattern.
  const { generate, isGenerating, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint:  "architecture",
    onSuccess: () => { setShowProgress(true); return mutateVersions() },
  })
  // Mirror isGenerating into the legacy `generating` state used by the
  // existing button so we don't have to refactor every reference at once.
  useEffect(() => { setGenerating(isGenerating) }, [isGenerating])

  // ── Derived data ──────────────────────────────────────────────────────────
  const nodes = selected?.nodes ?? []
  const edges = selected?.edges ?? []
  const locks = selected?.locks ?? []

  const groups: Record<string, any[]> = nodes.reduce((acc: Record<string, any[]>, node: any) => {
    if (!acc[node.type]) acc[node.type] = []
    acc[node.type].push(node)
    return acc
  }, {})

  const typeCount = Object.keys(groups).length
  const externalNodes = nodes.filter((n: any) => n.type === "external")
  const serviceNodes = nodes.filter((n: any) => ["service", "shared"].includes(n.type))
  const moduleNodes = nodes.filter((n: any) => n.type === "module")
  const adminNodes = nodes.filter((n: any) => n.type === "admin")

  // Connection density: avg connections per node
  const avgConnections = nodes.length > 0 ? (edges.length * 2 / nodes.length).toFixed(1) : "0"

  // Most connected node
  const connectionCount: Record<string, number> = {}
  edges.forEach((e: any) => {
    connectionCount[e.fromNodeId] = (connectionCount[e.fromNodeId] ?? 0) + 1
    connectionCount[e.toNodeId] = (connectionCount[e.toNodeId] ?? 0) + 1
  })
  const mostConnectedId = Object.entries(connectionCount).sort((a, b) => b[1] - a[1])[0]?.[0]
  const mostConnectedNode = nodes.find((n: any) => n.id === mostConnectedId)

  // Filter tabs that have no data
  const visibleTabs = TABS.filter(t => {
    if (t.id === "locks" && locks.length === 0) return false
    return true
  })

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`
        @media (max-width: 768px) {
          .arch-grid-2 { grid-template-columns: 1fr !important; }
          .arch-grid-3 { grid-template-columns: 1fr !important; }
          .arch-grid-4 { grid-template-columns: 1fr 1fr !important; }
          .arch-grid-summary { grid-template-columns: 1fr !important; }
          .arch-tabs { gap: 2px !important; padding: 0 12px !important; }
          .arch-content { padding: 16px 14px !important; }
        }
      `}</style>
      <PageHeader title="System Architecture" description="A clear breakdown of how your product is built — every module, service, and how they connect.">
        <VersionDropdown
          versions={versions}
          selected={selected}
          onSelect={setSelected}
          subtitle={(v) => `${v.nodes?.length ?? 0} modules`}
        />
        <UpgradeContextBadge projectId={projectId} />
        <PrimaryButton onClick={generate} loading={generating} loadingText="Generating...">
          <Play style={{ width: 13, height: 13 }} />Generate Architecture
        </PrimaryButton>
      </PageHeader>

      {/* Premium error banner — surfaces missing-deps with deep links to
          upstream stages, credit-shortage with a top-up CTA, role-denied
          with the missing capability, etc. Replaces the silent-swallow
          UX where Generate would just stop spinning with no feedback. */}
      <div style={{ padding: "12px 24px 0 24px" }}>
        <DepErrorBanner error={genError} onClearError={clearGenError} onRetry={generate} />
      </div>

      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

          {!selected ? (
            <EmptyState
              icon={Network}
              title="No architecture yet"
              description="Generate your product architecture. You'll see every part of the system laid out visually — modules, services, and connections."
              action={
                <PrimaryButton onClick={generate}>
                  <Play style={{ width: 13, height: 13 }} />Generate
                </PrimaryButton>
              }
            />
          ) : showProgress && nodes.length === 0 ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 40 }}>
              <div style={{ maxWidth: 480, width: "100%" }}>
                <GenerationProgress
                  active={selected.status === "draft"}
                  versionStatus={selected.status}
                  moduleName="architecture"
                  onComplete={() => { mutateVersions(); setShowProgress(false) }}
                  error={selected.status === "failed" ? "Generation failed. Please try again." : null}
                />
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", maxWidth: 420 }}>
                {TABS.map(t => <span key={t.id} style={{ fontSize: 11, backgroundColor: `${ACCENT}10`, color: ACCENT, border: `1px solid ${ACCENT}25`, padding: "4px 12px", borderRadius: 99, fontWeight: 500 }}>{t.label}</span>)}
              </div>
            </div>
          ) : (
            <>
              {/* Tab Bar */}
              <div className="arch-tabs" style={{ display: "flex", borderBottom: "1px solid var(--border)", padding: "0 20px", gap: 2, backgroundColor: "var(--card)", overflowX: "auto", flexShrink: 0 }}>
                {visibleTabs.map(({ id, label, icon: Icon }) => (
                  <button key={id} onClick={() => setTab(id)} style={{
                    display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
                    padding: "11px 14px", fontSize: 11.5, border: "none",
                    background: "none", cursor: "pointer", fontWeight: tab === id ? 700 : 400,
                    color: tab === id ? ACCENT : C.muted,
                    borderBottom: `2px solid ${tab === id ? ACCENT : "transparent"}`,
                    marginBottom: -1,
                  }}>
                    <Icon style={{ width: 13, height: 13 }} />{label}
                  </button>
                ))}
              </div>

              {/* Tab Content */}
              <div className="arch-content" style={{ flex: 1, overflowY: tab === "canvas" ? "hidden" : "auto", padding: tab === "canvas" ? 0 : "20px 20px 40px", backgroundColor: "var(--bg)" }}>

{/* ═══════════════════════ OVERVIEW ═══════════════════════ */}
{tab === "overview" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    {/* Hero KPIs */}
    <div className="arch-grid-summary" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 14 }}>
      {/* Architecture Health Card */}
      <div style={{ ...card() }}
        onMouseEnter={e => { e.currentTarget.style.borderColor = `${ACCENT}50`; e.currentTarget.style.boxShadow = `0 8px 30px -8px ${ACCENT}25` }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
      >
        <div style={{ position: "absolute", top: -30, right: -30, width: 120, height: 120, borderRadius: "50%", background: `radial-gradient(circle, ${ACCENT}12, transparent 70%)` }} />
        <div style={{ display: "flex", alignItems: "center", gap: 20, position: "relative" }}>
          <ScoreRing score={nodes.length} max={Math.max(nodes.length, 20)} size={88} color={ACCENT} label="nodes" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Architecture Overview</p>
            <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginTop: 4, lineHeight: 1.3 }}>{selected.versionTag} — {nodes.length} Nodes, {edges.length} Connections</p>
            <div style={{ marginTop: 4 }}>
              <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 99, backgroundColor: `${C.success}15`, color: C.success, border: `1px solid ${C.success}30` }}>Active</span>
            </div>
            <p style={{ fontSize: 12, color: C.sub, marginTop: 6, lineHeight: 1.6 }}>
              {typeCount} component types across {Object.entries(groups).map(([type, arr]) => `${(arr as any[]).length} ${typeLabels[type]?.toLowerCase() ?? type}`).join(", ")}.
            </p>
          </div>
        </div>
      </div>
      <KPICard label="Connections" value={edges.length} icon={GitBranch} color={C.info} sub={`${avgConnections} avg per node`} />
      <KPICard label="Locked Nodes" value={locks.length} icon={Lock} color={locks.length > 0 ? C.warning : C.success} sub={locks.length > 0 ? "Protected from changes" : "No locks applied"} />
    </div>

    {/* Type Distribution */}
    <div className="arch-grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
      {Object.entries(groups).map(([type, arr]) => {
        const tc = typeConfig[type] ?? typeConfig.module
        const Icon = tc.icon
        return (
          <div key={type}
            style={{ ...card(), cursor: "default" }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = `${tc.color}50`; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${tc.color}30` }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
          >
            <div style={{ position: "absolute", top: -24, right: -24, width: 90, height: 90, borderRadius: "50%", background: `radial-gradient(circle, ${tc.color}15, transparent 70%)` }} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: tc.bg, border: `1px solid ${tc.border}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon size={14} style={{ color: tc.color }} />
              </div>
            </div>
            <div style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4, position: "relative" }}>{typeLabels[type] ?? type}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: C.text, letterSpacing: "-0.03em", lineHeight: 1.1, position: "relative" }}>{(arr as any[]).length}</div>
            <div style={{ marginTop: 8, position: "relative" }}>
              <BarScore score={(arr as any[]).length} max={nodes.length} color={tc.color} />
            </div>
          </div>
        )
      })}
    </div>

    {/* Most Connected + Version Info */}
    <div className="arch-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
      {mostConnectedNode && (
        <PremiumCard title="Most Connected Node" color={ACCENT} glowColor={ACCENT}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <ScoreRing score={connectionCount[mostConnectedId] ?? 0} max={Math.max(edges.length, 10)} size={56} color={ACCENT} label="links" />
            <div>
              <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{mostConnectedNode.label}</p>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                <Tag label={mostConnectedNode.type} color={(typeConfig[mostConnectedNode.type] ?? typeConfig.module).color} />
                <span style={{ fontSize: 11, color: C.muted }}>{connectionCount[mostConnectedId]} connections</span>
              </div>
              {mostConnectedNode.description && <p style={{ fontSize: 11.5, color: C.sub, marginTop: 8, lineHeight: 1.5 }}>{mostConnectedNode.description}</p>}
            </div>
          </div>
        </PremiumCard>
      )}
      <PremiumCard title="Version Details" color={C.info} glowColor={C.info}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            { label: "Version", value: selected.versionTag, icon: Target },
            { label: "Created", value: new Date(selected.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }), icon: Clock },
            { label: "Status", value: selected.status, icon: CheckCircle2 },
            { label: "Total Versions", value: versions.length, icon: Layers },
          ].map(item => (
            <div key={item.label} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
              <item.icon size={12} style={{ color: C.info, flexShrink: 0 }} />
              <span style={{ fontSize: 11, color: C.muted, flex: 1 }}>{item.label}</span>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{item.value}</span>
            </div>
          ))}
        </div>
      </PremiumCard>
    </div>

    {/* Quick Node List */}
    <PremiumCard title="All Nodes" glowColor={ACCENT}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {nodes.map((node: any, i: number) => {
          const tc = typeConfig[node.type] ?? typeConfig.module
          const conns = (connectionCount[node.id] ?? 0)
          return (
            <div key={node.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)", transition: "border-color 0.15s" }}
              onMouseEnter={e => e.currentTarget.style.borderColor = `${tc.color}40`}
              onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
            >
              <span style={{ fontSize: 10, fontWeight: 700, color: C.muted, width: 20 }}>{i + 1}</span>
              <div style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: tc.bg, border: `1px solid ${tc.border}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <tc.icon size={11} style={{ color: tc.color }} />
              </div>
              <p style={{ fontSize: 12.5, fontWeight: 600, color: C.text, flex: 1 }}>{node.label}</p>
              <Tag label={node.type} color={tc.color} />
              {conns > 0 && <span style={{ fontSize: 10, color: C.muted, display: "flex", alignItems: "center", gap: 3 }}><GitBranch size={9} />{conns}</span>}
            </div>
          )
        })}
      </div>
    </PremiumCard>
  </div>
)}

{/* ═══════════════════════ SYSTEM CONTEXT ═══════════════════════ */}
{tab === "context" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    <PremiumCard title="Level 1 — System Context" color={ACCENT} glowColor={ACCENT}>
      <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.7, marginBottom: 16 }}>
        Who uses this system and what external systems does it interact with? This view shows the system boundary — actors, integrations, and core entry points.
      </p>
    </PremiumCard>

    {/* External Systems */}
    {externalNodes.length > 0 && (
      <PremiumCard title="External Systems & Integrations" color="#71717a" glowColor="#71717a">
        <div className="arch-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {externalNodes.map((node: any) => {
            const outEdges = edges.filter((e: any) => e.fromNodeId === node.id)
            const inEdges = edges.filter((e: any) => e.toNodeId === node.id)
            return (
              <div key={node.id} style={{ padding: "14px 16px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)", transition: "all 0.15s" }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = "#71717a40"; e.currentTarget.style.transform = "translateY(-1px)" }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                  <div style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: "#71717a12", border: "1px solid #71717a25", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Cloud size={13} style={{ color: "#71717a" }} />
                  </div>
                  <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{node.label}</p>
                </div>
                {node.description && <p style={{ fontSize: 11.5, color: C.sub, lineHeight: 1.5, marginBottom: 8 }}>{node.description}</p>}
                {(outEdges.length > 0 || inEdges.length > 0) && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {[...outEdges, ...inEdges].slice(0, 4).map((e: any) => {
                      const target = nodes.find((n: any) => n.id === (e.fromNodeId === node.id ? e.toNodeId : e.fromNodeId))
                      return target ? <span key={e.id} style={{ fontSize: 9, padding: "2px 8px", borderRadius: 99, backgroundColor: "var(--card)", border: "1px solid var(--border)", color: C.muted }}>{e.label || target.label}</span> : null
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </PremiumCard>
    )}

    {/* System Boundary — Core Modules */}
    <PremiumCard title="System Boundary — Core Entry Points" color={ACCENT} glowColor={ACCENT}>
      <div className="arch-grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        {moduleNodes.slice(0, 6).map((node: any) => (
          <div key={node.id} style={{ padding: "12px 14px", backgroundColor: `${ACCENT}08`, borderRadius: 10, border: `1px solid ${ACCENT}20` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <div style={{ width: 8, height: 8, borderRadius: 3, backgroundColor: ACCENT }} />
              <p style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{node.label}</p>
            </div>
            {node.description && <p style={{ fontSize: 11, color: C.sub, lineHeight: 1.5 }}>{node.description}</p>}
          </div>
        ))}
      </div>
    </PremiumCard>
  </div>
)}

{/* ═══════════════════════ CONTAINERS ═══════════════════════ */}
{tab === "containers" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    <PremiumCard title="Level 2 — Containers" color={C.info} glowColor={C.info}>
      <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.7 }}>
        What technology containers make up this system? Services, databases, APIs, shared infrastructure, and admin tools.
      </p>
    </PremiumCard>

    {/* Services */}
    {serviceNodes.length > 0 ? (
      <div className="arch-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        {serviceNodes.map((node: any) => (
          <NodeCard key={node.id} node={node} edges={edges} allNodes={nodes} />
        ))}
      </div>
    ) : (
      <PremiumCard>
        <div style={{ textAlign: "center", padding: "30px 0" }}>
          <Server size={28} style={{ color: C.muted, marginBottom: 10, opacity: 0.5 }} />
          <p style={{ fontSize: 13, fontWeight: 600, color: C.text }}>No services or shared infrastructure</p>
          <p style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>This version doesn't have service or shared infrastructure nodes.</p>
        </div>
      </PremiumCard>
    )}

    {/* Admin */}
    {adminNodes.length > 0 && (
      <>
        <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.09em", marginTop: 4 }}>Admin Containers</p>
        <div className="arch-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {adminNodes.map((node: any) => (
            <NodeCard key={node.id} node={node} edges={edges} allNodes={nodes} />
          ))}
        </div>
      </>
    )}
  </div>
)}

{/* ═══════════════════════ COMPONENTS ═══════════════════════ */}
{tab === "components" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
    <PremiumCard title="Level 3 — Component Breakdown" color={C.teal} glowColor={C.teal}>
      <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.7 }}>
        Internal component breakdown — every module, service, and integration that makes up your system.
      </p>
    </PremiumCard>

    {Object.entries(groups).map(([type, typeNodes]) => {
      const tc = typeConfig[type] ?? typeConfig.module
      return (
        <div key={type}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: tc.bg, border: `1px solid ${tc.border}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <tc.icon size={11} style={{ color: tc.color }} />
            </div>
            <p style={{ fontSize: 11, fontWeight: 700, color: tc.color, textTransform: "uppercase", letterSpacing: "0.08em" }}>
              {typeLabels[type] ?? type}
            </p>
            <span style={{ fontSize: 9, fontWeight: 700, color: tc.color, backgroundColor: tc.bg, padding: "2px 8px", borderRadius: 99, border: `1px solid ${tc.border}` }}>{(typeNodes as any[]).length}</span>
          </div>
          <div className="arch-grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
            {(typeNodes as any[]).map((node: any) => (
              <NodeCard key={node.id} node={node} edges={edges} allNodes={nodes} />
            ))}
          </div>
        </div>
      )
    })}
  </div>
)}

{/* ═══════════════════════ CONNECTIONS ═══════════════════════ */}
{tab === "connections" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    {/* Connection Stats */}
    <div className="arch-grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
      <KPICard label="Total Edges" value={edges.length} icon={GitBranch} color={ACCENT} sub="Dependency connections" />
      <KPICard label="Avg per Node" value={avgConnections} icon={Activity} color={C.info} sub={`Across ${nodes.length} nodes`} />
      <KPICard label="Hub Node" value={mostConnectedNode?.label ?? "—"} icon={Target} color={C.success} sub={mostConnectedId ? `${connectionCount[mostConnectedId]} connections` : ""} />
    </div>

    {/* Connection List */}
    <PremiumCard title="All Dependency Edges" glowColor={ACCENT}>
      {edges.length === 0 ? (
        <div style={{ textAlign: "center", padding: "30px 0" }}>
          <GitBranch size={28} style={{ color: C.muted, marginBottom: 10, opacity: 0.5 }} />
          <p style={{ fontSize: 13, fontWeight: 600, color: C.text }}>No connections defined</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {edges.map((edge: any) => {
            const fromNode = nodes.find((n: any) => n.id === edge.fromNodeId)
            const toNode = nodes.find((n: any) => n.id === edge.toNodeId)
            const fromTc = typeConfig[fromNode?.type] ?? typeConfig.module
            const toTc = typeConfig[toNode?.type] ?? typeConfig.module
            return (
              <div key={edge.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)", transition: "border-color 0.15s" }}
                onMouseEnter={e => e.currentTarget.style.borderColor = `${ACCENT}40`}
                onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                  <div style={{ width: 22, height: 22, borderRadius: 5, backgroundColor: fromTc.bg, border: `1px solid ${fromTc.border}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <fromTc.icon size={10} style={{ color: fromTc.color }} />
                  </div>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: C.text }}>{fromNode?.label ?? edge.fromNodeId?.slice(-6)}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  <div style={{ width: 40, height: 1, backgroundColor: ACCENT, opacity: 0.5 }} />
                  <ArrowRight size={14} style={{ color: ACCENT }} />
                  <div style={{ width: 10, height: 1, backgroundColor: ACCENT, opacity: 0.5 }} />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                  <div style={{ width: 22, height: 22, borderRadius: 5, backgroundColor: toTc.bg, border: `1px solid ${toTc.border}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <toTc.icon size={10} style={{ color: toTc.color }} />
                  </div>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: C.text }}>{toNode?.label ?? edge.toNodeId?.slice(-6)}</span>
                </div>
                {edge.label && (
                  <span style={{ fontSize: 10, fontWeight: 600, color: C.muted, backgroundColor: "var(--card)", border: "1px solid var(--border)", padding: "3px 10px", borderRadius: 99, fontStyle: "italic", flexShrink: 0, maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{edge.label}</span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </PremiumCard>
  </div>
)}

{/* ═══════════════════════ LOCKED NODES ═══════════════════════ */}
{tab === "locks" && locks.length > 0 && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    <PremiumCard title="Architecture Locks" color={C.warning} glowColor={C.warning}>
      <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.7, marginBottom: 16 }}>
        Locked nodes are protected from modification during regeneration. These represent validated architectural decisions.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {locks.map((lock: any) => {
          const lockedNode = nodes.find((n: any) => n.id === lock.nodeId)
          const tc = typeConfig[lockedNode?.type] ?? typeConfig.module
          return (
            <div key={lock.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", backgroundColor: "var(--bg)", borderRadius: 12, border: `1px solid ${C.warning}25`, transition: "border-color 0.15s" }}
              onMouseEnter={e => e.currentTarget.style.borderColor = `${C.warning}50`}
              onMouseLeave={e => e.currentTarget.style.borderColor = `${C.warning}25`}
            >
              <div style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: `${C.warning}15`, border: `1px solid ${C.warning}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Lock size={15} style={{ color: C.warning }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{lockedNode?.label ?? "Unknown Node"}</p>
                  <Tag label={lockedNode?.type ?? "unknown"} color={tc.color} />
                </div>
                {lock.reason && <p style={{ fontSize: 11.5, color: C.sub, lineHeight: 1.5 }}>{lock.reason}</p>}
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <p style={{ fontSize: 10, color: C.muted, display: "flex", alignItems: "center", gap: 4 }}>
                  <Clock size={10} />{new Date(lock.lockedAt).toLocaleDateString()}
                </p>
                <p style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>by {lock.lockedBy}</p>
              </div>
            </div>
          )
        })}
      </div>
    </PremiumCard>
  </div>
)}

{/* ═══════════════════════ VISUAL CANVAS ═══════════════════════ */}
{tab === "canvas" && (
  <div style={{ height: "100%", minHeight: 500 }}>
    <Suspense fallback={<div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 400, color: C.muted, fontSize: 13 }}><Loader2 style={{ width: 20, height: 20, marginRight: 8 }} className="animate-spin" />Loading diagram...</div>}>
      <CanvasView selectedVersion={selected} />
    </Suspense>
  </div>
)}

              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
