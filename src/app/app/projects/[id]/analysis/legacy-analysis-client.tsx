"use client"

import { useState, useEffect } from "react"
import { useParams } from "next/navigation"
import { useAnalysisRuns } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts"
import {
  BarChart3, Play, Loader2, TrendingUp, AlertTriangle,
  Crosshair, Target, ShieldAlert, Lightbulb, MapPin,
  Clock, RefreshCw, CheckCircle2, XCircle, ChevronDown,
  ArrowUpRight, ArrowDownRight, Layers, Shield, Zap,
  Rocket, DollarSign, Users, Cpu, BookOpen,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { GenerationProgress } from "@/components/generation/generation-progress"
import { useGenerateStage } from "@/hooks/use-generate-stage"
import { DepErrorBanner } from "@/components/shared/dep-error-banner"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"

// ── Design Tokens (CSS-var — light & dark safe) ──────────────────────────────
const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14,
  padding: "20px 22px", position: "relative", overflow: "hidden",
  transition: "all 0.2s ease", ...extra,
})

const TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12, color: "var(--fg)" },
  labelStyle: { color: "var(--fg)", fontWeight: 600, marginBottom: 4 },
  cursor: { stroke: "#FF7A00", strokeWidth: 1, strokeDasharray: "4 4" },
}

const AXIS_PROPS = {
  tick: { fill: "var(--muted-fg)", fontSize: 10 },
  tickLine: false as const,
  axisLine: false as const,
}

const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", pink: "#ec4899", teal: "#14b8a6",
}

type Tab =
  | "summary" | "swot" | "tam" | "porter"
  | "bmc" | "positioning" | "risk" | "pmf" | "gtm"

const TABS: { id: Tab; label: string; icon: any }[] = [
  { id: "summary",     label: "Executive Summary", icon: BarChart3 },
  { id: "swot",        label: "SWOT",              icon: Target },
  { id: "tam",         label: "TAM / SAM / SOM",   icon: TrendingUp },
  { id: "porter",      label: "Porter's 5 Forces",  icon: Crosshair },
  { id: "bmc",         label: "Business Model",     icon: MapPin },
  { id: "positioning", label: "Positioning",        icon: ShieldAlert },
  { id: "risk",        label: "Risk Matrix",        icon: AlertTriangle },
  { id: "pmf",         label: "PMF Score",          icon: CheckCircle2 },
  { id: "gtm",         label: "Go-to-Market",       icon: Lightbulb },
]

// ── Backward-compat helpers (old runs may lack numeric fields) ───────────────
function toNum(v: any, fallback = 0): number {
  if (typeof v === "number") return v
  if (typeof v === "string") {
    const n = parseFloat(v)
    if (!isNaN(n)) return n
    const map: Record<string, number> = { high: 8, medium: 5, low: 2, strong: 85, moderate: 55, weak: 25 }
    return map[v.toLowerCase()] ?? fallback
  }
  return fallback
}
/** Extract just the dollar/number portion from a value like "$0.5B-$1.5B annual software spend..." */
function extractShortValue(v: string): { short: string; rest: string } {
  if (!v) return { short: "—", rest: "" }
  // Match patterns like "$0.5B-$1.5B", "$80M-$250M", "$2M-$10M ARR", "1-3B", etc.
  const m = v.match(/^(\$?[\d.,]+[BKMGT]?\s*[-–—to]+\s*\$?[\d.,]+[BKMGT]?\s*(?:ARR|MRR)?)/i)
    || v.match(/^(\$?[\d.,]+\s*[BKMGT](?:illion)?)/i)
    || v.match(/^([^,]{0,30}?)(?:\s+(?:annual|monthly|total|potential|over|across|among|if|in|for)\b)/i)
  if (m) {
    const short = m[1].trim()
    const rest = v.slice(m[0].length).trim()
    return { short, rest: rest.replace(/^[,.\-–—\s]+/, "") }
  }
  // If short enough, just use it
  if (v.length <= 25) return { short: v, rest: "" }
  return { short: v.slice(0, 25) + "...", rest: v }
}
function levelColor(level: string): string {
  const l = (level || "").toLowerCase()
  if (l === "high" || l === "strong" || l === "critical") return C.error
  if (l === "medium" || l === "moderate") return C.warning
  return C.success
}
function phaseColor(phase: string): string {
  if (phase === "build-now") return C.error
  if (phase === "validate-next") return C.warning
  if (phase === "expand-later") return C.info
  return "#71717a" // avoid
}
function phaseLabel(phase: string): string {
  return phase?.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()) ?? ""
}

// ── Premium Visual Components ────────────────────────────────────────────────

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
  // Auto-size: short values get large font, long text gets smaller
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

