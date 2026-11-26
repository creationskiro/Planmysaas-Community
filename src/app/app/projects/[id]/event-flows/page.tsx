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
  GitBranch, Play, ChevronRight, ArrowRight, Zap,
  Layers, Target, BarChart3, Users, Cpu, Globe,
  Shield, Activity, CheckCircle2, Clock, Workflow,
  Flag, AlertTriangle, Bot,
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

const FLOW_COLORS = ["#FF7A00", "#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4", "#84cc16", "#f97316", "#14b8a6", "#6366f1", "#ef4444"]

const ACTOR_META: Record<string, { color: string; icon: any }> = {
  User:     { color: "#3b82f6", icon: Users },
  System:   { color: "#22c55e", icon: Cpu },
  Admin:    { color: "#8b5cf6", icon: Shield },
  External: { color: "#f59e0b", icon: Globe },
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

function ActorBadge({ actor }: { actor: string }) {
  const m = ACTOR_META[actor] ?? { color: C.muted, icon: Users }
  const Icon = m.icon
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 6, backgroundColor: `${m.color}15`, color: m.color, border: `1px solid ${m.color}25` }}>
      <Icon size={9} />{actor}
    </span>
  )
}

function DomainBadge({ domain, color }: { domain: string; color: string }) {
  return (
    <span style={{ fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 99, backgroundColor: `${color}15`, color, border: `1px solid ${color}30` }}>
      {domain}
    </span>
  )
}

function Bullet({ items, color = ACCENT }: { items: string[]; color?: string }) {
  if (!items?.length) return null
  return (
    <ul style={{ display: "flex", flexDirection: "column", gap: 8, listStyle: "none", margin: 0, padding: 0 }}>
      {items.map((item: string, i: number) => (
        <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5, color: C.sub, lineHeight: 1.6 }}>
          <span style={{ color, flexShrink: 0, marginTop: 5, fontSize: 6 }}>●</span>{typeof item === "string" ? item : JSON.stringify(item)}
        </li>
      ))}
    </ul>
  )
}

