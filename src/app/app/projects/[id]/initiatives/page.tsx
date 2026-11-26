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
  Flag, Play, Layers, ChevronRight, Target, Zap,
  TrendingUp, BarChart3, Shield, Rocket, ArrowUpRight,
  ArrowDownRight, CheckCircle2, Clock, AlertTriangle,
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

const INIT_COLORS = ["#FF7A00", "#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4", "#84cc16", "#f97316", "#14b8a6"]

const PRIORITY_META: Record<string, { color: string; icon: any; label: string }> = {
  high:   { color: "#ef4444", icon: ArrowUpRight,   label: "High" },
  medium: { color: "#f59e0b", icon: Target,          label: "Medium" },
  low:    { color: "#22c55e", icon: ArrowDownRight,  label: "Low" },
}

const STATUS_META: Record<string, { color: string; icon: any; label: string }> = {
  planned:       { color: "#6366f1", icon: Clock,          label: "Planned" },
  "in-progress": { color: "#FF7A00", icon: Rocket,         label: "In Progress" },
  done:          { color: "#22c55e", icon: CheckCircle2,   label: "Done" },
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

function ScoreRing({ score, size = 72, color = ACCENT, label }: {
  score: number; size?: number; color?: string; label?: string
}) {
  const s = Math.max(0, Math.min(100, score))
  const r = (size - 10) / 2
  const circ = 2 * Math.PI * r
  const dash = (s / 100) * circ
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

function PriorityBadge({ priority }: { priority: string }) {
  const m = PRIORITY_META[priority] ?? PRIORITY_META.medium
  const Icon = m.icon
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 99, backgroundColor: `${m.color}15`, color: m.color, border: `1px solid ${m.color}30` }}>
      <Icon size={10} />{m.label}
    </span>
  )
}

function StatusBadge({ status }: { status: string }) {
  const m = STATUS_META[status] ?? STATUS_META.planned
  const Icon = m.icon
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 99, backgroundColor: `${m.color}15`, color: m.color, border: `1px solid ${m.color}30` }}>
      <Icon size={10} />{m.label}
    </span>
  )
}

function Bullet({ items, color = ACCENT }: { items: string[]; color?: string }) {
  if (!items?.length) return null
  return (
    <ul style={{ display: "flex", flexDirection: "column", gap: 8, listStyle: "none", margin: 0, padding: 0 }}>
      {items.map((item, i) => (
        <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5, color: C.sub, lineHeight: 1.6 }}>
          <span style={{ color, flexShrink: 0, marginTop: 5, fontSize: 6 }}>●</span>{item}
        </li>
      ))}
    </ul>
  )
}

