"use client"

import { useState } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie,
} from "recharts"
import {
  BookOpen, Play, Trash2, CheckCircle2, Clock, XCircle, RefreshCw,
  ChevronRight, BarChart3, Target, Shield, Layers, Zap,
  AlertTriangle, Tag, Scale, FileText, Lightbulb,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"
import { GenerationProgress } from "@/components/generation/generation-progress"
import { useGenerateStage } from "@/hooks/use-generate-stage"
import { useStageTask } from "@/hooks/use-stage-task"
import { DepErrorBanner } from "@/components/shared/dep-error-banner"

// ── Design Tokens ───────────────────────────────────────────────────────────
const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", pink: "#ec4899", teal: "#14b8a6",
}

const STATUS_META: Record<string, { color: string; icon: any; label: string }> = {
  proposed:   { color: "#f59e0b", icon: Clock,        label: "Proposed" },
  accepted:   { color: "#22c55e", icon: CheckCircle2, label: "Accepted" },
  deprecated: { color: "#ef4444", icon: XCircle,      label: "Deprecated" },
  superseded: { color: "#8b5cf6", icon: RefreshCw,    label: "Superseded" },
}

const TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12, color: "var(--fg)" },
  labelStyle: { color: "var(--fg)", fontWeight: 600, marginBottom: 4 },
}
const AXIS_PROPS = {
  tick: { fill: "var(--muted-fg)", fontSize: 10 },
  tickLine: false as const,
  axisLine: false as const,
}

const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14,
  padding: "20px 22px", position: "relative", overflow: "hidden",
  transition: "all 0.2s ease", ...extra,
})

// ── Premium Components ──────────────────────────────────────────────────────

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

function StatusBadge({ status }: { status: string }) {
  const m = STATUS_META[status] ?? STATUS_META.proposed
  const Icon = m.icon
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 99, backgroundColor: `${m.color}15`, color: m.color, border: `1px solid ${m.color}30` }}>
      <Icon size={10} />{m.label}
    </span>
  )
}

function TagBadge({ tag }: { tag: string }) {
  return (
    <span style={{ fontSize: 10, fontWeight: 600, padding: "2px 8px", borderRadius: 99, backgroundColor: "var(--muted)", color: C.muted }}>
      {tag}
    </span>
  )
}

const SECTION_META = [
  { key: "context",      label: "Context",                icon: FileText,   color: C.muted },
  { key: "decision",     label: "Decision",               icon: Target,     color: ACCENT },
  { key: "rationale",    label: "Rationale",              icon: Scale,      color: C.info },
  { key: "consequences", label: "Consequences",           icon: AlertTriangle, color: C.warning },
  { key: "alternatives", label: "Alternatives Considered", icon: Lightbulb,  color: C.teal },
]