function BarScore({ score, max = 10, color = ACCENT, showLabel = true }: { score: number; max?: number; color?: string; showLabel?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ flex: 1, height: 8, backgroundColor: "var(--border)", borderRadius: 99, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${Math.min(100, (score / max) * 100)}%`, borderRadius: 99, background: `linear-gradient(90deg, ${color}, ${color}cc)`, boxShadow: `0 0 10px ${color}40`, transition: "width 0.8s cubic-bezier(0.4,0,0.2,1)" }} />
      </div>
      {showLabel && <span style={{ fontSize: 13, fontWeight: 700, color: C.text, minWidth: 24, textAlign: "right" }}>{score}</span>}
    </div>
  )
}

function ChartCard({ title, sub, height = 240, children }: { title: string; sub?: string; height?: number; children: React.ReactNode }) {
  return (
    <PremiumCard>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: C.text, letterSpacing: "-0.01em" }}>{title}</div>
        {sub && <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{sub}</div>}
      </div>
      <ResponsiveContainer width="100%" height={height}>{children as any}</ResponsiveContainer>
    </PremiumCard>
  )
}

function LevelBadge({ level, small }: { level: string; small?: boolean }) {
  const col = levelColor(level)
  return (
    <span style={{
      fontSize: small ? 9 : 10, fontWeight: 700, padding: small ? "1px 6px" : "2px 8px",
      borderRadius: 99, backgroundColor: `${col}15`, color: col, border: `1px solid ${col}30`,
    }}>{level}</span>
  )
}

const FORCE_COLORS: Record<number, string> = {
  1: "#22c55e", 2: "#22c55e", 3: "#84cc16", 4: "#84cc16",
  5: "#f59e0b", 6: "#f59e0b", 7: "#f97316", 8: "#f97316",
  9: "#ef4444", 10: "#ef4444",
}

const RISK_CAT_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  Market:    { bg: "#3b82f615", text: "#60a5fa", border: "#3b82f630" },
  Tech:      { bg: "#22c55e15", text: "#4ade80", border: "#22c55e30" },
  Execution: { bg: "#f9731615", text: "#fb923c", border: "#f9731630" },
  Financial: { bg: "#ef444415", text: "#f87171", border: "#ef444430" },
}

const PMF_COLORS = ["#FF7A00", "#6366f1", "#10b981", "#f59e0b", "#ec4899", "#14b8a6"]
const SWOT_META = {
  strengths:     { color: "#22c55e", bg: "#22c55e10", border: "#22c55e25", icon: ArrowUpRight,  label: "Strengths" },
  weaknesses:    { color: "#ef4444", bg: "#ef444410", border: "#ef444425", icon: ArrowDownRight, label: "Weaknesses" },
  opportunities: { color: "#FF7A00", bg: "#FF7A0010", border: "#FF7A0025", icon: Zap,           label: "Opportunities" },
  threats:       { color: "#f59e0b", bg: "#f59e0b10", border: "#f59e0b25", icon: AlertTriangle,  label: "Threats" },
} as const

// ── Main Page ────────────────────────────────────────────────────────────────
export default function AnalysisPage() {
  const params = useParams()
  const projectId = params?.id as string

  const [selectedRun, setSelectedRun] = useState<any>(null)
  const [analysis, setAnalysis] = useState<any>(null)
  const [tab, setTab] = useState<Tab>("summary")
  const [starting, setStarting] = useState(false)
  const [showProgress, setShowProgress] = useState(false)
  const [runsDropdown, setRunsDropdown] = useState(false)

  const { data: runs = [], mutate: mutateRuns } = useAnalysisRuns(projectId)

  // Auto-refresh on Nova task complete.
  useNovaTaskEvents(projectId, [], { onComplete: () => { void mutateRuns() } })

  useEffect(() => {
    if (runs.length > 0 && !selectedRun) {
      const latest = runs[0]
      setSelectedRun(latest)
      if (latest.status === "complete" && latest.providerId) {
        try { setAnalysis(JSON.parse(latest.providerId)) } catch {}
      }
    }
  }, [runs, selectedRun])

  useEffect(() => {
    const running = runs.find((r: any) => r.status === "running")
    if (!running) return
    const t = setInterval(async () => {
      const fresh = await mutateRuns()
      if (!fresh) return
      const updated = fresh.find((r: any) => r.id === running.id)
      if (updated?.status === "complete" && updated.providerId) {
        try { setAnalysis(JSON.parse(updated.providerId)) } catch {}
        setSelectedRun(updated)
        clearInterval(t)
      } else if (updated?.status === "failed") {
        setSelectedRun(updated)
        clearInterval(t)
      }
    }, 4000)
    return () => clearInterval(t)
  }, [runs, mutateRuns])

  const { generate: startAnalysis, isGenerating: startingGen, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint: "analysis",
    onSuccess: async (run: any) => {
      if (run?.id) setSelectedRun(run)
      setAnalysis(null)
      await mutateRuns()
    },
  })
  useEffect(() => {
    setStarting(startingGen)
    if (startingGen) setShowProgress(true)
  }, [startingGen])

  const selectRun = (run: any) => {
    setSelectedRun(run)
    if (run.status === "complete" && run.providerId) {
      try { setAnalysis(JSON.parse(run.providerId)) } catch {}
    } else { setAnalysis(null) }
  }

  const isRunning = selectedRun?.status === "running" && !analysis

  // ── Derived data (backward-compat safe) ──────────────────────────────────
  const overallNumeric = analysis ? toNum(analysis.overallScore, 0) : 0
  const overallLabel = analysis?.overallLabel || (typeof analysis?.overallScore === "string" ? analysis.overallScore : analysis?.scoreSentiment || "")

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`
        @media (max-width: 768px) {
          .a-grid-2 { grid-template-columns: 1fr !important; }
          .a-grid-3 { grid-template-columns: 1fr !important; }
          .a-grid-summary { grid-template-columns: 1fr !important; }
          .a-grid-risk { grid-template-columns: 1fr !important; gap: 8px !important; }
          .a-tabs { gap: 2px !important; padding: 0 12px !important; }
          .a-content { padding: 16px 14px !important; }
        }
      `}</style>
      <PageHeader title="Product Analysis" description="Senior-level business analysis using McKinsey frameworks — SWOT, TAM/SAM/SOM, Porter's 5 Forces, PMF scoring and more.">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {runs.length > 0 && (
            <div style={{ position: "relative" }}>
              <button onClick={() => setRunsDropdown(o => !o)} style={{
                display: "flex", alignItems: "center", gap: 6, padding: "7px 14px",
                borderRadius: 10, border: "1px solid var(--border)", backgroundColor: "var(--card)",
                fontSize: 12, fontWeight: 600, color: C.text, cursor: "pointer",
              }}>
                <Clock style={{ width: 12, height: 12, color: C.muted }} />
                {selectedRun ? `Run #${runs.length - runs.indexOf(selectedRun)}` : "Select Run"}
                <ChevronDown style={{ width: 12, height: 12, color: C.muted }} />
              </button>
              {runsDropdown && (
                <>
                  <div style={{ position: "fixed", inset: 0, zIndex: 49 }} onClick={() => setRunsDropdown(false)} />
                  <div style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 50, width: 240, backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "0 20px 60px -15px rgba(0,0,0,0.5)", overflow: "hidden" }}>
                    <div style={{ padding: "10px 14px 6px" }}>
                      <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: C.muted, textTransform: "uppercase" }}>Analysis Runs</p>
                    </div>
                    <div style={{ maxHeight: 260, overflowY: "auto" }}>
                      {runs.map((run: any, idx: number) => (
                        <button key={run.id} onClick={() => { selectRun(run); setRunsDropdown(false) }} style={{
                          width: "100%", textAlign: "left", padding: "10px 14px", border: "none",
                          borderTop: idx > 0 ? "1px solid var(--border)" : "none",
                          backgroundColor: selectedRun?.id === run.id ? `${ACCENT}10` : "transparent",
                          cursor: "pointer", color: C.text,
                        }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 3 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: selectedRun?.id === run.id ? ACCENT : C.text }}>Run #{runs.length - idx}</span>
                            {run.status === "complete" && <CheckCircle2 style={{ width: 12, height: 12, color: C.success }} />}
                            {run.status === "running" && <Loader2 style={{ width: 12, height: 12, color: ACCENT }} className="animate-spin" />}
                            {run.status === "failed" && <XCircle style={{ width: 12, height: 12, color: C.error }} />}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 4, color: C.muted }}>
                            <Clock style={{ width: 10, height: 10 }} />
                            <span style={{ fontSize: 11 }}>{new Date(run.createdAt).toLocaleDateString()}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
          <PrimaryButton onClick={startAnalysis} loading={starting || isRunning} loadingText={isRunning ? "Analyzing..." : "Running..."}>
            <Play style={{ width: 13, height: 13 }} />Run Analysis
          </PrimaryButton>
        </div>
      </PageHeader>

      <div style={{ padding: "12px 24px 0 24px" }}>
        <DepErrorBanner error={genError} onClearError={clearGenError} onRetry={startAnalysis} />
      </div>

      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

          {!selectedRun ? (
            <EmptyState icon={BarChart3} title="No analysis yet" description="Run a full business analysis using senior-level frameworks — SWOT, market sizing, competitive forces, PMF scoring and go-to-market strategy." action={<PrimaryButton onClick={startAnalysis}><Play style={{ width: 13, height: 13 }} />Run Analysis</PrimaryButton>} />
          ) : showProgress && !analysis ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
              <div style={{ maxWidth: 480, width: "100%" }}>
                <GenerationProgress
                  active={true}
                  versionStatus="running"
                  moduleName="analysis"
                  steps={["Evaluating market landscape", "Running SWOT analysis", "Sizing addressable market", "Analyzing competitive forces", "Scoring product-market fit", "Building GTM strategy", "Saving analysis"]}
                  onComplete={() => { setShowProgress(false); mutateRuns() }}
                />
              </div>
            </div>
          ) : selectedRun.status === "failed" ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 40 }}>
              <div style={{ width: 56, height: 56, borderRadius: "50%", backgroundColor: `${C.error}15`, border: `2px solid ${C.error}30`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <XCircle style={{ width: 24, height: 24, color: C.error }} />
              </div>
              <p style={{ fontSize: 15, fontWeight: 700, color: C.text }}>Analysis failed</p>
              <p style={{ fontSize: 12, color: C.muted }}>{selectedRun.errorMessage ?? "Check your API key configuration"}</p>
              <PrimaryButton onClick={startAnalysis}><RefreshCw style={{ width: 13, height: 13 }} />Retry</PrimaryButton>
            </div>
          ) : analysis ? (
            <>
              {/* Tab Bar */}
              <div className="a-tabs" style={{ display: "flex", borderBottom: "1px solid var(--border)", padding: "0 16px", gap: 2, backgroundColor: "var(--card)", overflowX: "auto", flexShrink: 0 }}>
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
              <div className="a-content" style={{ flex: 1, overflowY: "auto", padding: "20px 20px 40px", backgroundColor: "var(--bg)" }}>

{/* ═══════════════════════ EXECUTIVE SUMMARY ═══════════════════════ */}
{tab === "summary" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    {/* Hero row */}
    <div className="a-grid-summary" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 14 }}>
      {/* Score + Summary card */}
      <div style={{ ...card() }}
        onMouseEnter={e => { e.currentTarget.style.borderColor = `${ACCENT}50`; e.currentTarget.style.boxShadow = `0 8px 30px -8px ${ACCENT}25` }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
      >
        <div style={{ position: "absolute", top: -30, right: -30, width: 120, height: 120, borderRadius: "50%", background: `radial-gradient(circle, ${ACCENT}12, transparent 70%)` }} />
        <div style={{ display: "flex", alignItems: "center", gap: 20, position: "relative" }}>
          <ScoreRing score={overallNumeric} size={88} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Overall Viability</p>
            <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginTop: 4, lineHeight: 1.3 }}>{overallLabel}</p>
            {analysis.analysisConfidence && <div style={{ marginTop: 4 }}><LevelBadge level={analysis.analysisConfidence} small /></div>}
            <p style={{ fontSize: 12, color: C.sub, marginTop: 6, lineHeight: 1.6 }}>{analysis.executiveSummary}</p>
          </div>
        </div>
      </div>
      <KPICard label="PMF Score" value={analysis.pmfScore?.score != null ? toNum(analysis.pmfScore.score) : "—"} icon={Target} color={ACCENT} sub={analysis.pmfScore?.label?.slice(0, 40)} />
      <KPICard label="Risks Identified" value={analysis.riskMatrix?.length ?? "—"} icon={Shield} color={C.warning} sub={`${analysis.riskMatrix?.filter((r: any) => toNum(r.likelihood) * toNum(r.impact) >= 40).length ?? 0} high severity`} />
    </div>

    {/* PMF Radar */}
    {analysis.pmfScore?.dimensions?.length > 0 && (
      <ChartCard title="PMF Dimension Radar" sub="Product-Market Fit across key dimensions" height={280}>
        <RadarChart data={analysis.pmfScore.dimensions.map((d: any) => ({
          dimension: d.dimension?.length > 16 ? d.dimension.slice(0, 16) + "..." : d.dimension,
          score: toNum(d.score || d.level),
          fullMark: 100,
        }))}>
          <PolarGrid stroke="var(--border)" />
          <PolarAngleAxis dataKey="dimension" tick={{ fill: C.sub, fontSize: 10 }} />
          <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: C.muted, fontSize: 9 }} />
          <Radar name="Score" dataKey="score" stroke={ACCENT} fill={ACCENT} fillOpacity={0.2} strokeWidth={2} />
          <Tooltip {...TOOLTIP_STYLE} />
        </RadarChart>
      </ChartCard>
    )}

    {/* PMF Dimensions Grid */}
    {analysis.pmfScore?.dimensions?.length > 0 && (
      <PremiumCard title="Dimension Breakdown" glowColor={ACCENT}>
        <div className="a-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {analysis.pmfScore.dimensions.map((d: any, i: number) => {
            const sc = toNum(d.score || d.level)
            const col = PMF_COLORS[i % 6]
            return (
              <div key={i} style={{ padding: "14px 16px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <p style={{ fontSize: 12.5, fontWeight: 600, color: C.sub }}>{d.dimension}</p>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {d.level && <LevelBadge level={d.level} small />}
                    <span style={{ fontSize: 13, fontWeight: 700, color: col }}>{sc}</span>
                  </div>
                </div>
                <BarScore score={sc} max={100} color={col} showLabel={false} />
                {d.reasoning && <p style={{ fontSize: 11, color: C.muted, marginTop: 8, lineHeight: 1.5 }}>{d.reasoning}</p>}
              </div>
            )
          })}
        </div>
      </PremiumCard>
    )}

    {/* Strategic Recommendations */}
    {analysis.strategicRecommendations?.length > 0 && (
      <PremiumCard title="Strategic Recommendations" glowColor={C.info}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {analysis.strategicRecommendations.map((r: any, i: number) => {
            const col = r.priority ? levelColor(r.priority) : phaseColor(r.phase)
            const badge = r.priority || phaseLabel(r.phase)
            return (
              <div key={i} style={{ display: "flex", gap: 14, padding: "14px 16px", backgroundColor: "var(--bg)", borderRadius: 12, border: "1px solid var(--border)", transition: "border-color 0.15s" }}
                onMouseEnter={e => e.currentTarget.style.borderColor = `${col}40`}
                onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
              >
                <span style={{ flexShrink: 0, padding: "3px 10px", borderRadius: 99, fontSize: 10, fontWeight: 700, backgroundColor: `${col}15`, color: col, border: `1px solid ${col}30`, height: "fit-content", marginTop: 2 }}>{badge}</span>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 600, color: C.text, lineHeight: 1.4 }}>{r.recommendation}</p>
                  <p style={{ fontSize: 12, color: C.sub, marginTop: 4, lineHeight: 1.5 }}>{r.rationale}</p>
                  {r.timeframe && <p style={{ fontSize: 11, color: C.muted, marginTop: 6, display: "flex", alignItems: "center", gap: 4 }}><Clock size={10} />{r.timeframe}</p>}
                </div>
              </div>
            )
          })}
        </div>
      </PremiumCard>
    )}

    {/* PMF Strength/Blocker */}
    {(analysis.pmfScore?.mainStrength || analysis.pmfScore?.mainBlocker) && (
      <div className="a-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        {analysis.pmfScore.mainStrength && (
          <PremiumCard title="Biggest PMF Advantage" color={C.success} glowColor={C.success}>
            <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{analysis.pmfScore.mainStrength}</p>
          </PremiumCard>
        )}
        {analysis.pmfScore.mainBlocker && (
          <PremiumCard title="Biggest PMF Blocker" color={C.error} glowColor={C.error}>
            <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{analysis.pmfScore.mainBlocker}</p>
          </PremiumCard>
        )}
      </div>
    )}
  </div>
)}

