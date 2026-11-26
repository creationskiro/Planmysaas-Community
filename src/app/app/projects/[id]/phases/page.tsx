"use client"

import { useState, useEffect, lazy, Suspense } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useGenerateStage } from "@/hooks/use-generate-stage"
import { DepErrorBanner } from "@/components/shared/dep-error-banner"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie,
} from "recharts"
import {
  Milestone, Play, Clock, CheckSquare, AlertTriangle,
  ChevronRight, Calendar, Target, ShieldAlert, Layers,
  ArrowRight, Zap, Shield, Rocket, BarChart3, Flag,
  TrendingUp, GitBranch, ChevronDown,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"
import { GenerationProgress } from "@/components/generation/generation-progress"
import { VersionDropdown } from "@/components/shared/version-dropdown"

// ── Design Tokens ───────────────────────────────────────────────────────────
const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", pink: "#ec4899", teal: "#14b8a6",
}

const PHASE_COLORS = ["#FF7A00", "#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4", "#84cc16"]

const TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12, color: "var(--fg)" },
  labelStyle: { color: "var(--fg)", fontWeight: 600, marginBottom: 4 },
  cursor: { stroke: ACCENT, strokeWidth: 1, strokeDasharray: "4 4" },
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

function BarScore({ score, max = 10, color = ACCENT }: { score: number; max?: number; color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ flex: 1, height: 8, backgroundColor: "var(--border)", borderRadius: 99, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${Math.min(100, (score / max) * 100)}%`, borderRadius: 99, background: `linear-gradient(90deg, ${color}, ${color}cc)`, boxShadow: `0 0 10px ${color}40`, transition: "width 0.8s cubic-bezier(0.4,0,0.2,1)" }} />
      </div>
      <span style={{ fontSize: 13, fontWeight: 700, color: C.text, minWidth: 24, textAlign: "right" }}>{score}</span>
    </div>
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

const ReleaseView = lazy(() => import("@/components/phases/release-view"))

type Tab = "summary" | "timeline" | "milestones" | "risks" | "dependencies" | "releases"

const TABS: { id: Tab; label: string; icon: any }[] = [
  { id: "summary",      label: "Executive Summary", icon: BarChart3 },
  { id: "timeline",     label: "Phase Timeline",    icon: Calendar },
  { id: "milestones",   label: "Milestones",        icon: Flag },
  { id: "risks",        label: "Risk Register",     icon: ShieldAlert },
  { id: "dependencies", label: "Dependencies",      icon: GitBranch },
  { id: "releases",     label: "Release Plan",      icon: Rocket },
]

// ── Main Page ───────────────────────────────────────────────────────────────
export default function PhasesPage() {
  const params = useParams()
  const projectId = params?.id as string

  const { data: versions = [], mutate: mutateVersions } = useProjectApi(projectId, "phases")
  const [selected, setSelected] = useState<any>(null)
  const [generating, setGenerating] = useState(false)
  const [showProgress, setShowProgress] = useState(false)

  // Auto-refresh on Nova background task completion (no manual refresh).
  useNovaTaskEvents(projectId, ["phases.regenerate"], {
    onComplete: () => { void mutateVersions() },
    onFailed:   () => { void mutateVersions() },
  })
  // Audit fix #7.1: read initial tab from URL ?tab= so deep links land on
  // the right view (used by /release-planning redirect to land on
  // ?tab=releases). Whitelisted to known Tab values to prevent garbage.
  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window === "undefined") return "summary"
    const t = new URLSearchParams(window.location.search).get("tab")
    const valid: Tab[] = ["summary", "timeline", "milestones", "risks", "dependencies", "releases"]
    return (valid as string[]).includes(t ?? "") ? (t as Tab) : "summary"
  })
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  useEffect(() => {
    if (versions.length > 0 && !selected) {
      setSelected(versions.find((v: any) => v.status !== "draft") ?? versions[0])
    } else if (selected) {
      const fresh = versions.find((v: any) => v.id === selected.id)
      if (fresh && fresh.status !== selected.status) setSelected(fresh)
    }
  }, [versions, selected])

  useEffect(() => {
    const drafts = versions.filter((v: any) => v.status === "draft")
    if (!drafts.length) return
    const t = setInterval(() => mutateVersions(), 4000)
    return () => clearInterval(t)
  }, [versions, mutateVersions])

  const { generate, isGenerating, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint: "phases",
    onSuccess: async () => {
      setShowProgress(true)
      const fresh = await mutateVersions()
      if (fresh?.length) setSelected(fresh[0])
    },
  })
  useEffect(() => { setGenerating(isGenerating) }, [isGenerating])

  // ── Derived Data ──────────────────────────────────────────────────────
  const phases: any[] = selected?.phases ?? []
  const totalWeeks = phases.reduce((a: number, p: any) => a + (p.estimatedWeeks || 0), 0)
  const totalMilestones = phases.reduce((a: number, p: any) => a + (p.milestones?.length || 0), 0)
  const totalRisks = phases.reduce((a: number, p: any) => a + (p.risks?.length || 0), 0)
  const totalDeps = phases.reduce((a: number, p: any) => a + (p.dependencies?.length || 0), 0)
  const totalDone = phases.reduce((a: number, p: any) => a + (p.definitionOfDone?.length || 0), 0)
  const longestPhase = phases.length > 0 ? phases.reduce((a: any, b: any) => (b.estimatedWeeks || 0) > (a.estimatedWeeks || 0) ? b : a, phases[0]) : null
  const avgWeeks = phases.length > 0 ? (totalWeeks / phases.length).toFixed(1) : "0"

  // Running weeks offset for Gantt-style
  let cumulativeWeek = 0
  const ganttData = phases.map((p: any, i: number) => {
    const start = cumulativeWeek
    cumulativeWeek += (p.estimatedWeeks || 0)
    return { name: p.name, start, weeks: p.estimatedWeeks || 0, end: cumulativeWeek, color: PHASE_COLORS[i % PHASE_COLORS.length] }
  })

  // Chart data: weeks per phase
  const weeksChartData = phases.map((p: any, i: number) => ({
    name: p.name?.length > 16 ? p.name.slice(0, 16) + "..." : p.name,
    weeks: p.estimatedWeeks || 0,
    milestones: p.milestones?.length || 0,
    risks: p.risks?.length || 0,
    color: PHASE_COLORS[i % PHASE_COLORS.length],
  }))

  // Pie chart: milestones distribution
  const pieData = phases.filter((p: any) => p.milestones?.length > 0).map((p: any, i: number) => ({
    name: p.name,
    value: p.milestones?.length || 0,
    fill: PHASE_COLORS[i % PHASE_COLORS.length],
  }))

  // Risk severity by phase
  const allRisks = phases.flatMap((p: any, i: number) =>
    (p.risks ?? []).map((r: string) => ({
      phase: p.name, phaseNum: p.phaseNumber,
      color: PHASE_COLORS[i % PHASE_COLORS.length], text: r,
    }))
  )

  // All dependencies
  const allDeps = phases.flatMap((p: any, i: number) =>
    (p.dependencies ?? []).map((d: string) => ({
      phase: p.name, phaseNum: p.phaseNumber,
      color: PHASE_COLORS[i % PHASE_COLORS.length], text: d,
    }))
  )

  const hasData = selected && selected.status !== "draft" && phases.length > 0

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`
        @media (max-width: 768px) {
          .p-grid-4 { grid-template-columns: 1fr 1fr !important; }
          .p-grid-3 { grid-template-columns: 1fr !important; }
          .p-grid-2 { grid-template-columns: 1fr !important; }
          .p-tabs { gap: 2px !important; padding: 0 12px !important; }
          .p-content { padding: 16px 14px !important; }
        }
      `}</style>

      <PageHeader title="Build Plan" description="A phased development roadmap — milestones, risks, dependencies, and timelines for every stage.">
        <VersionDropdown
          versions={versions}
          selected={selected}
          onSelect={setSelected}
          subtitle={(v) => `${v.phases?.length ?? 0} phases · ${v.phases?.reduce((a: number, p: any) => a + (p.estimatedWeeks || 0), 0)}w`}
        />
        <PrimaryButton onClick={generate} loading={generating} loadingText="Generating…">
          <Play style={{ width: 13, height: 13 }} />Generate Plan
        </PrimaryButton>
      </PageHeader>

      <div style={{ padding: "12px 24px 0 24px" }}>
        <DepErrorBanner error={genError} onClearError={clearGenError} onRetry={generate} />
      </div>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

        {!selected ? (
          <EmptyState
            icon={Milestone}
            title="No build plan yet"
            description="Generate a build plan to see your product broken into clear phases, with milestones, risks, and timelines at each stage."
            action={<PrimaryButton onClick={generate}><Play style={{ width: 13, height: 13 }} />Generate Plan</PrimaryButton>}
          />
        ) : showProgress && phases.length === 0 ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
            <div style={{ maxWidth: 480, width: "100%" }}>
              <GenerationProgress active={true} versionStatus={selected.status} moduleName="phases" onComplete={() => { setShowProgress(false); mutateVersions() }} />
            </div>
          </div>
        ) : hasData ? (
          <>
            {/* Tab Bar */}
            <div className="p-tabs" style={{ display: "flex", borderBottom: "1px solid var(--border)", padding: "0 16px", gap: 2, backgroundColor: "var(--card)", overflowX: "auto", flexShrink: 0 }}>
              {TABS.map(({ id, label, icon: Icon }) => (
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
            <div className="p-content" style={{ flex: 1, overflowY: "auto", padding: "20px 20px 40px", backgroundColor: "var(--bg)" }}>

{/* ═══════════════════════ EXECUTIVE SUMMARY ═══════════════════════ */}
{tab === "summary" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

    {/* KPI Row */}
    <div className="p-grid-4" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14 }}>
      <KPICard label="Total Phases" value={phases.length} icon={Layers} color={ACCENT} sub={`${totalWeeks} weeks total`} />
      <KPICard label="Total Duration" value={`${totalWeeks}w`} icon={Calendar} color={C.info} sub={`~${avgWeeks}w avg per phase`} />
      <KPICard label="Milestones" value={totalMilestones} icon={Flag} color={C.success} sub={`across ${phases.length} phases`} />
      <KPICard label="Risks Identified" value={totalRisks} icon={ShieldAlert} color={C.error} sub={`${totalDeps} dependencies`} />
    </div>

    {/* Hero: Progress + Longest Phase */}
    <div className="p-grid-2" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 14 }}>
      <div style={{ ...card() }}
        onMouseEnter={e => { e.currentTarget.style.borderColor = `${ACCENT}50`; e.currentTarget.style.boxShadow = `0 8px 30px -8px ${ACCENT}25` }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
      >
        <div style={{ position: "absolute", top: -30, right: -30, width: 120, height: 120, borderRadius: "50%", background: `radial-gradient(circle, ${ACCENT}12, transparent 70%)` }} />
        <div style={{ display: "flex", alignItems: "center", gap: 20, position: "relative" }}>
          <ScoreRing score={Math.round((totalDone / Math.max(1, totalDone + totalRisks)) * 100)} size={88} label="readiness" />
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Build Readiness</p>
            <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginTop: 4, lineHeight: 1.3 }}>
              {phases.length} phases over {totalWeeks} weeks
            </p>
            <p style={{ fontSize: 12, color: C.sub, marginTop: 6, lineHeight: 1.6 }}>
              {totalDone} exit criteria defined, {totalMilestones} milestones planned, {totalRisks} risks tracked.
            </p>
          </div>
        </div>
      </div>
      {longestPhase && (
        <KPICard label="Longest Phase" value={longestPhase.name} icon={Clock} color={C.warning} sub={`${longestPhase.estimatedWeeks}w estimated`} />
      )}
    </div>

    {/* Duration Chart */}
    <PremiumCard glowColor={ACCENT}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: C.text, letterSpacing: "-0.01em" }}>Duration by Phase</div>
        <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>Estimated weeks per development phase</div>
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={weeksChartData} barSize={32}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="name" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} allowDecimals={false} />
          <Tooltip {...TOOLTIP_STYLE} formatter={(v: any, name: any) => [`${v}${name === "weeks" ? " weeks" : ""}`, name === "weeks" ? "Duration" : name]} />
          <Bar dataKey="weeks" radius={[6, 6, 0, 0]}>
            {weeksChartData.map((d, i) => <Cell key={i} fill={d.color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </PremiumCard>

    {/* Milestones Pie + Risks Per Phase */}
    <div className="p-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
      {pieData.length > 0 && (
        <PremiumCard title="Milestones Distribution" color={C.success} glowColor={C.success}>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={pieData} dataKey="value" cx="50%" cy="50%" innerRadius={50} outerRadius={80} strokeWidth={2} stroke="var(--card)">
                {pieData.map((d, i) => <Cell key={i} fill={d.fill} />)}
              </Pie>
              <Tooltip {...TOOLTIP_STYLE} formatter={(v: any) => [`${v} milestones`, ""]} />
            </PieChart>
          </ResponsiveContainer>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8, justifyContent: "center" }}>
            {pieData.map((d, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: d.fill }} />
                <span style={{ fontSize: 10, color: C.muted }}>{d.name} ({d.value})</span>
              </div>
            ))}
          </div>
        </PremiumCard>
      )}

      <PremiumCard title="Risk Density by Phase" color={C.error} glowColor={C.error}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {phases.map((p: any, i: number) => {
            const riskCount = p.risks?.length ?? 0
            const col = PHASE_COLORS[i % PHASE_COLORS.length]
            return (
              <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: col, minWidth: 80, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
                <div style={{ flex: 1 }}>
                  <BarScore score={riskCount} max={Math.max(...phases.map((ph: any) => ph.risks?.length ?? 0), 1)} color={riskCount > 2 ? C.error : riskCount > 0 ? C.warning : C.success} />
                </div>
              </div>
            )
          })}
        </div>
      </PremiumCard>
    </div>

    {/* Phase Cards Overview */}
    <PremiumCard title="Phase Breakdown" glowColor={C.info}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {phases.map((p: any, i: number) => {
          const col = PHASE_COLORS[i % PHASE_COLORS.length]
          return (
            <div key={p.id} style={{ padding: "16px 18px", backgroundColor: "var(--bg)", borderRadius: 12, border: "1px solid var(--border)", borderLeft: `4px solid ${col}`, transition: "border-color 0.15s" }}
              onMouseEnter={e => e.currentTarget.style.borderColor = `${col}50`}
              onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = col }}
            >
              {/* Wraps: on a narrow screen the chips drop under the text
                  instead of squeezing the description to a sliver. */}
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flex: "1 1 260px", minWidth: 0 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${col}15`, border: `1px solid ${col}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <span style={{ fontSize: 14, fontWeight: 800, color: col }}>{p.phaseNumber}</span>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{p.name}</p>
                    {p.description && <p style={{ fontSize: 11.5, color: C.sub, marginTop: 2, lineHeight: 1.5 }}>{p.description}</p>}
                  </div>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, flexShrink: 0 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 99, backgroundColor: `${col}15`, color: col, border: `1px solid ${col}30`, whiteSpace: "nowrap" }}>
                    ~{p.estimatedWeeks}w
                  </span>
                  <span style={{ fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 99, backgroundColor: `${C.success}15`, color: C.success, border: `1px solid ${C.success}30`, whiteSpace: "nowrap" }}>
                    {p.milestones?.length ?? 0} milestones
                  </span>
                  {(p.risks?.length ?? 0) > 0 && (
                    <span style={{ fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 99, backgroundColor: `${C.error}15`, color: C.error, border: `1px solid ${C.error}30`, whiteSpace: "nowrap" }}>
                      {p.risks.length} risks
                    </span>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </PremiumCard>
  </div>
)}

{/* ═══════════════════════ PHASE TIMELINE ═══════════════════════ */}
{tab === "timeline" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

    {/* Gantt-style horizontal bar chart */}
    <PremiumCard glowColor={ACCENT}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Development Timeline</div>
        <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>Gantt chart showing phase sequence over {totalWeeks} weeks</div>
      </div>
      <div style={{ maxHeight: isMobile ? "60vh" : "none", overflowY: isMobile ? "auto" : "visible" }}>
      <ResponsiveContainer width="100%" height={Math.max(180, phases.length * 48)}>
        <BarChart data={ganttData} layout="vertical" barSize={24}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
          <XAxis type="number" {...AXIS_PROPS} domain={[0, totalWeeks]} tickFormatter={(v) => `W${v}`} />
          <YAxis type="category" dataKey="name" {...AXIS_PROPS} width={120} tick={{ fill: "var(--muted-fg)", fontSize: 11, fontWeight: 600 }} />
          <Tooltip {...TOOLTIP_STYLE} formatter={(v: any, name: any) => {
            if (name === "start") return [`Week ${v}`, "Start"]
            return [`${v} weeks`, "Duration"]
          }} />
          <Bar dataKey="start" stackId="a" fill="transparent" radius={0} />
          <Bar dataKey="weeks" stackId="a" radius={[0, 8, 8, 0]}>
            {ganttData.map((d, i) => <Cell key={i} fill={d.color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      </div>
    </PremiumCard>

    {/* Phase detail cards with full breakdown */}
    {phases.map((p: any, i: number) => {
      const col = PHASE_COLORS[i % PHASE_COLORS.length]
      const g = ganttData[i]
      return (
        <div key={p.id} style={{ ...card({ borderLeft: `4px solid ${col}` }) }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = `${col}50`; e.currentTarget.style.borderLeftColor = col; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${col}25` }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = col; e.currentTarget.style.boxShadow = "none" }}
        >
          <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${col}10, transparent 70%)` }} />

          {/* Header */}
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16, position: "relative" }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: `${col}15`, border: `1px solid ${col}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <span style={{ fontSize: 18, fontWeight: 800, color: col }}>{p.phaseNumber}</span>
            </div>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 15, fontWeight: 700, color: C.text }}>{p.name}</p>
              {p.description && <p style={{ fontSize: 12.5, color: C.sub, marginTop: 2, lineHeight: 1.6 }}>{p.description}</p>}
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
              <span style={{ fontSize: 20, fontWeight: 800, color: col }}>~{p.estimatedWeeks}w</span>
              <span style={{ fontSize: 10, color: C.muted }}>Week {g?.start ?? 0} → {g?.end ?? 0}</span>
            </div>
          </div>

          {/* Sections grid */}
          <div className="p-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {/* Milestones */}
            {p.milestones?.length > 0 && (
              <div style={{ padding: "14px 16px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <Flag size={11} style={{ color: C.success }} />
                  <p style={{ fontSize: 10, fontWeight: 700, color: C.success, textTransform: "uppercase", letterSpacing: "0.08em" }}>Milestones</p>
                  <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: C.success, backgroundColor: `${C.success}15`, padding: "1px 6px", borderRadius: 99 }}>{p.milestones.length}</span>
                </div>
                <Bullet items={p.milestones} color={C.success} />
              </div>
            )}

            {/* Definition of Done */}
            {p.definitionOfDone?.length > 0 && (
              <div style={{ padding: "14px 16px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <CheckSquare size={11} style={{ color: C.info }} />
                  <p style={{ fontSize: 10, fontWeight: 700, color: C.info, textTransform: "uppercase", letterSpacing: "0.08em" }}>Exit Criteria</p>
                  <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: C.info, backgroundColor: `${C.info}15`, padding: "1px 6px", borderRadius: 99 }}>{p.definitionOfDone.length}</span>
                </div>
                <Bullet items={p.definitionOfDone} color={C.info} />
              </div>
            )}

            {/* Dependencies */}
            {p.dependencies?.length > 0 && (
              <div style={{ padding: "14px 16px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <GitBranch size={11} style={{ color: C.warning }} />
                  <p style={{ fontSize: 10, fontWeight: 700, color: C.warning, textTransform: "uppercase", letterSpacing: "0.08em" }}>Dependencies</p>
                  <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: C.warning, backgroundColor: `${C.warning}15`, padding: "1px 6px", borderRadius: 99 }}>{p.dependencies.length}</span>
                </div>
                <Bullet items={p.dependencies} color={C.warning} />
              </div>
            )}

            {/* Risks */}
            {p.risks?.length > 0 && (
              <div style={{ padding: "14px 16px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <AlertTriangle size={11} style={{ color: C.error }} />
                  <p style={{ fontSize: 10, fontWeight: 700, color: C.error, textTransform: "uppercase", letterSpacing: "0.08em" }}>Risks</p>
                  <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: C.error, backgroundColor: `${C.error}15`, padding: "1px 6px", borderRadius: 99 }}>{p.risks.length}</span>
                </div>
                <Bullet items={p.risks} color={C.error} />
              </div>
            )}
          </div>
        </div>
      )
    })}
  </div>
)}