// ── Main Page ───────────────────────────────────────────────────────────────
export default function EventFlowsPage() {
  const params = useParams()
  const projectId = params?.id as string

  const { data: flows = [], mutate: mutateFlows } = useProjectApi(projectId, "event-flows")
  // Auto-refresh on Nova task complete.
  useNovaTaskEvents(projectId, [], { onComplete: () => { void mutateFlows() } })
  const [expanded, setExpanded] = useState<string | null>(null)

  // The generate call returns 202 with a task id; follow that task until it
  // completes or fails (see use-stage-task.ts for why).
  const task = useStageTask({ onDone: () => mutateFlows() })
  const { generate, isGenerating, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint: "event-flows",
    body: { generate: true },
    onSuccess: task.start,
  })
  const generating = isGenerating || task.running


  // ── Derived Data ────────────────────────────────────────────────────────
  const totalActions = flows.reduce((s: number, f: any) => s + (f.actions?.length ?? 0), 0)
  const totalStates = flows.reduce((s: number, f: any) => s + (f.states?.length ?? 0), 0)
  const totalAutomations = flows.reduce((s: number, f: any) => s + (f.automations?.length ?? 0), 0)
  const domains = [...new Set<string>(flows.map((f: any) => f.domain).filter(Boolean))]

  // Actor distribution across all flows
  const actorCounts: Record<string, number> = {}
  flows.forEach((f: any) => {
    (f.actions ?? []).forEach((a: any) => {
      const actor = a.actor ?? "Unknown"
      actorCounts[actor] = (actorCounts[actor] ?? 0) + 1
    })
  })
  const actorPieData = Object.entries(actorCounts).map(([name, value]) => ({
    name, value, fill: ACTOR_META[name]?.color ?? C.muted,
  }))

  // Complexity chart: actions per flow
  const complexityData = flows.map((f: any, i: number) => ({
    name: f.name?.length > 16 ? f.name.slice(0, 16) + "..." : f.name,
    actions: f.actions?.length ?? 0,
    states: f.states?.length ?? 0,
    color: FLOW_COLORS[i % FLOW_COLORS.length],
  }))

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`
        @media (max-width: 768px) {
          .ef-grid-4 { grid-template-columns: 1fr 1fr !important; }
          .ef-grid-2 { grid-template-columns: 1fr !important; }
          .ef-content { padding: 16px 14px !important; }
        }
      `}</style>

      <PageHeader title="Workflow Maps" description="Event-storming maps for every major flow — triggers, actions, state machines, and automation candidates.">
        <PrimaryButton onClick={generate} loading={generating} loadingText="Generating…">
          <Play style={{ width: 13, height: 13 }} />Generate Flows
        </PrimaryButton>
      </PageHeader>

      <div style={{ padding: "12px 24px 0 24px" }}>
        <DepErrorBanner error={genError ?? task.failure} onClearError={() => { clearGenError(); task.clearFailure() }} onRetry={generate} />
      </div>

      <div style={{ flex: 1, overflow: "hidden" }}>
        {generating ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40, height: "100%" }}>
            <div style={{ maxWidth: 480, width: "100%" }}>
              <GenerationProgress active={true} versionStatus="draft" moduleName="event-flows" onComplete={() => mutateFlows()} steps={["Analyzing product modules", "Mapping user actions", "Defining triggers & states", "Building workflow diagrams", "Saving event flows"]} />
            </div>
          </div>
        ) : flows.length === 0 ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
            <EmptyState
              icon={GitBranch}
              title="No workflows yet"
              description="Generate workflow maps to see exactly how every key action flows through your product — step by step."
              action={<PrimaryButton onClick={generate}><Play style={{ width: 13, height: 13 }} />Generate Flows</PrimaryButton>}
            />
          </div>
        ) : (
          <div className="ef-content" style={{ height: "100%", overflowY: "auto", padding: "20px 20px 40px", backgroundColor: "var(--bg)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

              {/* ── KPI Row ── */}
              <div className="ef-grid-4" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14 }}>
                <KPICard label="Workflows" value={flows.length} icon={GitBranch} color={ACCENT} sub={`${domains.length} domains`} />
                <KPICard label="Total Steps" value={totalActions} icon={Activity} color={C.info} sub={`~${flows.length > 0 ? (totalActions / flows.length).toFixed(1) : 0} per flow`} />
                <KPICard label="State Machines" value={totalStates} icon={Workflow} color={C.teal} sub="states across all flows" />
                <KPICard label="Automations" value={totalAutomations} icon={Bot} color={C.warning} sub="automation candidates" />
              </div>

              {/* ── Charts Row ── */}
              <div className="ef-grid-2" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 14 }}>
                {/* Complexity Chart */}
                <PremiumCard glowColor={ACCENT}>
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Flow Complexity</div>
                    <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>Steps and states per workflow</div>
                  </div>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={complexityData} barSize={14}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="name" {...AXIS_PROPS} angle={-15} textAnchor="end" height={50} />
                      <YAxis {...AXIS_PROPS} allowDecimals={false} />
                      <Tooltip {...TOOLTIP_STYLE} />
                      <Bar dataKey="actions" name="Steps" radius={[4, 4, 0, 0]}>
                        {complexityData.map((d: any, i: number) => <Cell key={i} fill={d.color} />)}
                      </Bar>
                      <Bar dataKey="states" name="States" radius={[4, 4, 0, 0]}>
                        {complexityData.map((d: any, i: number) => <Cell key={i} fill={`${d.color}60`} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </PremiumCard>

                {/* Actor Distribution Pie */}
                {actorPieData.length > 0 && (
                  <PremiumCard title="Actor Distribution" color={C.info} glowColor={C.info}>
                    <ResponsiveContainer width="100%" height={180}>
                      <PieChart>
                        <Pie data={actorPieData} dataKey="value" cx="50%" cy="50%" innerRadius={45} outerRadius={70} strokeWidth={2} stroke="var(--card)">
                          {actorPieData.map((d: any, i: number) => <Cell key={i} fill={d.fill} />)}
                        </Pie>
                        <Tooltip {...TOOLTIP_STYLE} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10, marginTop: 4 }}>
                      {actorPieData.map((d: any) => (
                        <div key={d.name} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <div style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: d.fill }} />
                          <span style={{ fontSize: 10, color: C.muted }}>{d.name} ({d.value})</span>
                        </div>
                      ))}
                    </div>
                  </PremiumCard>
                )}
              </div>

              {/* ── Flow Cards ── */}
              {flows.map((flow: any, idx: number) => {
                const col = FLOW_COLORS[idx % FLOW_COLORS.length]
                const isExpanded = expanded === flow.id
                const actions: any[] = flow.actions ?? []
                const states: any[] = flow.states ?? []
                const automations: any[] = flow.automations ?? []

                return (
                  <div key={flow.id}>
                    {/* Header Card */}
                    <div
                      style={{
                        ...card({
                          cursor: "pointer",
                          borderTop: `4px solid ${col}`,
                          ...(isExpanded ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottom: "none" } : {}),
                        }),
                      }}
                      onClick={() => setExpanded(isExpanded ? null : flow.id)}
                      onMouseEnter={e => { if (!isExpanded) { e.currentTarget.style.borderColor = `${col}50`; e.currentTarget.style.borderTopColor = col; e.currentTarget.style.boxShadow = `0 4px 16px -4px ${col}20` } }}
                      onMouseLeave={e => { if (!isExpanded) { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderTopColor = col; e.currentTarget.style.boxShadow = "none" } }}
                    >
                      <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${col}10, transparent 70%)` }} />
                      <div style={{ display: "flex", alignItems: "flex-start", gap: 14, position: "relative" }}>
                        <div style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: `${col}15`, border: `1px solid ${col}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <Workflow size={18} style={{ color: col }} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text, letterSpacing: "-0.01em", marginBottom: 4 }}>{flow.name}</h3>
                          {flow.trigger && (
                            <p style={{ fontSize: 12, color: C.sub, marginBottom: 8 }}>
                              <span style={{ fontWeight: 600, color: C.text }}>Trigger:</span> {flow.trigger}
                            </p>
                          )}
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {flow.domain && <DomainBadge domain={flow.domain} color={col} />}
                            <span style={{ fontSize: 10, fontWeight: 600, padding: "3px 10px", borderRadius: 99, backgroundColor: `${C.info}15`, color: C.info }}>
                              {actions.length} steps
                            </span>
                            <span style={{ fontSize: 10, fontWeight: 600, padding: "3px 10px", borderRadius: 99, backgroundColor: `${C.teal}15`, color: C.teal }}>
                              {states.length} states
                            </span>
                            {automations.length > 0 && (
                              <span style={{ fontSize: 10, fontWeight: 600, padding: "3px 10px", borderRadius: 99, backgroundColor: `${C.warning}15`, color: C.warning }}>
                                {automations.length} automations
                              </span>
                            )}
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

                        {/* Actions — Step-by-step flow */}
                        {actions.length > 0 && (
                          <div style={{ marginTop: 4 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
                              <Activity size={11} style={{ color: col }} />
                              <p style={{ fontSize: 10, fontWeight: 700, color: col, textTransform: "uppercase", letterSpacing: "0.08em" }}>Action Flow</p>
                              <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: col, backgroundColor: `${col}15`, padding: "1px 6px", borderRadius: 99 }}>{actions.length}</span>
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                              {actions.map((a: any, i: number) => {
                                const am = ACTOR_META[a.actor] ?? { color: C.muted, icon: Users }
                                return (
                                  <div key={i}>
                                    <div style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "12px 16px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)", transition: "border-color 0.15s" }}
                                      onMouseEnter={e => e.currentTarget.style.borderColor = `${am.color}40`}
                                      onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
                                    >
                                      {/* Step number */}
                                      <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: `${col}15`, border: `1px solid ${col}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                        <span style={{ fontSize: 11, fontWeight: 800, color: col }}>{a.step ?? i + 1}</span>
                                      </div>
                                      <div style={{ flex: 1 }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                                          <ActorBadge actor={a.actor ?? "System"} />
                                          <p style={{ fontSize: 12.5, fontWeight: 600, color: C.text }}>{a.action}</p>
                                        </div>
                                        {a.systemResponse && (
                                          <div style={{ display: "flex", alignItems: "flex-start", gap: 6, marginTop: 4, paddingLeft: 2 }}>
                                            <ArrowRight size={10} style={{ color: C.success, flexShrink: 0, marginTop: 3 }} />
                                            <p style={{ fontSize: 11.5, color: C.sub, lineHeight: 1.5 }}>{a.systemResponse}</p>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                    {/* Connector line */}
                                    {i < actions.length - 1 && (
                                      <div style={{ display: "flex", justifyContent: "center", padding: "2px 0" }}>
                                        <div style={{ width: 2, height: 12, backgroundColor: "var(--border)", borderRadius: 99 }} />
                                      </div>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}

                        {/* States + Automations side by side */}
                        <div className="ef-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 14 }}>
                          {/* States */}
                          {states.length > 0 && (
                            <div style={{ padding: "16px 18px", backgroundColor: "var(--bg)", borderRadius: 12, border: "1px solid var(--border)" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
                                <div style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: `${C.teal}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                                  <Workflow size={11} style={{ color: C.teal }} />
                                </div>
                                <p style={{ fontSize: 10, fontWeight: 700, color: C.teal, textTransform: "uppercase", letterSpacing: "0.08em" }}>State Machine</p>
                                <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: C.teal, backgroundColor: `${C.teal}15`, padding: "1px 6px", borderRadius: 99 }}>{states.length}</span>
                              </div>
                              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                {states.map((s: any, i: number) => (
                                  <div key={i} style={{ padding: "10px 12px", backgroundColor: "var(--card)", borderRadius: 8, border: "1px solid var(--border)" }}>
                                    <p style={{ fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 3 }}>{s.state}</p>
                                    {s.description && <p style={{ fontSize: 11, color: C.sub, marginBottom: s.transitions?.length ? 6 : 0, lineHeight: 1.5 }}>{s.description}</p>}
                                    {s.transitions?.length > 0 && (
                                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                                        {s.transitions.map((t: string, j: number) => (
                                          <span key={j} style={{ fontSize: 9, fontWeight: 600, backgroundColor: `${C.info}15`, color: C.info, border: `1px solid ${C.info}25`, padding: "1px 7px", borderRadius: 99, display: "inline-flex", alignItems: "center", gap: 3 }}>
                                            <ArrowRight size={8} />{t}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Automations */}
                          {automations.length > 0 && (
                            <div style={{ padding: "16px 18px", backgroundColor: "var(--bg)", borderRadius: 12, border: "1px solid var(--border)" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
                                <div style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: `${C.warning}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                                  <Zap size={11} style={{ color: C.warning }} />
                                </div>
                                <p style={{ fontSize: 10, fontWeight: 700, color: C.warning, textTransform: "uppercase", letterSpacing: "0.08em" }}>Automation Candidates</p>
                                <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: C.warning, backgroundColor: `${C.warning}15`, padding: "1px 6px", borderRadius: 99 }}>{automations.length}</span>
                              </div>
                              <Bullet items={automations.map((a: any) => typeof a === "string" ? a : JSON.stringify(a))} color={C.warning} />
                            </div>
                          )}
                        </div>

                        {/* Notes */}
                        {flow.notes && (
                          <div style={{ padding: "12px 16px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)", marginTop: 12 }}>
                            <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Notes</p>
                            <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.6 }}>{flow.notes}</p>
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