{/* ═══════════════════════ SWOT ═══════════════════════ */}
{tab === "swot" && analysis?.swot && (
  <div className="a-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
    {(["strengths", "weaknesses", "opportunities", "threats"] as const).map(key => {
      const meta = SWOT_META[key]
      const Icon = meta.icon
      const items = analysis.swot[key]
      return (
        <div key={key} style={{ backgroundColor: meta.bg, border: `1px solid ${meta.border}`, borderRadius: 14, padding: 20, transition: "all 0.2s" }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = meta.color + "50"; e.currentTarget.style.transform = "translateY(-2px)" }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = meta.border; e.currentTarget.style.transform = "none" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: `${meta.color}20`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon size={14} style={{ color: meta.color }} />
            </div>
            <p style={{ fontSize: 12, fontWeight: 700, color: meta.color, textTransform: "uppercase", letterSpacing: "0.08em" }}>{meta.label}</p>
            {items?.length > 0 && <span style={{ fontSize: 10, fontWeight: 700, color: meta.color, backgroundColor: `${meta.color}15`, padding: "2px 8px", borderRadius: 99, marginLeft: "auto" }}>{items.length}</span>}
          </div>
          <Bullet items={items} color={meta.color} />
        </div>
      )
    })}
  </div>
)}

{/* ═══════════════════════ TAM / SAM / SOM ═══════════════════════ */}
{tab === "tam" && analysis?.tam && (() => {
  const t = analysis.tam
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Market size cards */}
      <div className="a-grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
        {[
          { label: "TAM", desc: "Total Addressable Market", value: t.tam, detail: t.tamBasis || t.tamDescription, color: ACCENT },
          { label: "SAM", desc: "Serviceable Addressable Market", value: t.sam, detail: t.samBasis || t.samDescription, color: C.info },
          { label: "SOM", desc: "Serviceable Obtainable Market", value: t.som, detail: t.somBasis || t.somDescription, color: C.success },
        ].map(m => {
          const { short, rest } = extractShortValue(m.value)
          return (
            <div key={m.label} style={{ ...card({ borderLeft: `4px solid ${m.color}` }) }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = `${m.color}50`; e.currentTarget.style.borderLeftColor = m.color; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${m.color}25` }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = m.color; e.currentTarget.style.boxShadow = "none" }}
            >
              <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${m.color}10, transparent 70%)` }} />
              <p style={{ fontSize: 10, fontWeight: 700, color: m.color, textTransform: "uppercase", letterSpacing: "0.08em", position: "relative" }}>{m.label}</p>
              <p style={{ fontSize: 22, fontWeight: 800, color: C.text, margin: "6px 0", letterSpacing: "-0.02em", position: "relative" }}>{short}</p>
              <p style={{ fontSize: 10, fontWeight: 600, color: C.muted, marginBottom: 6, position: "relative" }}>{m.desc}</p>
              {rest && <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.5, position: "relative" }}>{rest}</p>}
              {m.detail && <p style={{ fontSize: 11.5, color: C.sub, lineHeight: 1.5, marginTop: 6, position: "relative", opacity: 0.8 }}>{m.detail}</p>}
            </div>
          )
        })}
      </div>

      {/* Funnel visualization */}
      <ChartCard title="Market Size Funnel" sub="TAM > SAM > SOM relative sizing">
        <BarChart data={[
          { name: "TAM", value: 100 },
          { name: "SAM", value: 55 },
          { name: "SOM", value: 15 },
        ]} layout="vertical" barSize={36}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" {...AXIS_PROPS} width={40} tick={{ fill: C.sub, fontSize: 12, fontWeight: 700 }} />
          <Tooltip {...TOOLTIP_STYLE} formatter={(v: any) => `${v}%`} />
          <Bar dataKey="value" radius={[0, 8, 8, 0]}>
            <Cell fill={ACCENT} />
            <Cell fill={C.info} />
            <Cell fill={C.success} />
          </Bar>
        </BarChart>
      </ChartCard>

      {/* Growth + Maturity + Confidence */}
      <div className="a-grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
        <KPICard label="Growth Signal" value={t.growthSignal || t.growthRate || "—"} icon={TrendingUp} color={C.success} />
        <KPICard label="Market Maturity" value={t.marketMaturity || "—"} icon={Layers} color={C.info} />
        <KPICard label="Estimate Confidence" value={t.confidence || "—"} icon={BookOpen} color={C.warning} sub={t.estimateType || "directional"} />
      </div>
    </div>
  )
})()}