{/* ═══════════════════════ MILESTONES ═══════════════════════ */}
{tab === "milestones" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    {/* Milestone count chart */}
    <PremiumCard glowColor={C.success}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Milestones per Phase</div>
        <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{totalMilestones} milestones across {phases.length} phases</div>
      </div>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={weeksChartData} barSize={28}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="name" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} allowDecimals={false} />
          <Tooltip {...TOOLTIP_STYLE} />
          <Bar dataKey="milestones" radius={[6, 6, 0, 0]}>
            {weeksChartData.map((d, i) => <Cell key={i} fill={d.color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </PremiumCard>

    {/* Milestones by phase */}
    {phases.filter((p: any) => p.milestones?.length > 0).map((p: any, i: number) => {
      const col = PHASE_COLORS[i % PHASE_COLORS.length]
      return (
        <PremiumCard key={p.id} color={col} glowColor={col}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: `${col}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: col }}>{p.phaseNumber}</span>
            </div>
            <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{p.name}</p>
            <span style={{ marginLeft: "auto", fontSize: 10, fontWeight: 700, color: col, backgroundColor: `${col}15`, padding: "2px 8px", borderRadius: 99 }}>{p.milestones.length} milestones</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {p.milestones.map((m: string, mi: number) => (
              <div key={mi} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)", transition: "border-color 0.15s" }}
                onMouseEnter={e => e.currentTarget.style.borderColor = `${col}40`}
                onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
              >
                <CheckSquare size={14} style={{ color: C.success, flexShrink: 0, marginTop: 1 }} />
                <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.6 }}>{m}</p>
              </div>
            ))}
          </div>
        </PremiumCard>
      )
    })}
  </div>
)}

{/* ═══════════════════════ RISKS ═══════════════════════ */}
{tab === "risks" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    {/* Risk count chart */}
    <PremiumCard glowColor={C.error}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Risk Distribution</div>
        <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{totalRisks} risks across {phases.filter((p: any) => p.risks?.length > 0).length} phases</div>
      </div>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={weeksChartData.filter(d => d.risks > 0)} barSize={28}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="name" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} allowDecimals={false} />
          <Tooltip {...TOOLTIP_STYLE} />
          <Bar dataKey="risks" radius={[6, 6, 0, 0]}>
            {weeksChartData.filter(d => d.risks > 0).map((d, i) => {
              return <Cell key={i} fill={d.risks > 2 ? C.error : C.warning} />
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </PremiumCard>

    {/* Risk cards */}
    {allRisks.length === 0 ? (
      <div style={{ textAlign: "center", padding: 60 }}>
        <p style={{ fontSize: 13, color: C.muted }}>No risks identified across any phase</p>
      </div>
    ) : allRisks.map((r, i) => (
      <div key={i} style={{ ...card({ display: "flex" as any, alignItems: "center" as any, gap: 14, borderLeft: `4px solid ${C.error}` }) }}
        onMouseEnter={e => e.currentTarget.style.borderColor = `${C.error}40`}
        onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = C.error }}
      >
        <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: `${C.error}15`, border: `1px solid ${C.error}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <AlertTriangle size={16} style={{ color: C.error }} />
        </div>
        <p style={{ flex: 1, fontSize: 13, color: C.text, lineHeight: 1.6 }}>{r.text}</p>
        <span style={{ fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 99, backgroundColor: `${r.color}15`, color: r.color, border: `1px solid ${r.color}30`, flexShrink: 0 }}>
          Phase {r.phaseNum}
        </span>
      </div>
    ))}
  </div>
)}

{/* ═══════════════════════ DEPENDENCIES ═══════════════════════ */}
{tab === "dependencies" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    {/* Deps per phase */}
    <div className="p-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
      <KPICard label="Total Dependencies" value={totalDeps} icon={GitBranch} color={C.warning} sub={`across ${phases.filter((p: any) => p.dependencies?.length > 0).length} phases`} />
      <KPICard label="Phases with Deps" value={`${phases.filter((p: any) => p.dependencies?.length > 0).length}/${phases.length}`} icon={Layers} color={C.info} sub="phases require prior work" />
    </div>

    {/* Dependency cards grouped by phase */}
    {phases.filter((p: any) => p.dependencies?.length > 0).map((p: any, i: number) => {
      const col = PHASE_COLORS[phases.indexOf(p) % PHASE_COLORS.length]
      return (
        <PremiumCard key={p.id} color={col} glowColor={col}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: `${col}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: col }}>{p.phaseNumber}</span>
            </div>
            <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{p.name}</p>
            <span style={{ marginLeft: "auto", fontSize: 10, fontWeight: 700, color: C.warning, backgroundColor: `${C.warning}15`, padding: "2px 8px", borderRadius: 99 }}>{p.dependencies.length} deps</span>
          </div>
          <Bullet items={p.dependencies} color={C.warning} />
        </PremiumCard>
      )
    })}

    {allDeps.length === 0 && (
      <div style={{ textAlign: "center", padding: 60 }}>
        <p style={{ fontSize: 13, color: C.muted }}>No dependencies identified</p>
      </div>
    )}
  </div>
)}

{/* ═══════════════════════ RELEASE PLAN ═══════════════════════ */}
{tab === "releases" && (
  <Suspense fallback={<div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 200, color: C.muted, fontSize: 13 }}>Loading release planning...</div>}>
    <ReleaseView />
  </Suspense>
)}

            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