// ── Main Page ───────────────────────────────────────────────────────────────
export default function InitiativesPage() {
  const params = useParams()
  const projectId = params?.id as string

  const { data: initiatives = [], mutate: mutateInitiatives } = useProjectApi(projectId, "initiatives")
  // Auto-refresh on Nova task complete.
  useNovaTaskEvents(projectId, [], { onComplete: () => { void mutateInitiatives() } })
  const [expanded, setExpanded] = useState<string | null>(null)

  // The generate call returns 202 with a task id; follow that task until it
  // completes or fails (see use-stage-task.ts for why).
  const task = useStageTask({ onDone: () => mutateInitiatives() })
  const { generate, isGenerating, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint: "initiatives",
    body: { generate: true },
    onSuccess: task.start,
  })
  const generating = isGenerating || task.running


  // ── Derived Data ────────────────────────────────────────────────────────
  const totalEpics = initiatives.reduce((sum: number, i: any) => sum + (i.epics?.length ?? 0), 0)
  const highPriority = initiatives.filter((i: any) => i.priority === "high").length
  const medPriority = initiatives.filter((i: any) => i.priority === "medium").length
  const lowPriority = initiatives.filter((i: any) => i.priority === "low").length
  const avgEpics = initiatives.length > 0 ? (totalEpics / initiatives.length).toFixed(1) : "0"

  // Chart: epics per initiative
  const epicsChartData = initiatives.map((init: any, i: number) => ({
    name: init.title?.length > 18 ? init.title.slice(0, 18) + "..." : init.title,
    epics: init.epics?.length ?? 0,
    color: INIT_COLORS[i % INIT_COLORS.length],
  }))

  // Pie: priority distribution
  const priorityPieData = [
    { name: "High", value: highPriority, fill: C.error },
    { name: "Medium", value: medPriority, fill: C.warning },
    { name: "Low", value: lowPriority, fill: C.success },
  ].filter(d => d.value > 0)

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`
        @media (max-width: 768px) {
          .i-grid-4 { grid-template-columns: 1fr 1fr !important; }
          .i-grid-2 { grid-template-columns: 1fr !important; }
          .i-content { padding: 16px 14px !important; }
        }
      `}</style>

      <PageHeader title="Initiatives" description="Strategic product goals broken into Initiative → Epic hierarchy for Agile delivery planning.">
        <PrimaryButton onClick={generate} loading={generating} loadingText="Generating…">
          <Play style={{ width: 13, height: 13 }} />Generate Initiatives
        </PrimaryButton>
      </PageHeader>

      <div style={{ padding: "12px 24px 0 24px" }}>
        <DepErrorBanner error={genError ?? task.failure} onClearError={() => { clearGenError(); task.clearFailure() }} onRetry={generate} />
      </div>

      <div style={{ flex: 1, overflow: "hidden" }}>
        {generating ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40, height: "100%" }}>
            <div style={{ maxWidth: 480, width: "100%" }}>
              <GenerationProgress active={true} versionStatus="draft" moduleName="initiatives" onComplete={() => mutateInitiatives()} steps={["Analyzing features", "Grouping into themes", "Defining strategic goals", "Prioritizing initiatives", "Saving initiative map"]} />
            </div>
          </div>
        ) : initiatives.length === 0 ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
            <EmptyState
              icon={Flag}
              title="No initiatives yet"
              description="Generate your product initiatives to see the big goals and how work is grouped — based on your features and product plan."
              action={<PrimaryButton onClick={generate}><Play style={{ width: 13, height: 13 }} />Generate Initiatives</PrimaryButton>}
            />
          </div>
        ) : (
          <div className="i-content" style={{ height: "100%", overflowY: "auto", padding: "20px 20px 40px", backgroundColor: "var(--bg)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* ── KPI Row ── */}
              <div className="i-grid-4" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14 }}>
                <KPICard label="Initiatives" value={initiatives.length} icon={Flag} color={ACCENT} sub="strategic goals" />
                <KPICard label="Total Epics" value={totalEpics} icon={Layers} color={C.info} sub={`~${avgEpics} per initiative`} />
                <KPICard label="High Priority" value={highPriority} icon={AlertTriangle} color={C.error} sub={`of ${initiatives.length} initiatives`} />
                <KPICard label="Scope Coverage" value={`${totalEpics} epics`} icon={BarChart3} color={C.teal} sub={`across ${initiatives.length} goals`} />
              </div>

              {/* ── Charts Row ── */}
              <div className="i-grid-2" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 14 }}>
                {/* Epics per Initiative */}
                <PremiumCard glowColor={ACCENT}>
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Epics per Initiative</div>
                    <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>Work breakdown across strategic goals</div>
                  </div>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={epicsChartData} barSize={28}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="name" {...AXIS_PROPS} angle={-15} textAnchor="end" height={50} />
                      <YAxis {...AXIS_PROPS} allowDecimals={false} />
                      <Tooltip {...TOOLTIP_STYLE} />
                      <Bar dataKey="epics" radius={[6, 6, 0, 0]}>
                        {epicsChartData.map((d: any, i: number) => <Cell key={i} fill={d.color} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </PremiumCard>

                {/* Priority Distribution Pie */}
                <PremiumCard title="Priority Split" color={C.error} glowColor={C.error}>
                  <ResponsiveContainer width="100%" height={180}>
                    <PieChart>
                      <Pie data={priorityPieData} dataKey="value" cx="50%" cy="50%" innerRadius={45} outerRadius={70} strokeWidth={2} stroke="var(--card)">
                        {priorityPieData.map((d: any, i: number) => <Cell key={i} fill={d.fill} />)}
                      </Pie>
                      <Tooltip {...TOOLTIP_STYLE} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div style={{ display: "flex", justifyContent: "center", gap: 14, marginTop: 4 }}>
                    {priorityPieData.map((d) => (
                      <div key={d.name} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <div style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: d.fill }} />
                        <span style={{ fontSize: 10, color: C.muted }}>{d.name} ({d.value})</span>
                      </div>
                    ))}
                  </div>
                </PremiumCard>
              </div>

              {/* ── Initiative Cards ── */}
              {initiatives.map((init: any, idx: number) => {
                const col = INIT_COLORS[idx % INIT_COLORS.length]
                const isExpanded = expanded === init.id
                const epicCount = init.epics?.length ?? 0

                return (
                  <div key={init.id}>
                    {/* Header Card */}
                    <div
                      style={{
                        ...card({
                          cursor: "pointer",
                          borderTop: `4px solid ${col}`,
                          ...(isExpanded ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottom: "none" } : {}),
                        }),
                      }}
                      onClick={() => setExpanded(isExpanded ? null : init.id)}
                      onMouseEnter={e => { if (!isExpanded) { e.currentTarget.style.borderColor = `${col}50`; e.currentTarget.style.borderTopColor = col; e.currentTarget.style.boxShadow = `0 4px 16px -4px ${col}20` } }}
                      onMouseLeave={e => { if (!isExpanded) { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderTopColor = col; e.currentTarget.style.boxShadow = "none" } }}
                    >
                      <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${col}10, transparent 70%)` }} />
                      <div style={{ display: "flex", alignItems: "flex-start", gap: 14, position: "relative" }}>
                        <div style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: `${col}15`, border: `1px solid ${col}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <Flag size={18} style={{ color: col }} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                            <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text, letterSpacing: "-0.01em" }}>{init.title}</h3>
                          </div>
                          {init.description && (
                            <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.6, marginBottom: 8 }}>{init.description}</p>
                          )}
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            <PriorityBadge priority={init.priority ?? "medium"} />
                            <StatusBadge status={init.status ?? "planned"} />
                            <span style={{ fontSize: 10, fontWeight: 600, padding: "3px 10px", borderRadius: 99, backgroundColor: `${col}15`, color: col, border: `1px solid ${col}30` }}>
                              {epicCount} epic{epicCount !== 1 ? "s" : ""}
                            </span>
                          </div>
                        </div>
                        <ChevronRight style={{
                          width: 16, height: 16, color: C.muted, flexShrink: 0, marginTop: 4,
                          transition: "transform 0.2s",
                          transform: isExpanded ? "rotate(90deg)" : "none",
                        }} />
                      </div>
                    </div>

                    {/* Expanded Detail */}
                    {isExpanded && (
                      <div style={{
                        backgroundColor: "var(--card)", border: "1px solid var(--border)", borderTop: "none",
                        borderBottomLeftRadius: 14, borderBottomRightRadius: 14,
                        padding: "0 22px 22px",
                      }}>
                        {/* Business Goal */}
                        {init.goal && (
                          <div style={{ padding: "16px 18px", backgroundColor: "var(--bg)", borderRadius: 12, border: "1px solid var(--border)", borderLeft: `3px solid ${C.success}`, marginBottom: 12, marginTop: 4 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                              <div style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: `${C.success}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                                <Target size={11} style={{ color: C.success }} />
                              </div>
                              <p style={{ fontSize: 10, fontWeight: 700, color: C.success, textTransform: "uppercase", letterSpacing: "0.08em" }}>Business Goal</p>
                            </div>
                            <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.75 }}>{init.goal}</p>
                          </div>
                        )}

                        {/* Epics Grid */}
                        {epicCount > 0 && (
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, marginTop: 4 }}>
                              <Layers size={11} style={{ color: col }} />
                              <p style={{ fontSize: 10, fontWeight: 700, color: col, textTransform: "uppercase", letterSpacing: "0.08em" }}>Epics</p>
                              <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: col, backgroundColor: `${col}15`, padding: "1px 6px", borderRadius: 99 }}>{epicCount}</span>
                            </div>
                            <div className="i-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                              {init.epics.map((epic: string, ei: number) => (
                                <div key={ei} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "12px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)", transition: "border-color 0.15s" }}
                                  onMouseEnter={e => e.currentTarget.style.borderColor = `${col}40`}
                                  onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
                                >
                                  <div style={{ width: 26, height: 26, borderRadius: 7, backgroundColor: `${col}15`, border: `1px solid ${col}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                    <span style={{ fontSize: 10, fontWeight: 800, color: col }}>E{ei + 1}</span>
                                  </div>
                                  <p style={{ fontSize: 12.5, color: C.text, lineHeight: 1.5 }}>{epic}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}

            </div>
          </div>
        )}
      </div>
    </div>
  )
}