{/* ═══════════════════════ PORTER'S 5 FORCES ═══════════════════════ */}
{tab === "porter" && analysis?.portersFiveForces && (() => {
  const FORCES = [
    { key: "competitiveRivalry",      label: "Competitive Rivalry",         icon: Target },
    { key: "threatOfNewEntrants",      label: "Threat of New Entrants",     icon: Users },
    { key: "bargainingPowerBuyers",    label: "Bargaining Power — Buyers",  icon: DollarSign },
    { key: "bargainingPowerSuppliers", label: "Bargaining Power — Suppliers", icon: Cpu },
    { key: "threatOfSubstitutes",      label: "Threat of Substitutes",      icon: Layers },
  ]
  const radarData = FORCES.map(({ key, label }) => {
    const f = analysis.portersFiveForces[key]
    return {
      force: label.length > 20 ? label.slice(0, 20) + "..." : label,
      score: f ? toNum(f.score ?? f.level) : 0,
      fullMark: 10,
    }
  })

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <ChartCard title="Porter's 5 Forces Radar" sub="Competitive landscape threat levels (1=low, 10=high)" height={300}>
        <RadarChart data={radarData}>
          <PolarGrid stroke="var(--border)" />
          <PolarAngleAxis dataKey="force" tick={{ fill: C.sub, fontSize: 10 }} />
          <PolarRadiusAxis angle={30} domain={[0, 10]} tick={{ fill: C.muted, fontSize: 9 }} />
          <Radar name="Threat Level" dataKey="score" stroke="#f97316" fill="#f97316" fillOpacity={0.2} strokeWidth={2} />
          <Tooltip {...TOOLTIP_STYLE} />
        </RadarChart>
      </ChartCard>

      {/* Force cards */}
      {FORCES.map(({ key, label, icon: ForceIcon }) => {
        const f = analysis.portersFiveForces[key]
        if (!f) return null
        const sc = toNum(f.score ?? f.level)
        const col = FORCE_COLORS[Math.round(sc)] ?? C.muted
        return (
          <div key={key} style={{ ...card({ display: "flex", flexDirection: "column" as const, gap: 12 }) }}
            onMouseEnter={e => e.currentTarget.style.borderColor = `${col}50`}
            onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 16, position: "relative" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 48, height: 48, borderRadius: 12, backgroundColor: `${col}15`, border: `1px solid ${col}25`, flexShrink: 0 }}>
                <span style={{ fontSize: 20, fontWeight: 800, color: col }}>{sc}</span>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <ForceIcon size={14} style={{ color: col }} />
                  <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{label}</p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
                  <LevelBadge level={f.level || (sc >= 7 ? "High" : sc >= 4 ? "Medium" : "Low")} />
                  <span style={{ fontSize: 11, color: col, fontWeight: 600 }}>Threat</span>
                </div>
              </div>
              <div style={{ width: 160 }}>
                <BarScore score={sc} color={col} />
              </div>
            </div>
            <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.7, position: "relative" }}>{f.reasoning}</p>
          </div>
        )
      })}
    </div>
  )
})()}