// ── Main Page ───────────────────────────────────────────────────────────────
export default function DecisionsPage() {
  const params = useParams()
  const projectId = params?.id as string

  const { data: decisions = [], mutate: mutateDecisions } = useProjectApi(projectId, "decisions")
  // Auto-refresh on Nova task complete.
  useNovaTaskEvents(projectId, [], { onComplete: () => { void mutateDecisions() } })
  const [expanded, setExpanded] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<string>("all")

  // The generate call returns 202 with a task id; follow that task until it
  // completes or fails (see use-stage-task.ts for why).
  const task = useStageTask({ onDone: () => mutateDecisions() })
  const { generate, isGenerating, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint: "decisions",
    body: { generate: true },
    onSuccess: task.start,
  })
  const generating = isGenerating || task.running


  const del = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    const prev = decisions
    mutateDecisions(decisions.filter((d: any) => d.id !== id), { revalidate: false })
    if (expanded === id) setExpanded(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/decisions`, {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      })
      if (!res.ok) throw new Error()
      mutateDecisions()
    } catch { mutateDecisions(prev, { revalidate: false }) }
  }

  // ── Derived Data ────────────────────────────────────────────────────────
  const statusCounts: Record<string, number> = {}
  Object.keys(STATUS_META).forEach(s => { statusCounts[s] = decisions.filter((d: any) => d.status === s).length })

  const filtered = statusFilter === "all" ? decisions : decisions.filter((d: any) => d.status === statusFilter)

  // Tag distribution
  const tagCounts: Record<string, number> = {}
  decisions.forEach((d: any) => (d.tags ?? []).forEach((t: string) => { tagCounts[t] = (tagCounts[t] ?? 0) + 1 }))
  const topTags = Object.entries(tagCounts).sort(([, a], [, b]) => b - a).slice(0, 8)

  // Status pie
  const statusPieData = Object.entries(STATUS_META)
    .filter(([key]) => statusCounts[key] > 0)
    .map(([key, meta]) => ({ name: meta.label, value: statusCounts[key], fill: meta.color }))

  // Tags chart
  const tagsChartData = topTags.map(([name, count], i) => ({
    name: name.length > 14 ? name.slice(0, 14) + "..." : name,
    count,
    color: [ACCENT, C.info, C.success, C.warning, C.teal, C.pink, C.error, "#84cc16"][i % 8],
  }))

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`
        @media (max-width: 768px) {
          .d-grid-4 { grid-template-columns: 1fr 1fr !important; }
          .d-grid-2 { grid-template-columns: 1fr !important; }
          .d-content { padding: 16px 14px !important; }
        }
      `}</style>

      <PageHeader title="Decision Log" description="Architecture Decision Records — what was decided, why, trade-offs, and alternatives considered.">
        <PrimaryButton onClick={generate} loading={generating} loadingText="Generating…">
          <Play style={{ width: 13, height: 13 }} />Generate Decisions
        </PrimaryButton>
      </PageHeader>

      <div style={{ padding: "12px 24px 0 24px" }}>
        <DepErrorBanner error={genError ?? task.failure} onClearError={() => { clearGenError(); task.clearFailure() }} onRetry={generate} />
      </div>

      <div style={{ flex: 1, overflow: "hidden" }}>
        {generating ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40, height: "100%" }}>
            <div style={{ maxWidth: 480, width: "100%" }}>
              <GenerationProgress active={true} versionStatus="draft" moduleName="decisions" onComplete={() => mutateDecisions()} steps={["Reading architecture", "Analyzing trade-offs", "Documenting decisions", "Adding rationale", "Saving decision log"]} />
            </div>
          </div>
        ) : decisions.length === 0 ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
            <EmptyState
              icon={BookOpen}
              title="No decisions recorded"
              description="Generate a decision log to capture every major product and technical choice — with reasoning and alternatives."
              action={<PrimaryButton onClick={generate}><Play style={{ width: 13, height: 13 }} />Generate Decisions</PrimaryButton>}
            />
          </div>
        ) : (
          <div className="d-content" style={{ height: "100%", overflowY: "auto", padding: "20px 20px 40px", backgroundColor: "var(--bg)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* ── KPI Row ── */}
              <div className="d-grid-4" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14 }}>
                <KPICard label="Total ADRs" value={decisions.length} icon={BookOpen} color={ACCENT} sub="architecture decisions" />
                <KPICard label="Accepted" value={statusCounts.accepted ?? 0} icon={CheckCircle2} color={C.success} sub={`of ${decisions.length} decisions`} />
                <KPICard label="Tags Used" value={Object.keys(tagCounts).length} icon={Tag} color={C.info} sub={`across ${decisions.length} ADRs`} />
                <KPICard label="With Alternatives" value={decisions.filter((d: any) => d.alternatives).length} icon={Scale} color={C.teal} sub="include trade-off analysis" />
              </div>

              {/* ── Charts Row ── */}
              <div className="d-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                {/* Status Pie */}
                {statusPieData.length > 0 && (
                  <PremiumCard title="Status Distribution" color={C.success} glowColor={C.success}>
                    <ResponsiveContainer width="100%" height={180}>
                      <PieChart>
                        <Pie data={statusPieData} dataKey="value" cx="50%" cy="50%" innerRadius={45} outerRadius={70} strokeWidth={2} stroke="var(--card)">
                          {statusPieData.map((d: any, i: number) => <Cell key={i} fill={d.fill} />)}
                        </Pie>
                        <Tooltip {...TOOLTIP_STYLE} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 12, marginTop: 4 }}>
                      {statusPieData.map((d: any) => (
                        <div key={d.name} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <div style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: d.fill }} />
                          <span style={{ fontSize: 10, color: C.muted }}>{d.name} ({d.value})</span>
                        </div>
                      ))}
                    </div>
                  </PremiumCard>
                )}

                {/* Tags Chart */}
                {tagsChartData.length > 0 && (
                  <PremiumCard glowColor={C.info}>
                    <div style={{ marginBottom: 16 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Decision Categories</div>
                      <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>Most used tags across ADRs</div>
                    </div>
                    <ResponsiveContainer width="100%" height={180}>
                      <BarChart data={tagsChartData} layout="vertical" barSize={18}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                        <XAxis type="number" {...AXIS_PROPS} allowDecimals={false} />
                        <YAxis type="category" dataKey="name" {...AXIS_PROPS} width={100} tick={{ fill: "var(--muted-fg)", fontSize: 10 }} />
                        <Tooltip {...TOOLTIP_STYLE} />
                        <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                          {tagsChartData.map((d: any, i: number) => <Cell key={i} fill={d.color} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </PremiumCard>
                )}
              </div>

              {/* ── Filter Bar ── */}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  { key: "all", label: "All", count: decisions.length, color: ACCENT },
                  ...Object.entries(STATUS_META).map(([key, meta]) => ({ key, label: meta.label, count: statusCounts[key] ?? 0, color: meta.color })),
                ].map(f => (
                  <button key={f.key} onClick={() => setStatusFilter(f.key)} style={{
                    padding: "5px 14px", borderRadius: 99, fontSize: 11, fontWeight: statusFilter === f.key ? 700 : 500,
                    border: `1px solid ${statusFilter === f.key ? `${f.color}40` : "var(--border)"}`,
                    cursor: "pointer", transition: "all 0.15s",
                    backgroundColor: statusFilter === f.key ? `${f.color}15` : "var(--card)",
                    color: statusFilter === f.key ? f.color : C.muted,
                  }}>
                    {f.label} ({f.count})
                  </button>
                ))}
              </div>

              {/* ── Decision Cards ── */}
              {filtered.map((d: any) => {
                const isExpanded2 = expanded === d.id
                const sm = STATUS_META[d.status] ?? STATUS_META.proposed

                return (
                  <div key={d.id}>
                    {/* Header Card */}
                    <div
                      style={{
                        ...card({
                          cursor: "pointer",
                          borderTop: `4px solid ${sm.color}`,
                          ...(isExpanded2 ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottom: "none" } : {}),
                        }),
                      }}
                      onClick={() => setExpanded(isExpanded2 ? null : d.id)}
                      onMouseEnter={e => { if (!isExpanded2) { e.currentTarget.style.borderColor = `${sm.color}50`; e.currentTarget.style.borderTopColor = sm.color; e.currentTarget.style.boxShadow = `0 4px 16px -4px ${sm.color}20` } }}
                      onMouseLeave={e => { if (!isExpanded2) { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderTopColor = sm.color; e.currentTarget.style.boxShadow = "none" } }}
                    >
                      <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${sm.color}10, transparent 70%)` }} />
                      <div style={{ display: "flex", alignItems: "flex-start", gap: 14, position: "relative" }}>
                        <div style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: `${sm.color}15`, border: `1px solid ${sm.color}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          {(() => { const Icon = sm.icon; return <Icon size={18} style={{ color: sm.color }} /> })()}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text, letterSpacing: "-0.01em", marginBottom: 6 }}>{d.title}</h3>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            <StatusBadge status={d.status} />
                            {(d.tags ?? []).slice(0, 4).map((t: string) => <TagBadge key={t} tag={t} />)}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                          <button
                            onClick={(e) => del(d.id, e)}
                            style={{ padding: "5px 8px", border: `1px solid var(--border)`, borderRadius: 6, background: "transparent", cursor: "pointer", color: C.muted, display: "flex", alignItems: "center" }}
                          >
                            <Trash2 size={12} />
                          </button>
                          <ChevronRight style={{
                            width: 16, height: 16, color: C.muted,
                            transition: "transform 0.2s",
                            transform: isExpanded2 ? "rotate(90deg)" : "none",
                          }} />
                        </div>
                      </div>
                    </div>

                    {/* Expanded Detail */}
                    {isExpanded2 && (
                      <div style={{
                        backgroundColor: "var(--card)", border: "1px solid var(--border)", borderTop: "none",
                        borderBottomLeftRadius: 14, borderBottomRightRadius: 14,
                        padding: "4px 22px 22px",
                      }}>
                        <div className="d-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                          {SECTION_META.map(({ key, label, icon: Icon, color }) => {
                            const val = d[key]
                            if (!val) return null
                            const isDecision = key === "decision"
                            return (
                              <div key={key} style={{
                                padding: "16px 18px", backgroundColor: "var(--bg)", borderRadius: 12,
                                border: `1px solid var(--border)`,
                                ...(isDecision ? { gridColumn: "1 / -1", borderLeft: `3px solid ${ACCENT}` } : {}),
                                transition: "border-color 0.15s",
                              }}
                                onMouseEnter={e => e.currentTarget.style.borderColor = `${color}40`}
                                onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; if (isDecision) e.currentTarget.style.borderLeftColor = ACCENT }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                                  <div style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                                    <Icon size={11} style={{ color }} />
                                  </div>
                                  <p style={{ fontSize: 10, fontWeight: 700, color, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</p>
                                </div>
                                <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.75, whiteSpace: "pre-wrap" }}>{val}</p>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}

              {filtered.length === 0 && (
                <div style={{ textAlign: "center", padding: 60 }}>
                  <p style={{ fontSize: 13, color: C.muted }}>No decisions match this filter</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
