"use client"

import { useState, useEffect } from "react"
import { useParams } from "next/navigation"
import { useProjectApi, useAnalysisRuns, useResearchRuns } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts"
import {
  Shield, Target, TrendingUp, AlertTriangle, CheckCircle2,
  XCircle, Zap, BarChart3, Users, Layers, Clock,
  ArrowUpRight, ArrowDownRight, Lightbulb, Scale,
  Rocket, Eye, Flag, Play, Search, Loader2,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { PrimaryButton } from "@/components/shared/buttons"
import BCSHeroCard, { type PlanScoreResponse } from "./BCSHeroCard"

// ── Design Tokens ───────────────────────────────────────────────────────────
const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", pink: "#ec4899", teal: "#14b8a6",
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

function toNum(v: any, fallback = 0): number {
  if (typeof v === "number") return v
  if (typeof v === "string") { const n = parseFloat(v); if (!isNaN(n)) return n }
  return fallback
}

function verdictColor(score: number): string {
  if (score >= 75) return C.success
  if (score >= 50) return C.warning
  if (score >= 30) return ACCENT
  return C.error
}

function verdictLabel(score: number): string {
  if (score >= 80) return "Strong — Build with confidence"
  if (score >= 65) return "Promising — Solid foundation, ready to plan"
  if (score >= 50) return "Moderate — Strengthen weak areas before building"
  if (score >= 35) return "Risky — Address blockers before committing"
  return "Weak — Fundamental issues need resolution"
}

function verdictIcon(score: number) {
  if (score >= 65) return CheckCircle2
  if (score >= 40) return AlertTriangle
  return XCircle
}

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

function BarScoreRow({ score, max = 100, color = ACCENT, label }: { score: number; max?: number; color?: string; label?: string }) {
  return (
    <div>
      {label && <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ fontSize: 11, color: C.sub }}>{label}</span>
        <span style={{ fontSize: 11, fontWeight: 700, color }}>{score}/{max}</span>
      </div>}
      <div style={{ height: 8, backgroundColor: "var(--border)", borderRadius: 99, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${Math.min(100, (score / max) * 100)}%`, borderRadius: 99, background: `linear-gradient(90deg, ${color}, ${color}cc)`, boxShadow: `0 0 10px ${color}40`, transition: "width 0.8s cubic-bezier(0.4,0,0.2,1)" }} />
      </div>
    </div>
  )
}

function SignalCard({ label, value, color, icon: Icon, detail }: {
  label: string; value: string; color: string; icon: any; detail?: string
}) {
  return (
    <div style={{ ...card(), cursor: "default" }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}50`; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${color}30` }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
    >
      <div style={{ position: "absolute", top: -24, right: -24, width: 90, height: 90, borderRadius: "50%", background: `radial-gradient(circle, ${color}15, transparent 70%)` }} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon size={13} style={{ color }} />
        </div>
        <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", position: "relative" }}>{label}</p>
      </div>
      <p style={{ fontSize: 15, fontWeight: 700, color, position: "relative" }}>{value}</p>
      {detail && <p style={{ fontSize: 11, color: C.muted, marginTop: 4, lineHeight: 1.5, position: "relative" }}>{detail}</p>}
    </div>
  )
}

function Bullet({ items, color = ACCENT }: { items: string[]; color?: string }) {
  if (!items?.length) return null
  return (
    <ul style={{ display: "flex", flexDirection: "column", gap: 8, listStyle: "none", margin: 0, padding: 0 }}>
      {items.map((item: string, i: number) => (
        <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5, color: C.sub, lineHeight: 1.6 }}>
          <span style={{ color, flexShrink: 0, marginTop: 5, fontSize: 6 }}>●</span>{item}
        </li>
      ))}
    </ul>
  )
}

// ── Step Card for prerequisites ─────────────────────────────────────────────
function PrereqStep({ label, description, status, icon: Icon, color, onRun, running }: {
  label: string; description: string; status: "done" | "missing" | "running"
  icon: any; color: string; onRun: () => void; running?: boolean
}) {
  return (
    <div style={{ ...card({ display: "flex" as any, alignItems: "center" as any, gap: 16 }) }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}50` }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)" }}
    >
      <div style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: status === "done" ? `${C.success}15` : `${color}15`, border: `1px solid ${status === "done" ? `${C.success}25` : `${color}25`}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        {status === "done" ? <CheckCircle2 size={20} style={{ color: C.success }} /> :
         status === "running" ? <Loader2 size={20} style={{ color, animation: "spin 1s linear infinite" }} className="animate-spin" /> :
         <Icon size={20} style={{ color }} />}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
          <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{label}</p>
          {status === "done" && <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 99, backgroundColor: `${C.success}15`, color: C.success }}>Complete</span>}
          {status === "running" && <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 99, backgroundColor: `${color}15`, color }}>Running...</span>}
        </div>
        <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.5 }}>{description}</p>
      </div>
      {status === "missing" && (
        <PrimaryButton onClick={onRun} loading={running}>
          <Play style={{ width: 13, height: 13 }} />Run
        </PrimaryButton>
      )}
    </div>
  )
}

// ── Main Page ───────────────────────────────────────────────────────────────
// Renamed from IdeaValidationPage in Sprint 7 — this is now the FALLBACK
// dashboard rendered by `page.tsx` when a project has NO source-Idea
// validation (e.g. legacy projects created before the Idea system, or
// promoted-without-validation manual creates). When a source Idea exists,
// the new server `page.tsx` renders ProjectValidationView above this.
export default function LegacyValidationDashboard() {
  const params = useParams()
  const projectId = params?.id as string

  const { data: idea } = useProjectApi(projectId, "idea")
  const { data: analysisRuns = [], mutate: mutateAnalysis } = useAnalysisRuns(projectId)
  const { data: researchRuns = [], mutate: mutateResearch } = useResearchRuns(projectId)
  // Plan Completeness, Idea Strength and the public tier — all computed on the
  // server. This page displays them; it does not recompute either score.
  const { data: planScore, isLoading: planScoreLoading, mutate: mutatePlanScore } =
    useProjectApi(projectId, "bcs") as { data: PlanScoreResponse | undefined; isLoading: boolean; mutate: () => Promise<unknown> }
  const ideaStrength = planScore?.ideaStrength ?? null

  // Auto-refresh on ANY Nova task complete — research/analysis pipelines
  // can land via the agent loop, not just the legacy buttons on this page.
  useNovaTaskEvents(projectId, [], {
    onComplete: () => { void mutateResearch(); void mutateAnalysis(); void mutatePlanScore() },
  })

  const [runningResearch, setRunningResearch] = useState(false)
  const [runningAnalysis, setRunningAnalysis] = useState(false)

  // Latest completed runs.
  // Analysis: route writes "complete" today, but older rows may have
  // "completed" (with d) — we accept both so projects generated before
  // 2026-04-19 still surface their verdict here.
  const latestAnalysis = analysisRuns.find((r: any) => r.status === "complete" || r.status === "completed")
  const analysis = latestAnalysis?.providerId ? (() => { try { return JSON.parse(latestAnalysis.providerId) } catch { return null } })() : null
  const latestResearch = researchRuns.find((r: any) => r.status === "completed" || r.status === "skills_pending" || r.status === "complete")
  const research = latestResearch?.deepResearchJson ?? null

  const hasResearch = research !== null
  const hasAnalysis = analysis !== null

  // Auto-refresh when page loads to pick up data generated on other pages
  useEffect(() => {
    mutateResearch()
    mutateAnalysis()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Poll while research/analysis is running.
  // We treat any non-running, non-failed status as "done" for polling purposes
  // — matches the lenient filter above.
  useEffect(() => {
    const researchRunning = researchRuns.some((r: any) => r.status === "running")
    if (researchRunning) {
      setRunningResearch(true)
      const t = setInterval(async () => {
        const fresh = await mutateResearch()
        if (fresh && !fresh.some((r: { status: string }) => r.status === "running")) { setRunningResearch(false); void mutatePlanScore() }
      }, 4000)
      return () => clearInterval(t)
    } else { setRunningResearch(false) }
  }, [researchRuns, mutateResearch, mutatePlanScore])

  useEffect(() => {
    const analysisRunning = analysisRuns.some((r: any) => r.status === "running")
    if (analysisRunning) {
      setRunningAnalysis(true)
      const t = setInterval(async () => {
        const fresh = await mutateAnalysis()
        if (fresh && !fresh.some((r: { status: string }) => r.status === "running")) { setRunningAnalysis(false); void mutatePlanScore() }
      }, 4000)
      return () => clearInterval(t)
    } else { setRunningAnalysis(false) }
  }, [analysisRuns, mutateAnalysis, mutatePlanScore])

  const triggerResearch = async () => {
    setRunningResearch(true)
    try {
      await fetch(`/api/projects/${projectId}/research`, { method: "POST" })
      await mutateResearch()
    } catch { setRunningResearch(false) }
  }

  const triggerAnalysis = async () => {
    setRunningAnalysis(true)
    try {
      await fetch(`/api/projects/${projectId}/analysis`, { method: "POST" })
      await mutateAnalysis()
    } catch { setRunningAnalysis(false) }
  }

  // ── Scores ──────────────────────────────────────────────────────────────
  const ideaData = Array.isArray(idea) ? null : idea
  const ideaCompleteness = ideaData?.completenessScore ?? (() => {
    let s = 0
    if (ideaData?.oneLineSummary) s += 15
    if (ideaData?.problemStatement) s += 20
    if (ideaData?.targetAudience) s += 15
    if (ideaData?.businessModel) s += 15
    if (ideaData?.keyFeatures && (ideaData.keyFeatures as any[]).length > 0) s += 15
    if (ideaData?.founderRules) s += 10
    if (ideaData?.productGoal) s += 5
    if (ideaData?.competitors) s += 5
    return s
  })()

  const pmfScore = analysis?.pmfScore?.score != null ? toNum(analysis.pmfScore.score) : null
  const pmfDimensions: any[] = analysis?.pmfScore?.dimensions ?? []
  const risks: any[] = analysis?.riskMatrix ?? []
  const highRisks = ideaStrength?.risk?.high ?? 0
  const totalRisks = ideaStrength?.risk?.total ?? risks.length
  const swot = analysis?.swot
  const strengthCount = swot?.strengths?.length ?? 0
  const weaknessCount = swot?.weaknesses?.length ?? 0

  const ideaScore = ideaStrength?.score ?? 0
  const vColor = verdictColor(ideaScore)
  const VIcon = verdictIcon(ideaScore)

  const bothComplete = hasResearch && hasAnalysis

  const pmfRadarData = pmfDimensions.map((d: any) => ({
    dimension: d.dimension?.length > 16 ? d.dimension.slice(0, 16) + "..." : d.dimension,
    score: toNum(d.score || d.level), fullMark: 100,
  }))

  const riskChartData = risks.slice(0, 8).map((r: any) => ({
    name: r.risk?.length > 20 ? r.risk.slice(0, 20) + "..." : r.risk,
    severity: toNum(r.likelihood) * toNum(r.impact),
  }))

  // The four signals behind Idea Strength, as scored by the server. Colours,
  // icons and the one-line details are presentation only.
  const signalMeta = {
    pmf:       { color: C.info,    icon: Target,     detail: analysis?.pmfScore?.label },
    viability: { color: C.success, icon: TrendingUp, detail: analysis?.overallLabel },
    risk:      { color: null,      icon: Shield,     detail: `Average severity of ${totalRisks} risks · ${highRisks} rated high` },
    research:  { color: C.teal,    icon: BarChart3,  detail: research?.criticSummary?.slice(0, 80) },
  } as const
  const dimensions = (ideaStrength?.signals ?? []).map((s) => {
    const m = signalMeta[s.key]
    return { label: s.label, score: s.score, color: m.color ?? verdictColor(s.score), icon: m.icon, detail: m.detail }
  })

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`
        @media (max-width: 768px) {
          .v-grid-3 { grid-template-columns: 1fr !important; }
          .v-grid-2 { grid-template-columns: 1fr !important; }
          .v-grid-hero { grid-template-columns: 1fr !important; }
          .v-content { padding: 16px 14px !important; }
        }
      `}</style>

      <PageHeader title="Idea Validation" description="Data-driven go/no-go verdict — powered by our research engine and analysis frameworks." />

      <div className="v-content" style={{ flex: 1, overflowY: "auto", padding: "20px 20px 40px", backgroundColor: "var(--bg)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

          {/* ═══════ ALWAYS-ON PLAN COMPLETENESS HERO ═══════
              Replaces the bare two-button prerequisite view as the page's
              first impression. Score works with whatever stages have data,
              so users always see something meaningful + the path to 80/90. */}
          <BCSHeroCard projectId={projectId} data={planScore} loading={planScoreLoading} />

          {/* ═══════ PREREQUISITES ═══════ */}
          {!bothComplete && (
            <>
              <PremiumCard title="Validation Pipeline" color={ACCENT} glowColor={ACCENT}>
                <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7, marginBottom: 16 }}>
                  Our system runs a full research and analysis pipeline on your idea — competitor analysis, market sizing, PMF scoring, SWOT, risk assessment, and more. Run both steps below to get your validation verdict.
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <PrereqStep
                    label="Market Research"
                    description="Competitor analysis, market sizing, positioning strategy, feature gaps, and research-backed insights."
                    status={runningResearch ? "running" : hasResearch ? "done" : "missing"}
                    icon={Search}
                    color={C.info}
                    onRun={triggerResearch}
                    running={runningResearch}
                  />
                  <PrereqStep
                    label="Product Analysis"
                    description="PMF scoring, SWOT analysis, Porter's 5 Forces, competitive positioning, risk matrix, and go-to-market strategy."
                    status={runningAnalysis ? "running" : hasAnalysis ? "done" : "missing"}
                    icon={BarChart3}
                    color={ACCENT}
                    onRun={triggerAnalysis}
                    running={runningAnalysis}
                  />
                </div>
              </PremiumCard>

              {/* Idea completeness nudge */}
              {ideaCompleteness < 70 && (
                <div style={{ ...card({ borderLeft: `4px solid ${C.warning}` }), display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: `${C.warning}15`, border: `1px solid ${C.warning}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Lightbulb size={16} style={{ color: C.warning }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 600, color: C.text }}>Idea is {ideaCompleteness}% complete</p>
                    <p style={{ fontSize: 12, color: C.sub, marginTop: 2, lineHeight: 1.5 }}>
                      The more detail you provide on the Idea page, the sharper every analysis will be. Fill in problem statement, target audience, business model, and key features for best results.
                    </p>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ═══════ VERDICT (only when both complete) ═══════ */}
          {bothComplete && (
            <>
              {/* Hero Verdict */}
              <div className="v-grid-hero" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                {ideaStrength && <div style={{ ...card() }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = `${vColor}50`; e.currentTarget.style.boxShadow = `0 8px 30px -8px ${vColor}25` }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
                >
                  <div style={{ position: "absolute", top: -40, right: -40, width: 150, height: 150, borderRadius: "50%", background: `radial-gradient(circle, ${vColor}12, transparent 70%)` }} />
                  <div style={{ display: "flex", alignItems: "center", gap: 24, position: "relative" }}>
                    <ScoreRing score={ideaScore} size={110} color={vColor} label="score" />
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Idea Strength</p>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                        <VIcon size={18} style={{ color: vColor }} />
                        <p style={{ fontSize: 17, fontWeight: 800, color: vColor }}>{ideaScore}/100</p>
                      </div>
                      <p style={{ fontSize: 13, fontWeight: 600, color: C.text, marginTop: 6, lineHeight: 1.4 }}>
                        {verdictLabel(ideaScore)}
                      </p>
                      <p style={{ fontSize: 12, color: C.sub, marginTop: 6, lineHeight: 1.5 }}>
                        {ideaStrength.source === "idea-validation"
                          ? "From your idea validation verdict."
                          : `How good the idea is, not how complete the plan is. Computed from ${dimensions.length} signals: ${dimensions.map((d) => d.label).join(", ")}.`}
                      </p>
                    </div>
                  </div>
                </div>}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <SignalCard label="PMF Score" value={pmfScore != null ? `${pmfScore}/100` : "—"} color={pmfScore != null ? verdictColor(pmfScore) : C.muted} icon={Target} detail={analysis?.pmfScore?.label?.slice(0, 50)} />
                  <SignalCard label="Risk Level" value={!ideaStrength?.risk ? "—" : highRisks > 0 ? `${highRisks} high` : "Low"} color={highRisks > 2 ? C.error : highRisks > 0 ? C.warning : C.success} icon={Shield} detail={`${totalRisks} total risks`} />
                  <SignalCard label="SWOT Balance" value={`${strengthCount}S / ${weaknessCount}W`} color={strengthCount > weaknessCount ? C.success : C.warning} icon={Scale} detail={strengthCount > weaknessCount ? "More strengths than weaknesses" : "Weaknesses need attention"} />
                  <SignalCard label="Market" value={analysis?.tam?.confidence ?? "—"} color={analysis?.tam?.confidence === "high" ? C.success : analysis?.tam?.confidence === "medium" ? C.warning : C.muted} icon={TrendingUp} detail={analysis?.tam?.marketMaturity} />
                </div>
              </div>

              {/* Dimension Bars */}
              {dimensions.length > 0 && <PremiumCard title="Idea Strength Signals" glowColor={ACCENT}>
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {dimensions.map((d) => (
                    <div key={d.label}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                        <div style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: `${d.color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <d.icon size={11} style={{ color: d.color }} />
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 600, color: C.text, flex: 1 }}>{d.label}</span>
                        <span style={{ fontSize: 13, fontWeight: 800, color: d.color }}>{d.score}</span>
                      </div>
                      <BarScoreRow score={d.score} color={d.color} />
                      {d.detail && <p style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{d.detail}</p>}
                    </div>
                  ))}
                </div>
              </PremiumCard>}

              {/* PMF Radar + Risk Chart */}
              {(pmfRadarData.length > 0 || riskChartData.length > 0) && (
                <div className="v-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  {pmfRadarData.length > 0 && (
                    <PremiumCard glowColor={C.info}>
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>PMF Dimension Radar</div>
                        <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>Product-Market Fit across key dimensions</div>
                      </div>
                      <ResponsiveContainer width="100%" height={260}>
                        <RadarChart data={pmfRadarData}>
                          <PolarGrid stroke="var(--border)" />
                          <PolarAngleAxis dataKey="dimension" tick={{ fill: C.sub, fontSize: 10 }} />
                          <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: C.muted, fontSize: 9 }} />
                          <Radar name="Score" dataKey="score" stroke={C.info} fill={C.info} fillOpacity={0.2} strokeWidth={2} />
                          <Tooltip {...TOOLTIP_STYLE} />
                        </RadarChart>
                      </ResponsiveContainer>
                    </PremiumCard>
                  )}
                  {riskChartData.length > 0 && (
                    <PremiumCard glowColor={C.error}>
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Risk Severity</div>
                        <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>Top risks by likelihood x impact</div>
                      </div>
                      <ResponsiveContainer width="100%" height={260}>
                        <BarChart data={riskChartData} layout="vertical" barSize={18}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                          <XAxis type="number" {...AXIS_PROPS} domain={[0, 100]} />
                          <YAxis type="category" dataKey="name" {...AXIS_PROPS} width={130} />
                          <Tooltip {...TOOLTIP_STYLE} />
                          <Bar dataKey="severity" radius={[0, 6, 6, 0]}>
                            {riskChartData.map((d: any, i: number) => <Cell key={i} fill={d.severity >= 50 ? C.error : d.severity >= 30 ? C.warning : C.success} />)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </PremiumCard>
                  )}
                </div>
              )}

              {/* SWOT */}
              {swot && (
                <div className="v-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  {(["strengths", "weaknesses", "opportunities", "threats"] as const).map(key => {
                    const meta = {
                      strengths:     { color: C.success, icon: ArrowUpRight,  label: "Strengths" },
                      weaknesses:    { color: C.error,   icon: ArrowDownRight, label: "Weaknesses" },
                      opportunities: { color: ACCENT,    icon: Zap,           label: "Opportunities" },
                      threats:       { color: C.warning,  icon: AlertTriangle,  label: "Threats" },
                    }[key]
                    const items = swot[key]
                    if (!items?.length) return null
                    const Icon = meta.icon
                    return (
                      <div key={key} style={{ backgroundColor: `${meta.color}08`, border: `1px solid ${meta.color}20`, borderRadius: 14, padding: 20, transition: "all 0.2s" }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor = meta.color + "50"; e.currentTarget.style.transform = "translateY(-2px)" }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = meta.color + "20"; e.currentTarget.style.transform = "none" }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                          <div style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: `${meta.color}20`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <Icon size={14} style={{ color: meta.color }} />
                          </div>
                          <p style={{ fontSize: 12, fontWeight: 700, color: meta.color, textTransform: "uppercase", letterSpacing: "0.08em" }}>{meta.label}</p>
                          <span style={{ fontSize: 10, fontWeight: 700, color: meta.color, backgroundColor: `${meta.color}15`, padding: "2px 8px", borderRadius: 99, marginLeft: "auto" }}>{items.length}</span>
                        </div>
                        <Bullet items={items.slice(0, 4)} color={meta.color} />
                        {items.length > 4 && <p style={{ fontSize: 11, color: meta.color, marginTop: 8, fontWeight: 600 }}>+{items.length - 4} more</p>}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Strategic Recommendations */}
              {analysis?.strategicRecommendations?.length > 0 && (
                <PremiumCard title="What to Do Next" color={C.info} glowColor={C.info}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {analysis.strategicRecommendations.slice(0, 5).map((r: any, i: number) => {
                      const col = r.priority === "Critical" || r.priority === "High" ? C.error : r.priority === "Medium" ? C.warning : C.info
                      const badge = r.priority || r.phase?.replace(/-/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase())
                      return (
                        <div key={i} style={{ display: "flex", gap: 14, padding: "14px 16px", backgroundColor: "var(--bg)", borderRadius: 12, border: "1px solid var(--border)", transition: "border-color 0.15s" }}
                          onMouseEnter={e => e.currentTarget.style.borderColor = `${col}40`}
                          onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
                        >
                          <span style={{ flexShrink: 0, padding: "3px 10px", borderRadius: 99, fontSize: 10, fontWeight: 700, backgroundColor: `${col}15`, color: col, border: `1px solid ${col}30`, height: "fit-content", marginTop: 2 }}>{badge}</span>
                          <div>
                            <p style={{ fontSize: 13, fontWeight: 600, color: C.text, lineHeight: 1.4 }}>{r.recommendation}</p>
                            {r.rationale && <p style={{ fontSize: 12, color: C.sub, marginTop: 4, lineHeight: 1.5 }}>{r.rationale}</p>}
                            {r.timeframe && <p style={{ fontSize: 11, color: C.muted, marginTop: 6, display: "flex", alignItems: "center", gap: 4 }}><Clock size={10} />{r.timeframe}</p>}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </PremiumCard>
              )}

              {/* PMF Strength + Blocker */}
              {(analysis?.pmfScore?.mainStrength || analysis?.pmfScore?.mainBlocker) && (
                <div className="v-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  {analysis.pmfScore.mainStrength && (
                    <PremiumCard title="Biggest Advantage" color={C.success} glowColor={C.success}>
                      <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{analysis.pmfScore.mainStrength}</p>
                    </PremiumCard>
                  )}
                  {analysis.pmfScore.mainBlocker && (
                    <PremiumCard title="Biggest Blocker" color={C.error} glowColor={C.error}>
                      <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{analysis.pmfScore.mainBlocker}</p>
                    </PremiumCard>
                  )}
                </div>
              )}

              {/* Research Verdict */}
              {research?.finalTakeaway && (
                <PremiumCard title="Market Research Verdict" color={C.teal} glowColor={C.teal}>
                  <div className="v-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    {[
                      { label: "Best Opportunity", value: research.finalTakeaway.bestOpportunity, color: C.success },
                      { label: "Strongest Positioning", value: research.finalTakeaway.strongestPositioning, color: ACCENT },
                      { label: "Product Type", value: research.finalTakeaway.productType, color: C.info },
                      { label: "Trap to Avoid", value: research.finalTakeaway.trapToAvoid, color: C.error },
                    ].filter((s: any) => s.value).map((s: any) => (
                      <div key={s.label} style={{ padding: "14px 16px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                        <p style={{ fontSize: 10, fontWeight: 700, color: s.color, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>{s.label}</p>
                        <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.6 }}>{s.value}</p>
                      </div>
                    ))}
                  </div>
                </PremiumCard>
              )}
            </>
          )}

          {/* ═══════ DEEP DIVE LINKS ═══════ */}
          {(hasResearch || hasAnalysis) && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }} className="v-grid-hero">
              <a href={`/app/projects/${projectId}/research`} style={{ textDecoration: "none" }}>
                <div style={{ ...card({ cursor: "pointer" }) }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = `${C.info}50`; e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${C.info}20` }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none"; e.currentTarget.style.boxShadow = "none" }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: `${C.info}15`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Search size={13} style={{ color: C.info }} />
                    </div>
                    <p style={{ fontSize: 12, fontWeight: 700, color: C.info, textTransform: "uppercase", letterSpacing: "0.06em" }}>Full Research Report</p>
                  </div>
                  <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.6 }}>
                    Competitor deep-dives, market sizing, feature gaps, positioning strategy, and all research data.
                  </p>
                </div>
              </a>
              <a href={`/app/projects/${projectId}/analysis`} style={{ textDecoration: "none" }}>
                <div style={{ ...card({ cursor: "pointer" }) }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = `${ACCENT}50`; e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${ACCENT}20` }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none"; e.currentTarget.style.boxShadow = "none" }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: `${ACCENT}15`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <BarChart3 size={13} style={{ color: ACCENT }} />
                    </div>
                    <p style={{ fontSize: 12, fontWeight: 700, color: ACCENT, textTransform: "uppercase", letterSpacing: "0.06em" }}>Full Analysis Report</p>
                  </div>
                  <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.6 }}>
                    SWOT, PMF scoring, Porter&apos;s 5 Forces, TAM/SAM/SOM, risk matrix, and go-to-market strategy.
                  </p>
                </div>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