{/* ═══════════════════════ BUSINESS MODEL CANVAS ═══════════════════════ */}
{tab === "bmc" && analysis?.businessModelCanvas && (() => {
  const bmc = analysis.businessModelCanvas
  // Full 9-block canvas + fallback for old API (6 fields)
  const blocks = [
    { key: "valuePropositions",     label: "Value Propositions",     color: ACCENT,   icon: Zap },
    { key: "customerSegments",      label: "Customer Segments",      color: C.info,    icon: Users },
    { key: "channels",              label: "Channels",               color: C.success, icon: Rocket,
      fallback: "criticalChannels" },
    { key: "customerRelationships", label: "Customer Relationships", color: C.warning, icon: Target },
    { key: "revenueStreams",         label: "Revenue Streams",        color: "#16a34a", icon: DollarSign },
    { key: "keyResources",          label: "Key Resources",          color: "#FF9A35", icon: Cpu,
      fallback: "criticalResources" },
    { key: "keyActivities",         label: "Key Activities",         color: C.pink,    icon: Lightbulb },
    { key: "keyPartnerships",       label: "Key Partnerships",       color: "#94a3b8", icon: Shield },
    { key: "costStructure",         label: "Cost Structure",         color: "#f97316", icon: BarChart3 },
  ]

  // Also show criticalRisks and criticalDependencies if present (old format)
  const extraBlocks = [
    ...(bmc.criticalRisks ? [{ key: "criticalRisks", label: "Critical Risks", color: C.error, icon: AlertTriangle }] : []),
    ...(bmc.criticalDependencies ? [{ key: "criticalDependencies", label: "Critical Dependencies", color: C.teal, icon: Layers }] : []),
  ]

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="a-grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
        {blocks.map(({ key, label, color, icon: BIcon, fallback }: any) => {
          const items = bmc[key] || (fallback ? bmc[fallback] : null)
          if (!items?.length) return null
          return (
            <div key={key} style={{ ...card({ borderLeft: `3px solid ${color}` }) }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}40`; e.currentTarget.style.borderLeftColor = color; e.currentTarget.style.transform = "translateY(-2px)" }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = color; e.currentTarget.style.transform = "none" }}
            >
              <div style={{ position: "absolute", top: -15, right: -15, width: 60, height: 60, borderRadius: "50%", background: `radial-gradient(circle, ${color}10, transparent 70%)` }} />
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12, position: "relative" }}>
                <BIcon size={12} style={{ color }} />
                <p style={{ fontSize: 10, fontWeight: 700, color, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</p>
                <span style={{ fontSize: 9, fontWeight: 700, color, backgroundColor: `${color}15`, padding: "1px 6px", borderRadius: 99, marginLeft: "auto" }}>{items.length}</span>
              </div>
              <div style={{ position: "relative" }}><Bullet items={items} color={color} /></div>
            </div>
          )
        })}
      </div>
      {extraBlocks.length > 0 && (
        <div className="a-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {extraBlocks.map(({ key, label, color }) => (
            <PremiumCard key={key} title={label} color={color} glowColor={color}>
              <Bullet items={bmc[key]} color={color} />
            </PremiumCard>
          ))}
        </div>
      )}
    </div>
  )
})()}

{/* ═══════════════════════ COMPETITIVE POSITIONING ═══════════════════════ */}
{tab === "positioning" && analysis?.competitivePositioning && (() => {
  const cp = analysis.competitivePositioning
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Position Statement */}
      <div style={{ ...card({ borderLeft: `4px solid ${ACCENT}` }) }}
        onMouseEnter={e => e.currentTarget.style.boxShadow = `0 8px 30px -8px ${ACCENT}20`}
        onMouseLeave={e => e.currentTarget.style.boxShadow = "none"}
      >
        <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 12, position: "relative" }}>Position Statement</p>
        <p style={{ fontSize: 14, color: C.sub, lineHeight: 1.8, fontStyle: "italic", position: "relative" }}>"{cp.positionStatement}"</p>
      </div>

      {/* 4-column breakdown */}
      <div className="a-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        {[
          { items: cp.currentStrengths || cp.differentiators, label: "Current Strengths", color: C.success, icon: Shield },
          { items: cp.nearTermDifferentiators, label: "Near-Term Differentiators", color: ACCENT, icon: Zap },
          { items: cp.futureMoatCandidates || cp.moats, label: "Future Moat Candidates", color: C.info, icon: Layers },
          { items: cp.vulnerabilities, label: "Vulnerabilities", color: C.error, icon: AlertTriangle },
        ].filter(b => b.items?.length > 0).map(({ items, label, color, icon: BIcon }) => (
          <div key={label} style={{ ...card() }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}50`; e.currentTarget.style.transform = "translateY(-2px)" }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none" }}
          >
            <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${color}12, transparent 70%)` }} />
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, position: "relative" }}>
              <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <BIcon size={13} style={{ color }} />
              </div>
              <p style={{ fontSize: 10, fontWeight: 700, color, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</p>
              <span style={{ fontSize: 9, fontWeight: 700, color, backgroundColor: `${color}15`, padding: "1px 6px", borderRadius: 99, marginLeft: "auto" }}>{items.length}</span>
            </div>
            <div style={{ position: "relative" }}><Bullet items={items} color={color} /></div>
          </div>
        ))}
      </div>
    </div>
  )
})()}

{/* ═══════════════════════ RISK MATRIX ═══════════════════════ */}
{tab === "risk" && analysis?.riskMatrix?.length > 0 && (() => {
  const risks = [...analysis.riskMatrix].sort((a: any, b: any) => (toNum(b.likelihood) * toNum(b.impact)) - (toNum(a.likelihood) * toNum(a.impact)))

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Severity chart */}
      <ChartCard title="Risk Severity Distribution" sub="Risks ranked by severity score (likelihood x impact)" height={220}>
        <BarChart data={risks.map((r: any) => ({
          name: r.risk?.length > 22 ? r.risk.slice(0, 22) + "..." : r.risk,
          severity: toNum(r.likelihood) * toNum(r.impact),
        }))} barSize={28}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="name" {...AXIS_PROPS} angle={-15} textAnchor="end" height={55} />
          <YAxis {...AXIS_PROPS} domain={[0, 100]} />
          <Tooltip {...TOOLTIP_STYLE} />
          <Bar dataKey="severity" radius={[6, 6, 0, 0]}>
            {risks.map((_: any, i: number) => {
              const sev = toNum(risks[i].likelihood) * toNum(risks[i].impact)
              return <Cell key={i} fill={sev >= 50 ? C.error : sev >= 30 ? "#f97316" : C.warning} />
            })}
          </Bar>
        </BarChart>
      </ChartCard>

      {/* Table header */}
      <div className="a-grid-risk" style={{ display: "grid", gridTemplateColumns: "2fr 90px 90px 2fr", gap: 14, padding: "0 22px" }}>
        {["Risk", "Likelihood", "Impact", "Mitigation"].map(h => (
          <p key={h} style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", textAlign: h === "Likelihood" || h === "Impact" ? "center" : "left" }}>{h}</p>
        ))}
      </div>

      {/* Risk rows */}
      {risks.map((r: any, i: number) => {
        const lk = toNum(r.likelihood)
        const imp = toNum(r.impact)
        const sev = lk * imp
        const sevColor = sev >= 50 ? C.error : sev >= 30 ? "#f97316" : C.warning
        const rc = RISK_CAT_COLORS[r.category] ?? { bg: `${C.muted}15`, text: C.muted, border: "var(--border)" }
        return (
          <div key={i} className="a-grid-risk" style={{ ...card({ display: "grid" as any, gridTemplateColumns: "2fr 90px 90px 2fr", gap: 14, alignItems: "center" as any }) }}
            onMouseEnter={e => e.currentTarget.style.borderColor = `${sevColor}40`}
            onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
          >
            <div style={{ position: "relative" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 99, backgroundColor: rc.bg, color: rc.text, border: `1px solid ${rc.border}` }}>{r.category}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: sevColor }}>Severity: {sev}</span>
              </div>
              <p style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{r.risk}</p>
              {r.reasoning && <p style={{ fontSize: 11, color: C.muted, marginTop: 4, lineHeight: 1.5 }}>{r.reasoning}</p>}
            </div>
            <div style={{ textAlign: "center", position: "relative" }}>
              <span style={{ fontSize: 20, fontWeight: 800, color: FORCE_COLORS[Math.round(lk)] ?? C.text }}>{lk}</span>
              <p style={{ fontSize: 10, color: C.muted }}>/ 10</p>
              {(r.likelihoodLabel || typeof r.likelihood === "string") && <LevelBadge level={r.likelihoodLabel || r.likelihood} small />}
            </div>
            <div style={{ textAlign: "center", position: "relative" }}>
              <span style={{ fontSize: 20, fontWeight: 800, color: FORCE_COLORS[Math.round(imp)] ?? C.text }}>{imp}</span>
              <p style={{ fontSize: 10, color: C.muted }}>/ 10</p>
              {(r.impactLabel || typeof r.impact === "string") && <LevelBadge level={r.impactLabel || r.impact} small />}
            </div>
            <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.6, position: "relative" }}>{r.mitigation}</p>
          </div>
        )
      })}
    </div>
  )
})()}

{/* ═══════════════════════ PMF SCORE ═══════════════════════ */}
{tab === "pmf" && analysis?.pmfScore && (() => {
  const pmf = analysis.pmfScore
  const pmfNum = toNum(pmf.score || pmf.label)

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Hero */}
      <div style={{ ...card(), display: "flex", alignItems: "center", gap: 20 }}
        onMouseEnter={e => { e.currentTarget.style.borderColor = `${ACCENT}50`; e.currentTarget.style.boxShadow = `0 8px 30px -8px ${ACCENT}25` }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
      >
        <div style={{ position: "absolute", top: -30, right: -30, width: 100, height: 100, borderRadius: "50%", background: `radial-gradient(circle, ${ACCENT}12, transparent 70%)` }} />
        <ScoreRing score={pmfNum} size={88} color={ACCENT} />
        <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Product-Market Fit Score</p>
          <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginTop: 4, lineHeight: 1.3 }}>{pmf.label}</p>
          {pmf.confidence && <div style={{ marginTop: 4 }}><LevelBadge level={pmf.confidence} small /></div>}
          <p style={{ fontSize: 12, color: C.sub, marginTop: 6, lineHeight: 1.6 }}>Based on {pmf.dimensions?.length || 6} weighted dimensions across market, solution, and execution readiness.</p>
        </div>
      </div>

      {/* Strength + Blocker */}
      {(pmf.mainStrength || pmf.mainBlocker) && (
        <div className="a-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {pmf.mainStrength && <PremiumCard title="Main Strength" color={C.success} glowColor={C.success}><p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{pmf.mainStrength}</p></PremiumCard>}
          {pmf.mainBlocker && <PremiumCard title="Main Blocker" color={C.error} glowColor={C.error}><p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{pmf.mainBlocker}</p></PremiumCard>}
        </div>
      )}

      {/* Radar */}
      {pmf.dimensions?.length > 0 && (
        <ChartCard title="Dimension Radar" sub="Visual overview of all PMF dimensions" height={300}>
          <RadarChart data={pmf.dimensions.map((d: any) => ({
            dimension: d.dimension?.length > 16 ? d.dimension.slice(0, 16) + "..." : d.dimension,
            score: toNum(d.score || d.level),
            fullMark: 100,
          }))}>
            <PolarGrid stroke="var(--border)" />
            <PolarAngleAxis dataKey="dimension" tick={{ fill: C.sub, fontSize: 10 }} />
            <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: C.muted, fontSize: 9 }} />
            <Radar name="Score" dataKey="score" stroke={ACCENT} fill={ACCENT} fillOpacity={0.25} strokeWidth={2} />
            <Tooltip {...TOOLTIP_STYLE} />
          </RadarChart>
        </ChartCard>
      )}

      {/* Dimension Detail Cards */}
      {pmf.dimensions?.length > 0 && (
        <div className="a-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {pmf.dimensions.map((d: any, i: number) => {
            const sc = toNum(d.score || d.level)
            const col = PMF_COLORS[i % 6]
            return (
              <div key={i} style={{ ...card() }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = `${col}50`; e.currentTarget.style.transform = "translateY(-1px)" }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none" }}
              >
                <div style={{ position: "absolute", top: -15, right: -15, width: 60, height: 60, borderRadius: "50%", background: `radial-gradient(circle, ${col}12, transparent 70%)` }} />
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, position: "relative" }}>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{d.dimension}</p>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                      {d.level && <LevelBadge level={d.level} small />}
                      {d.confidence && <span style={{ fontSize: 9, color: C.muted }}>{d.confidence} confidence</span>}
                    </div>
                  </div>
                  <ScoreRing score={sc} size={50} color={col} />
                </div>
                <BarScore score={sc} max={100} color={col} showLabel={false} />
                <p style={{ fontSize: 12, color: C.sub, marginTop: 10, lineHeight: 1.6, position: "relative" }}>{d.reasoning || d.note}</p>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
})()}

{/* ═══════════════════════ GO-TO-MARKET ═══════════════════════ */}
{tab === "gtm" && analysis?.goToMarketStrategy && (() => {
  const gtm = analysis.goToMarketStrategy
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Launch + Target */}
      <div className="a-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        {[
          { title: "Launch Approach", text: gtm.launchApproach, color: ACCENT, icon: Rocket },
          { title: "Target Segment", text: gtm.targetSegment, color: C.info, icon: Target },
        ].map(({ title, text, color, icon: GIcon }) => (
          <div key={title} style={{ ...card() }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}50`; e.currentTarget.style.transform = "translateY(-1px)" }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none" }}
          >
            <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${color}12, transparent 70%)` }} />
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, position: "relative" }}>
              <div style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <GIcon size={14} style={{ color }} />
              </div>
              <p style={{ fontSize: 10, fontWeight: 700, color, textTransform: "uppercase", letterSpacing: "0.09em" }}>{title}</p>
            </div>
            <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7, position: "relative" }}>{text}</p>
          </div>
        ))}
      </div>

      {/* Pricing Strategy */}
      <div style={{ ...card({ borderLeft: `4px solid ${C.success}` }) }}
        onMouseEnter={e => e.currentTarget.style.boxShadow = `0 8px 24px -8px ${C.success}20`}
        onMouseLeave={e => e.currentTarget.style.boxShadow = "none"}
      >
        <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${C.success}10, transparent 70%)` }} />
        <p style={{ fontSize: 10, fontWeight: 700, color: C.success, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 12, position: "relative" }}>Pricing Strategy</p>
        <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7, position: "relative" }}>{gtm.pricingStrategy}</p>
      </div>

      {/* Channels + Metrics */}
      <div className="a-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <PremiumCard title="Acquisition Channels" color={C.pink} glowColor={C.pink}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {gtm.acquisitionChannels?.map((ch: string, i: number) => (
              <Tag key={i} label={ch} color={PMF_COLORS[i % 6]} />
            ))}
          </div>
        </PremiumCard>
        <PremiumCard title="Key Metrics to Track" color={ACCENT} glowColor={ACCENT}>
          <Bullet items={gtm.keyMetrics} color={ACCENT} />
        </PremiumCard>
      </div>

      {/* Expansion Discipline */}
      {gtm.expansionDiscipline && (
        <PremiumCard title="Expansion Discipline" color={C.warning} glowColor={C.warning}>
          <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{gtm.expansionDiscipline}</p>
        </PremiumCard>
      )}
    </div>
  )
})()}

              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
