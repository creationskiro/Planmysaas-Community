"use client"

import { useState, useEffect } from "react"
import { useParams } from "next/navigation"
import { useResearchRuns, useResearchDetails } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts"
import {
  Search, Play, Loader2, AlertCircle, Clock,
  Users, Swords, TrendingUp, Lightbulb, Package,
  ChevronRight, ChevronDown, MinusCircle, CheckCircle,
  ArrowUpRight, BarChart3, RefreshCw, Map,
  Compass, Flag, Star, Shield, Zap, Target, AlertTriangle,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { LandscapeMap } from "@/components/research/landscape-map"
import { useGenerateStage } from "@/hooks/use-generate-stage"
import { DepErrorBanner } from "@/components/shared/dep-error-banner"
import { UpgradeContextBadge } from "@/components/upgrade/upgrade-context-badge"
import { StatusPill } from "@/components/shared/badges"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"
import { GenerationProgress } from "@/components/generation/generation-progress"
import { PageLoader } from "@/components/shared/page-loader"

type Tab = "summary" | "landscape" | "competitors" | "clusters" | "gaps" | "insights" | "direction" | "features" | "takeaway"

const A = "#FF7A00"

// ── Premium Design Tokens ────────────────────────────────────────────────────
const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14,
  padding: "18px 20px", position: "relative", overflow: "hidden",
  transition: "all 0.2s ease", ...extra,
})

const TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12, color: "var(--fg)" },
  labelStyle: { color: "var(--fg)", fontWeight: 600, marginBottom: 4 },
}

const labelText: React.CSSProperties = { fontSize: 10, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: "0.07em", marginBottom: 8 }

function Badge({ text, type }: { text: string; type: string }) {
  const colors: Record<string, { bg: string; fg: string }> = {
    high: { bg: "var(--destructive-muted)", fg: "var(--destructive)" },
    critical: { bg: "var(--destructive-muted)", fg: "var(--destructive)" },
    "must-have-now": { bg: `${A}12`, fg: A },
    medium: { bg: "var(--warning-muted)", fg: "var(--warning)" },
    "high-value-next": { bg: "var(--info-muted)", fg: "var(--info)" },
    low: { bg: "var(--success-muted)", fg: "var(--success)" },
    accent: { bg: `${A}12`, fg: A },
    direct: { bg: "var(--destructive-muted)", fg: "var(--destructive)" },
    adjacent: { bg: "var(--warning-muted)", fg: "var(--warning)" },
    substitute: { bg: "var(--info-muted)", fg: "var(--info)" },
    indirect: { bg: "var(--info-muted)", fg: "var(--info)" },
    "manual-alternative": { bg: "var(--muted)", fg: "var(--muted-fg)" },
  }
  const c = colors[type] ?? colors.medium
  return <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 6, backgroundColor: c.bg, color: c.fg, textTransform: "uppercase", letterSpacing: "0.04em", flexShrink: 0 }}>{text}</span>
}

function ScoreBar({ score, max = 10 }: { score: number; max?: number }) {
  const pct = Math.min(100, (score / max) * 100)
  const color = score >= 8 ? "var(--success)" : score >= 5 ? A : "var(--muted-fg)"
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ flex: 1, height: 7, borderRadius: 99, backgroundColor: "var(--muted)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, borderRadius: 99, backgroundColor: color, transition: "width 0.6s ease" }} />
      </div>
      <span style={{ fontSize: 13, fontWeight: 800, color, minWidth: 28, textAlign: "right" }}>{score}/{max}</span>
    </div>
  )
}

function PremiumCard({ title, children, color, icon: Icon, glowColor, borderLeft }: {
  title?: string; children: React.ReactNode; color?: string; icon?: React.ElementType; glowColor?: string; borderLeft?: string
}) {
  return (
    <div
      style={{ ...card(), ...(glowColor ? { boxShadow: `0 0 25px -8px ${glowColor}18` } : {}), ...(borderLeft ? { borderLeft } : {}) }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = (color || A) + "50"; e.currentTarget.style.transform = "translateY(-1px)"; if (borderLeft) e.currentTarget.style.borderLeftColor = color || A }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none"; if (borderLeft) e.currentTarget.style.borderLeftColor = color || A }}
    >
      {glowColor && <div style={{ position: "absolute", top: -25, right: -25, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${glowColor}12, transparent 70%)`, pointerEvents: "none" }} />}
      {title && (
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12, position: "relative" }}>
          {Icon && <div style={{ width: 26, height: 26, borderRadius: 7, backgroundColor: `${color || A}15`, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon size={12} style={{ color: color || A }} /></div>}
          <p style={{ ...labelText, color: color || "var(--muted-fg)", marginBottom: 0 }}>{title}</p>
        </div>
      )}
      <div style={{ position: "relative" }}>{children}</div>
    </div>
  )
}

function Bullet({ items, color = A }: { items: string[]; color?: string }) {
  if (!items?.length) return null
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {items.map((item, i) => (
        <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
          <ChevronRight style={{ width: 12, height: 12, color, flexShrink: 0, marginTop: 3 }} />
          <span style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.6 }}>{item}</span>
        </div>
      ))}
    </div>
  )
}

// ─── Main Page ──────────────────────────────────────────
export default function ResearchPage() {
  const params = useParams()
  const projectId = params?.id as string

  const [selectedRun, setSelectedRun] = useState<any>(null)
  const [activeTab, setActiveTab] = useState<Tab>("summary")
  const [isRunning, setIsRunning] = useState(false)
  const [showProgress, setShowProgress] = useState(false)
  const [researchError, setResearchError] = useState<string | null>(null)
  const [runsDropdown, setRunsDropdown] = useState(false)

  const { data: runs = [], mutate: mutateRuns, isLoading: initialLoad } = useResearchRuns(projectId)
  const { data: d, mutate: mutateDetails } = useResearchDetails(projectId, selectedRun?.id)

  // Auto-refresh on Nova task complete — research can be triggered via chat.
  useNovaTaskEvents(projectId, [], {
    onComplete: () => { void mutateRuns(); void mutateDetails() },
  })

  // Auto-select latest completed run
  useEffect(() => {
    if (runs.length > 0 && !selectedRun) {
      const completed = runs.find((r: any) => r.status === "completed" || r.status === "skills_pending")
      setSelectedRun(completed ?? runs[0])
    }
  }, [runs, selectedRun])

  // Poll while any run is still running — then auto-select + refresh details
  useEffect(() => {
    const runningRun = runs.find((r: any) => r.status === "running")
    if (!runningRun) return
    setIsRunning(true)
    const t = setInterval(async () => {
      const fresh = await mutateRuns()
      if (!fresh) return
      const updated = fresh.find((r: any) => r.id === runningRun.id)
      if (updated?.status === "completed" || updated?.status === "skills_pending") {
        setSelectedRun(updated)
        setIsRunning(false)
        setShowProgress(false)
        // Details will auto-fetch because selectedRun.id changed → SWR key changes
        clearInterval(t)
      } else if (updated?.status === "failed") {
        setSelectedRun(updated)
        setIsRunning(false)
        setShowProgress(false)
        clearInterval(t)
      }
    }, 4000)
    return () => clearInterval(t)
  }, [runs, mutateRuns])

  // Re-fetch details when selectedRun changes to a completed run
  useEffect(() => {
    if (selectedRun?.status === "completed" || selectedRun?.status === "skills_pending") {
      mutateDetails()
    }
  }, [selectedRun?.id, selectedRun?.status, mutateDetails])

  const { generate: runResearch, isGenerating: runningGen, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint: "research",
    onSuccess: async (run: any) => {
      if (run?.id) setSelectedRun(run)
      await mutateRuns()
    },
  })
  useEffect(() => {
    setIsRunning(runningGen)
    if (runningGen) { setShowProgress(true); setResearchError(null) }
  }, [runningGen])

  const deep = d?.deepResearchJson ?? {}
  const summary = deep.researchSummary
  const direction = deep.productDirection
  const takeaway = deep.finalTakeaway
  const competitorPatterns: string[] = deep.competitorPatterns ?? []
  const scoreLegend: string = deep.scoreLegend ?? ""

  // Parse encoded description and group competitors by category
  const competitorsByCategory: Record<string, any[]> = {}
  const parsedCompetitors = (d?.competitors ?? []).map((c: any) => {
    const raw = c.description ?? ""
    let cat = "direct", conf = "medium", impl = "", desc = raw
    if (raw.includes("__cat__")) {
      const [meta, visible] = raw.split("||")
      desc = visible ?? raw
      const catMatch = meta.match(/__cat__([^_]+)/)
      const confMatch = meta.match(/__conf__([^_]+)/)
      const implMatch = meta.match(/__impl__(.+)$/)
      if (catMatch) cat = catMatch[1]
      if (confMatch) conf = confMatch[1]
      if (implMatch) impl = implMatch[1]
    }
    if (cat === "indirect") cat = "substitute"
    return { ...c, category: cat, confidence: conf, strategicImplication: impl, description: desc }
  })

  for (const c of parsedCompetitors) {
    if (!competitorsByCategory[c.category]) competitorsByCategory[c.category] = []
    competitorsByCategory[c.category].push(c)
  }
  const categoryOrder = ["direct", "adjacent", "substitute", "manual-alternative"]
  const categoryLabels: Record<string, string> = { direct: "Direct Competitors", adjacent: "Adjacent Competitors", substitute: "Substitute Tools", "manual-alternative": "Manual Alternatives" }
  const categoryIcons: Record<string, React.ElementType> = { direct: Swords, adjacent: Target, substitute: Shield, "manual-alternative": Users }

  const tabs: { id: Tab; label: string; icon: any }[] = [
    { id: "summary", label: "Summary", icon: Star },
    { id: "landscape", label: "Landscape", icon: Map },
    { id: "competitors", label: "Competitors", icon: Swords },
    { id: "clusters", label: "Problems", icon: Users },
    { id: "gaps", label: "Market Gaps", icon: TrendingUp },
    { id: "insights", label: "Insights", icon: Lightbulb },
    { id: "direction", label: "Direction", icon: Compass },
    { id: "features", label: "Features", icon: Package },
    { id: "takeaway", label: "Takeaway", icon: Flag },
  ]

  const hasResearchData = (d?.insights?.length ?? 0) > 0 || (d?.competitors?.length ?? 0) > 0 || !!d?.deepResearchJson?.researchSummary
  const status = selectedRun?.status === "skills_pending" ? "completed" : (hasResearchData && selectedRun?.status === "running") ? "completed" : selectedRun?.status

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <PageHeader title="Research Engine" description="Market intelligence, competitor analysis, and strategic product direction.">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {runs.length > 0 && (
            <div style={{ position: "relative" }}>
              <button onClick={() => setRunsDropdown(o => !o)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 10, border: "1px solid var(--border)", backgroundColor: "var(--card)", fontSize: 12, fontWeight: 600, color: "var(--fg)", cursor: "pointer" }}>
                <Clock style={{ width: 12, height: 12, color: "var(--muted-fg)" }} />
                {selectedRun ? `Run #${runs.length - runs.indexOf(selectedRun)}` : "Select Run"}
                <ChevronDown style={{ width: 12, height: 12, color: "var(--muted-fg)" }} />
              </button>
              {runsDropdown && (
                <>
                  <div style={{ position: "fixed", inset: 0, zIndex: 49 }} onClick={() => setRunsDropdown(false)} />
                  <div style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 50, width: 240, backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "0 20px 60px -15px rgba(0,0,0,0.5)", overflow: "hidden" }}>
                    <div style={{ padding: "10px 14px 6px" }}><p style={{ ...labelText, color: "var(--muted-fg)", marginBottom: 0 }}>Research Runs</p></div>
                    <div style={{ maxHeight: 260, overflowY: "auto" }}>
                      {runs.map((run: any, idx: number) => (
                        <button key={run.id} onClick={() => { setSelectedRun(run); setRunsDropdown(false) }} style={{ width: "100%", textAlign: "left", padding: "10px 14px", border: "none", borderTop: idx > 0 ? "1px solid var(--border)" : "none", backgroundColor: selectedRun?.id === run.id ? `${A}10` : "transparent", cursor: "pointer", color: "var(--fg)" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 3 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: selectedRun?.id === run.id ? A : "var(--fg)" }}>Run #{runs.length - idx}</span>
                            <StatusPill status={run.status === "skills_pending" ? "completed" : run.status} />
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 4, color: "var(--muted-fg)" }}><Clock style={{ width: 10, height: 10 }} /><span style={{ fontSize: 11 }}>{new Date(run.createdAt).toLocaleDateString()}</span></div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
          <UpgradeContextBadge projectId={projectId} />
          <PrimaryButton onClick={runResearch} disabled={isRunning} loading={isRunning} loadingText="Running...">
            <Play style={{ width: 13, height: 13 }} />Run Research
          </PrimaryButton>
        </div>
      </PageHeader>

      <div style={{ padding: "12px 24px 0 24px" }}>
        <DepErrorBanner error={genError} onClearError={clearGenError} onRetry={runResearch} />
      </div>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {initialLoad ? (
          <PageLoader label="Loading research..." />
        ) : !selectedRun && !isRunning ? (
          <EmptyState icon={Search} title="No research runs yet" description="Run competitive research to surface market gaps, user problems, and feature opportunities."
            action={<PrimaryButton onClick={runResearch}><Play style={{ width: 13, height: 13 }} />Run Research</PrimaryButton>} />
        ) : showProgress && !hasResearchData ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
            <div style={{ maxWidth: 480, width: "100%" }}>
              <GenerationProgress
                active={true}
                versionStatus="running"
                moduleName="research"
                steps={["Scanning market landscape", "Analyzing competitors", "Identifying problems", "Finding market gaps", "Extracting insights", "Building strategic direction", "Saving research"]}
                onComplete={() => { setShowProgress(false); mutateRuns(); mutateDetails() }}
              />
            </div>
          </div>
        ) : researchError || status === "failed" ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 14 }}>
            <div style={{ width: 52, height: 52, borderRadius: "50%", backgroundColor: "var(--destructive-muted)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <AlertCircle style={{ width: 22, height: 22, color: "var(--destructive)" }} />
            </div>
            <p style={{ fontSize: 15, fontWeight: 700, color: "var(--fg)" }}>Research failed</p>
            <p style={{ fontSize: 12, color: "var(--muted-fg)", maxWidth: 400, textAlign: "center" }}>{researchError || selectedRun?.errorMessage}</p>
            <PrimaryButton onClick={runResearch}><RefreshCw style={{ width: 13, height: 13 }} />Retry</PrimaryButton>
          </div>
        ) : (
          <>
            {/* Premium Tab bar */}
            <div style={{ display: "flex", borderBottom: "1px solid var(--border)", padding: "0 20px", flexShrink: 0, overflowX: "auto", backgroundColor: "var(--card)" }} className="research-tabs">
              {tabs.map((tab) => {
                const Icon = tab.icon
                const active = activeTab === tab.id
                return (
                  <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
                    display: "flex", alignItems: "center", gap: 6, padding: "11px 14px",
                    fontSize: 11.5, fontWeight: active ? 700 : 400, border: "none",
                    background: "none", cursor: "pointer", whiteSpace: "nowrap",
                    color: active ? A : "var(--muted-fg)",
                    borderBottom: `2px solid ${active ? A : "transparent"}`,
                    marginBottom: -1,
                  }}>
                    <Icon style={{ width: 13, height: 13 }} />{tab.label}
                  </button>
                )
              })}
            </div>

            {/* Content */}
            <div className="research-content" style={{ flex: 1, overflowY: "auto", padding: "20px 20px 60px", backgroundColor: "var(--bg)" }}>

{/* ═══════════════ SUMMARY ═══════════════ */}
{activeTab === "summary" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
    {/* Metadata pills */}
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      {selectedRun?.createdAt && <span style={{ fontSize: 11, color: "var(--muted-fg)", display: "flex", alignItems: "center", gap: 4 }}><Clock style={{ width: 11, height: 11 }} />{new Date(selectedRun.createdAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</span>}
      {summary?.researchConfidence && <Badge text={`Confidence: ${summary.researchConfidence}`} type={summary.researchConfidence === "high" ? "accent" : "medium"} />}
      {summary?.primaryBuyer && <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>Buyer: <strong style={{ color: "var(--fg)" }}>{summary.primaryBuyer}</strong></span>}
      {summary?.wedgeTag && <Badge text={summary.wedgeTag} type="accent" />}
    </div>

    {summary ? (
      <>
        {/* Strategy cards */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[
            { label: "Market Landscape", value: summary.marketType, icon: Star, color: "var(--info)" },
            { label: "Strongest Opportunity", value: summary.strongestOpportunity, icon: TrendingUp, color: "var(--success)" },
            { label: "Recommended Wedge", value: summary.recommendedWedge, icon: Compass, color: A },
          ].filter(r => r.value).map(r => (
            <PremiumCard key={r.label} title={r.label} icon={r.icon} color={r.color} glowColor={r.color} borderLeft={`3px solid ${r.color}`}>
              <p style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.7 }}>{r.value}</p>
            </PremiumCard>
          ))}
        </div>

        {/* Key recommendation */}
        {summary.keyRecommendation && (
          <PremiumCard title="Key Recommendation" icon={Zap} color={A} glowColor={A}>
            <p style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)", lineHeight: 1.7 }}>{summary.keyRecommendation}</p>
          </PremiumCard>
        )}
      </>
    ) : (
      <p style={{ fontSize: 13, color: "var(--muted-fg)" }}>No summary available. Run new research to generate a full analysis.</p>
    )}
  </div>
)}

{/* ═══════════════ LANDSCAPE MAP (premium upgrade 2026-04-25) ═══════════════ */}
{activeTab === "landscape" && (() => {
  // Pre-process competitors so the chart never looks empty even when the
  // LLM omitted public-data signals (foundedYear / fundingStage / etc.).
  // Fallback derivation: opportunityScore (0-10) → strength (0-100). The
  // semantic match is "how solid is this competitor": a competitor your
  // research deemed worth analyzing in detail tends to BE a real player.
  const rawCompetitors = (d?.competitors ?? []) as any[]
  const totalCompetitors = rawCompetitors.length
  const hasPrimaryStrength = rawCompetitors.some(c => typeof c.strength === "number" && c.strength > 0)
  const expandedCount = rawCompetitors.filter(c => c.parentCompetitorId).length

  const enriched = rawCompetitors.map((c: any) => {
    let strength: number | null = typeof c.strength === "number" ? c.strength : null
    let derivedFrom: "signals" | "opportunityScore" | "unknown" = "signals"

    if (strength === null || strength === 0) {
      // Use opportunityScore as a proxy. opportunityScore 1-10 → strength 20-95.
      const opp = typeof c.opportunityScore === "number" ? c.opportunityScore : null
      if (opp !== null && opp > 0) {
        strength = 20 + Math.round(opp * 7.5)   // 1→27, 5→57, 8→80, 10→95
        derivedFrom = "opportunityScore"
      } else {
        strength = 35                            // baseline so bubble is visible
        derivedFrom = "unknown"
      }
    }

    // Position fallback — if LLM didn't classify, derive from strength alone.
    let position = c.position
    if (!position) {
      position = strength >= 60 ? "challenger" : "emerging"
    }

    return {
      id:                  c.id,
      name:                c.name,
      url:                 c.url,
      tier:                c.tier ?? "direct",
      strength,
      position,
      foundedYear:         c.foundedYear,
      fundingStage:        c.fundingStage,
      estimatedEmployees:  c.estimatedEmployees,
      estimatedTraffic:    c.estimatedTraffic,
      parentCompetitorId:  c.parentCompetitorId,
      discoveredVia:       c.discoveredVia,
      _derivedFrom: derivedFrom,
    }
  })

  const fallbackCount = enriched.filter(c => c._derivedFrom !== "signals").length

  return (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    <div style={{ ...card(), padding: 16 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
        <Map style={{ width: 18, height: 18, color: A, flexShrink: 0, marginTop: 2 }} />
        <div style={{ flex: 1 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
            Competitive landscape
          </h3>
          <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "2px 0 0 0", lineHeight: 1.5 }}>
            <b>Bubble size</b> = strength score (0-100). <b>Columns</b> = tier vs your project (direct → adjacent → substitute → manual). <b>Color</b> = position taxonomy.
            <b> Dashed halo</b> = competitor was found via recursive expansion (a competitor-of-a-competitor).
          </p>
        </div>
      </div>

      {/* Coverage strip — shows the user what data IS / isn't available so
          the chart's intent is unmistakable. Replaces "why does this look
          empty" silent confusion with "ah, X were estimated." */}
      <div style={{
        display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14,
        fontSize: 11, color: "var(--muted-fg)",
      }}>
        <span style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: "var(--bg)", border: "1px solid var(--border)" }}>
          <b style={{ color: "var(--fg)" }}>{totalCompetitors}</b> competitors plotted
        </span>
        {expandedCount > 0 && (
          <span style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: `${A}15`, color: A, border: `1px solid ${A}40` }}>
            <b>{expandedCount}</b> found via recursive expansion
          </span>
        )}
        {fallbackCount > 0 && (
          <span style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: "rgba(245,158,11,0.10)", color: "#f59e0b", border: "1px solid rgba(245,158,11,0.30)" }}>
            <b>{fallbackCount}</b> strength estimated from opportunity score
            <span style={{ marginLeft: 6 }} title="LLM omitted public funding / employee / traffic signals because they were not high-confidence. Strength derived from opportunityScore as a proxy.">ⓘ</span>
          </span>
        )}
        {!hasPrimaryStrength && totalCompetitors > 0 && (
          <span style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: "rgba(59,130,246,0.10)", color: "#3b82f6", border: "1px solid rgba(59,130,246,0.30)" }}>
            Tip: re-run research with extra context (e.g. industry / region) for richer public-data signals
          </span>
        )}
      </div>

      <LandscapeMap competitors={enriched} />
    </div>

    {/* Quick "what to read off this chart" card — converts visual into action */}
    {totalCompetitors > 0 && (
      <div style={{ ...card(), padding: 16 }}>
        <h4 style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", margin: "0 0 10px 0" }}>How to read this</h4>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.7 }}>
          <li><b style={{ color: "var(--fg)" }}>Top-right corner</b> = entrenched leaders. Pick a niche they ignore; don&apos;t fight them head-on.</li>
          <li><b style={{ color: "var(--fg)" }}>Top-middle</b> (Adjacent / Substitute columns, high strength) = users WILL compare you to these even if you&apos;re not direct competition. Address the comparison upfront in your positioning.</li>
          <li><b style={{ color: "var(--fg)" }}>Bottom-left</b> (Direct, low strength) = your real competitors. Short list — these are the gaps you must beat.</li>
          <li><b style={{ color: "var(--fg)" }}>Manual / DIY column</b> = the most common &quot;competitor&quot; users actually use. If a spreadsheet works, your value prop must be 10x clearer than &quot;automated spreadsheet.&quot;</li>
        </ul>
      </div>
    )}
  </div>
  )
})()}

{/* ═══════════════ COMPETITORS ═══════════════ */}
{activeTab === "competitors" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    <p style={{ fontSize: 12, color: "var(--muted-fg)" }}>{parsedCompetitors.length} competitors identified and categorized by relevance.</p>

    {/* Score legend */}
    {scoreLegend && (
      <div style={{ ...card({ padding: "10px 14px", display: "flex", alignItems: "center" as const, gap: 8 }) }}>
        <BarChart3 style={{ width: 13, height: 13, color: A, flexShrink: 0 }} />
        <span style={{ fontSize: 12, color: "var(--muted-fg)" }}><strong style={{ color: "var(--fg)" }}>Score:</strong> {scoreLegend}</span>
      </div>
    )}

    {/* Opportunity Score Chart */}
    {parsedCompetitors.length >= 3 && (
      <PremiumCard title="Opportunity Score — where YOU can win" icon={BarChart3} color={A}>
        {/* What this chart means + how to read it. Without this, "Opportunity
            Score Comparison" was numbers without context. */}
        <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "0 0 12px 0", lineHeight: 1.5 }}>
          Each bar = how exploitable this competitor&apos;s gaps are FOR YOUR product (0-10).
          Higher = clearer differentiation room. Calculated from workflow overlap +
          weakness exploitability + buyer overlap + evidence quality (see Score Legend in Summary tab).
        </p>
        {/* Legend strip */}
        <div style={{ display: "flex", gap: 14, marginBottom: 10, fontSize: 11 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: "var(--success)" }} />
            <span style={{ color: "var(--muted-fg)" }}><b style={{ color: "var(--fg)" }}>8-10</b> Strong opportunity — pursue</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: A }} />
            <span style={{ color: "var(--muted-fg)" }}><b style={{ color: "var(--fg)" }}>5-7</b> Moderate — niche angle</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: "var(--muted-fg)" }} />
            <span style={{ color: "var(--muted-fg)" }}><b style={{ color: "var(--fg)" }}>0-4</b> Limited — skip / avoid head-on</span>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={Math.max(160, parsedCompetitors.length * 32)}>
          <BarChart data={parsedCompetitors.map((c: any) => ({
            name: c.name?.length > 18 ? c.name.slice(0, 18) + "..." : c.name,
            score: c.opportunityScore ?? 0,
          }))} layout="vertical" barSize={18}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
            <XAxis type="number" domain={[0, 10]} tick={{ fill: "var(--muted-fg)", fontSize: 10 }} axisLine={false} tickLine={false} label={{ value: "Opportunity score (higher = better for you)", position: "insideBottom", offset: -2, fontSize: 10, fill: "var(--muted-fg)" }} />
            <YAxis type="category" dataKey="name" width={120} tick={{ fill: "var(--muted-fg)", fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip {...TOOLTIP_STYLE} formatter={(value) => [`${value}/10`, "Opportunity"] as [string, string]} />
            <Bar dataKey="score" radius={[0, 6, 6, 0]}>
              {parsedCompetitors.map((_: any, i: number) => {
                const s = parsedCompetitors[i].opportunityScore ?? 0
                return <Cell key={i} fill={s >= 8 ? "var(--success)" : s >= 5 ? A : "var(--muted-fg)"} />
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        {/* Top-3 takeaway — actionable summary so user has next-step clarity */}
        {(() => {
          const ranked = [...parsedCompetitors].sort((a: any, b: any) => (b.opportunityScore ?? 0) - (a.opportunityScore ?? 0))
          const winners = ranked.slice(0, 3).filter((c: any) => (c.opportunityScore ?? 0) >= 5)
          if (winners.length === 0) return null
          return (
            <div style={{
              marginTop: 14, padding: 12, borderRadius: 8,
              backgroundColor: "rgba(255,122,0,0.06)", border: `1px solid rgba(255,122,0,0.20)`,
            }}>
              <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: A, margin: "0 0 6px 0" }}>
                Where to focus first
              </p>
              <p style={{ fontSize: 12, color: "var(--fg)", margin: 0, lineHeight: 1.5 }}>
                Highest-opportunity gaps are at <b>{winners.map((c: any) => c.name).join("</b>, <b>")}</b>. Open the Landscape tab to see how they sit relative to the rest of the field — then check the Market Gaps tab for the specific gaps you can build into.
              </p>
            </div>
          )
        })()}
      </PremiumCard>
    )}

    {/* Quick comparison table */}
    {parsedCompetitors.length >= 3 && (
      <div className="research-comp-table" style={{ ...card({ padding: 0, borderRadius: 12 }) }}>
        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 2fr 80px", padding: "10px 18px", backgroundColor: "var(--muted)", borderBottom: "1px solid var(--border)" }}>
          {["Competitor", "Type", "Key Weakness", "Score"].map(h => (
            <span key={h} style={{ ...labelText, marginBottom: 0, color: "var(--muted-fg)", textAlign: h === "Score" ? "right" : "left" }}>{h}</span>
          ))}
        </div>
        {parsedCompetitors.map((c: any, ci: number) => (
          <div key={c.id} style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 2fr 80px", padding: "10px 18px", borderTop: ci > 0 ? "1px solid var(--border)" : "none", backgroundColor: "var(--card)", transition: "background-color 0.1s" }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)" }}>{c.name}</span>
            <span><Badge text={c.category || "direct"} type={c.category || "direct"} /></span>
            <span style={{ fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.5 }}>{c.weaknesses?.[0] ?? "—"}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: (c.opportunityScore ?? 0) >= 7 ? "var(--success)" : A, textAlign: "right" }}>{c.opportunityScore ?? "—"}/10</span>
          </div>
        ))}
      </div>
    )}

    {/* Competitor patterns */}
    {competitorPatterns.length > 0 && (
      <PremiumCard title="Shared Patterns" icon={Target} color="var(--info)" glowColor="var(--info)">
        <Bullet items={competitorPatterns} color="var(--info)" />
      </PremiumCard>
    )}

    {/* Competitors by category */}
    {!parsedCompetitors.length ? (
      <EmptyState icon={Swords} title="No competitors found" description="No competitor data available." />
    ) : (
      categoryOrder.filter(cat => competitorsByCategory[cat]?.length).map(cat => {
        const CatIcon = categoryIcons[cat] || Swords
        return (
          <div key={cat}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <CatIcon size={14} style={{ color: "var(--fg)" }} />
              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)" }}>{categoryLabels[cat] ?? cat}</span>
              <Badge text={cat} type={cat} />
              <span style={{ fontSize: 11, color: "var(--muted-fg)", marginLeft: "auto" }}>{competitorsByCategory[cat].length}</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {competitorsByCategory[cat].map((c: any) => (
                <div key={c.id} style={{ ...card() }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = `${A}40` }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)" }}
                >
                  {/* Header */}
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, marginBottom: 10, position: "relative" }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)" }}>{c.name}</span>
                        {c.url && <a href={c.url.startsWith("http") ? c.url : `https://${c.url}`} target="_blank" rel="noreferrer" style={{ color: "var(--muted-fg)", display: "flex" }}><ArrowUpRight style={{ width: 13, height: 13 }} /></a>}
                        {c.confidence && <Badge text={c.confidence} type={c.confidence === "high" ? "accent" : "medium"} />}
                      </div>
                      <p style={{ fontSize: 12.5, color: "var(--muted-fg)", lineHeight: 1.6 }}>{c.description}</p>
                      {c.strategicImplication && <p style={{ fontSize: 11.5, color: A, marginTop: 4, fontWeight: 500 }}>{c.strategicImplication}</p>}
                    </div>
                    <div style={{ width: 110, flexShrink: 0 }}>
                      <ScoreBar score={c.opportunityScore ?? 0} />
                    </div>
                  </div>

                  {/* Strengths & Weaknesses */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, paddingTop: 12, borderTop: "1px solid var(--border)", position: "relative" }}>
                    <div>
                      <p style={{ ...labelText, color: "var(--success)", display: "flex", alignItems: "center", gap: 4 }}><CheckCircle style={{ width: 10, height: 10 }} />Strengths</p>
                      {c.strengths?.map((s: string, i: number) => (
                        <p key={i} style={{ fontSize: 12.5, color: "var(--fg)", lineHeight: 1.6, paddingLeft: 14, position: "relative", marginBottom: 3 }}>
                          <span style={{ position: "absolute", left: 0, top: 8, width: 4, height: 4, borderRadius: "50%", backgroundColor: "var(--success)" }} />
                          {s}
                        </p>
                      ))}
                    </div>
                    <div>
                      <p style={{ ...labelText, color: "var(--destructive)", display: "flex", alignItems: "center", gap: 4 }}><MinusCircle style={{ width: 10, height: 10 }} />Weaknesses</p>
                      {c.weaknesses?.map((w: string, i: number) => (
                        <p key={i} style={{ fontSize: 12.5, color: "var(--fg)", lineHeight: 1.6, paddingLeft: 14, position: "relative", marginBottom: 3 }}>
                          <span style={{ position: "absolute", left: 0, top: 8, width: 4, height: 4, borderRadius: "50%", backgroundColor: "var(--destructive)" }} />
                          {w}
                        </p>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })
    )}
  </div>
)}

{/* ═══════════════ PROBLEM CLUSTERS ═══════════════ */}
{activeTab === "clusters" && (() => {
  const clusters = d?.clusters ?? []
  const sevCounts = { high: 0, medium: 0, low: 0 } as Record<"high"|"medium"|"low", number>
  clusters.forEach((c: any) => { if (c.severity in sevCounts) sevCounts[c.severity as "high"|"medium"|"low"]++ })
  return (
  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
    {/* Lede */}
    <div style={{ ...card(), padding: 16 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: clusters.length > 0 ? 12 : 0 }}>
        <Users style={{ width: 18, height: 18, color: "var(--destructive)", flexShrink: 0, marginTop: 2 }} />
        <div style={{ flex: 1 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", margin: 0 }}>Problem clusters</h3>
          <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "2px 0 0 0", lineHeight: 1.5 }}>
            Pain points grouped by theme from real user voices (reviews, forums, social). Each cluster carries a <b>commercial impact</b> and a <b>product implication</b> — what users will pay to fix and where it fits in your roadmap.
          </p>
        </div>
      </div>
      {clusters.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 11, color: "var(--muted-fg)" }}>
          <span style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: "var(--bg)", border: "1px solid var(--border)" }}>
            <b style={{ color: "var(--fg)" }}>{clusters.length}</b> clusters
          </span>
          {sevCounts.high > 0 && (
            <span style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: "rgba(239,68,68,0.10)", color: "var(--destructive)", border: "1px solid rgba(239,68,68,0.30)" }}>
              <b>{sevCounts.high}</b> high severity
            </span>
          )}
          {sevCounts.medium > 0 && (
            <span style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: "rgba(245,158,11,0.10)", color: "var(--warning)", border: "1px solid rgba(245,158,11,0.30)" }}>
              <b>{sevCounts.medium}</b> medium
            </span>
          )}
          {sevCounts.low > 0 && (
            <span style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: "rgba(34,197,94,0.10)", color: "var(--success)", border: "1px solid rgba(34,197,94,0.30)" }}>
              <b>{sevCounts.low}</b> low
            </span>
          )}
        </div>
      )}
    </div>

    {!clusters.length ? (
      <EmptyState icon={Users} title="No problem clusters" description="Re-run research with extra context (industry, region, target user) to surface user pain points." />
    ) : (
      clusters.map((c: any) => {
        const sevColor = c.severity === "high" ? "var(--destructive)" : c.severity === "medium" ? "var(--warning)" : "var(--success)"
        const rawExamples: string[] = c.examples ?? []
        const explanation = rawExamples.find((e: string) => e.startsWith("__explanation__"))?.replace("__explanation__", "") ?? ""
        const commercial = rawExamples.find((e: string) => e.startsWith("__commercial__"))?.replace("__commercial__", "") ?? ""
        const productImpl = rawExamples.find((e: string) => e.startsWith("__product__"))?.replace("__product__", "") ?? ""
        const examples = rawExamples.filter((e: string) => !e.startsWith("__"))
        return (
          <div key={c.id} style={{ ...card({ borderLeft: `3px solid ${sevColor}` }) }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = `${sevColor}50`; e.currentTarget.style.borderLeftColor = sevColor }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = sevColor }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, position: "relative" }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", flex: 1 }}>{c.theme}</span>
              <Badge text={c.severity} type={c.severity} />
            </div>
            {explanation && <p style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.7, marginBottom: 10, position: "relative" }}>{explanation}</p>}
            {(commercial || productImpl) && (
              <div style={{ display: "grid", gridTemplateColumns: commercial && productImpl ? "1fr 1fr" : "1fr", gap: 14, marginBottom: 10, padding: "12px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                {commercial && (
                  <div>
                    <p style={{ ...labelText, color: "var(--warning)", marginBottom: 4, display: "flex", alignItems: "center", gap: 4 }}><AlertTriangle size={10} />Commercial Impact</p>
                    <p style={{ fontSize: 12.5, color: "var(--fg)", lineHeight: 1.6 }}>{commercial}</p>
                  </div>
                )}
                {productImpl && (
                  <div>
                    <p style={{ ...labelText, color: "var(--info)", marginBottom: 4, display: "flex", alignItems: "center", gap: 4 }}><Package size={10} />Product Implication</p>
                    <p style={{ fontSize: 12.5, color: "var(--fg)", lineHeight: 1.6 }}>{productImpl}</p>
                  </div>
                )}
              </div>
            )}
            {examples.length > 0 && (
              <div style={{ position: "relative" }}>
                <Bullet items={examples} color="var(--muted-fg)" />
              </div>
            )}
          </div>
        )
      })
    )}

    {/* How to act on this */}
    {clusters.length > 0 && (
      <div style={{ ...card(), padding: 16 }}>
        <h4 style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", margin: "0 0 10px 0" }}>How to act on these clusters</h4>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.7 }}>
          <li><b style={{ color: "var(--destructive)" }}>High severity</b> = product-killer if unsolved. Solve at least one of these in your <b style={{ color: "var(--fg)" }}>MVP</b>; otherwise users will churn for whoever does.</li>
          <li><b style={{ color: "var(--warning)" }}>Medium</b> = strong differentiator. Pick one or two for your <b style={{ color: "var(--fg)" }}>v1.x</b> roadmap to widen the moat.</li>
          <li><b style={{ color: "var(--success)" }}>Low</b> = nice-to-have. Defer unless trivial — don&apos;t let these crowd out the high-severity work.</li>
          <li>Each cluster&apos;s <b style={{ color: "var(--info)" }}>Product Implication</b> is a candidate Initiative — pull it into the Initiatives tab as the seed for an Epic.</li>
        </ul>
      </div>
    )}
  </div>
  )
})()}

{/* ═══════════════ MARKET GAPS ═══════════════ */}
{activeTab === "gaps" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
    <p style={{ fontSize: 12, color: "var(--muted-fg)" }}>{d?.gaps?.length ?? 0} gaps identified in the current market.</p>
    {!d?.gaps?.length ? (
      <EmptyState icon={TrendingUp} title="No market gaps" description="No gap data available." />
    ) : (
      <>
        {/* Table header */}
        <div className="research-gap-header" style={{ display: "grid", gridTemplateColumns: "1.5fr 3fr 90px", padding: "0 22px", gap: 14 }}>
          {["Gap", "Why It Matters", "Priority"].map(h => (
            <span key={h} style={{ ...labelText, color: "var(--muted-fg)", textAlign: h === "Priority" ? "right" : "left" }}>{h}</span>
          ))}
        </div>
        {d.gaps.map((g: any) => {
          const prioColor = g.priority === "high" ? "var(--destructive)" : g.priority === "medium" ? "var(--warning)" : "var(--success)"
          return (
            <div key={g.id} style={{ ...card({ display: "grid" as any, gridTemplateColumns: "1.5fr 3fr 90px", gap: 14, alignItems: "flex-start" as any, borderLeft: `3px solid ${prioColor}` }) }} className="research-gap-row"
              onMouseEnter={e => { e.currentTarget.style.borderColor = `${prioColor}50`; e.currentTarget.style.borderLeftColor = prioColor }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = prioColor }}
            >
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)", position: "relative" }}>{g.feature}</span>
              <span style={{ fontSize: 12.5, color: "var(--muted-fg)", lineHeight: 1.6, position: "relative" }}>{g.opportunity}</span>
              <div style={{ textAlign: "right", position: "relative" }}><Badge text={g.priority} type={g.priority} /></div>
            </div>
          )
        })}
      </>
    )}
  </div>
)}

{/* ═══════════════ INSIGHTS ═══════════════ */}
{activeTab === "insights" && (() => {
  const insights = d?.insights ?? []
  const catCounts: Record<string, number> = {}
  insights.forEach((i: any) => { const k = i.category ?? "Other"; catCounts[k] = (catCounts[k] ?? 0) + 1 })
  const topCats = Object.entries(catCounts).sort(([, a], [, b]) => b - a).slice(0, 5)
  return (
  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
    {/* Lede */}
    <div style={{ ...card(), padding: 16 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: insights.length > 0 ? 12 : 0 }}>
        <Lightbulb style={{ width: 18, height: 18, color: "var(--info)", flexShrink: 0, marginTop: 2 }} />
        <div style={{ flex: 1 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", margin: 0 }}>Strategic insights</h3>
          <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "2px 0 0 0", lineHeight: 1.5 }}>
            Concrete moves derived by cross-referencing problem clusters with the competitive landscape. Each insight has a <b>why it matters</b> and a <b>suggested action</b> you can drop straight into your roadmap.
          </p>
        </div>
      </div>
      {insights.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 11, color: "var(--muted-fg)" }}>
          <span style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: "var(--bg)", border: "1px solid var(--border)" }}>
            <b style={{ color: "var(--fg)" }}>{insights.length}</b> insights
          </span>
          {topCats.map(([cat, n]) => (
            <span key={cat} style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: `${A}10`, color: A, border: `1px solid ${A}40` }}>
              <b>{n}</b> {cat}
            </span>
          ))}
        </div>
      )}
    </div>

    {!insights.length ? (
      <EmptyState icon={Lightbulb} title="No insights" description="Insights need at least competitors + problem clusters. Re-run research to generate them." />
    ) : (
      insights.map((ins: any) => {
        const parts = (ins.reasoning ?? "").split("\n").filter(Boolean)
        const whyPart = parts.find((p: string) => p.startsWith("Why it matters:"))?.replace("Why it matters: ", "") ?? ""
        const actionPart = parts.find((p: string) => p.startsWith("Action:"))?.replace("Action: ", "") ?? ""
        const fallbackReasoning = (!whyPart && !actionPart) ? ins.reasoning : ""
        return (
          <div key={ins.id} style={{ ...card() }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = `${A}40` }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)" }}
          >
            <p style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", marginBottom: 6, position: "relative" }}>{ins.category}</p>
            <p style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.7, position: "relative" }}>{ins.insight}</p>
            {(whyPart || actionPart) && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)", display: "grid", gridTemplateColumns: whyPart && actionPart ? "1fr 1fr" : "1fr", gap: 16 }}>
                {whyPart && (
                  <div style={{ padding: "10px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                    <p style={{ ...labelText, color: "var(--info)", marginBottom: 4, display: "flex", alignItems: "center", gap: 4 }}><Lightbulb size={10} />Why It Matters</p>
                    <p style={{ fontSize: 12.5, color: "var(--fg)", lineHeight: 1.6 }}>{whyPart}</p>
                  </div>
                )}
                {actionPart && (
                  <div style={{ padding: "10px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                    <p style={{ ...labelText, color: A, marginBottom: 4, display: "flex", alignItems: "center", gap: 4 }}><Zap size={10} />Suggested Action</p>
                    <p style={{ fontSize: 12.5, color: "var(--fg)", lineHeight: 1.6 }}>{actionPart}</p>
                  </div>
                )}
              </div>
            )}
            {fallbackReasoning && <p style={{ fontSize: 12, color: "var(--muted-fg)", marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border)", lineHeight: 1.6, position: "relative" }}>{fallbackReasoning}</p>}
          </div>
        )
      })
    )}

    {/* How to use these insights */}
    {insights.length > 0 && (
      <div style={{ ...card(), padding: 16 }}>
        <h4 style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", margin: "0 0 10px 0" }}>How to use these insights</h4>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.7 }}>
          <li>Each <b style={{ color: A }}>Suggested Action</b> is roadmap-ready — paste it directly into a new <b style={{ color: "var(--fg)" }}>Initiative</b> or <b style={{ color: "var(--fg)" }}>Decision</b>.</li>
          <li>Use <b style={{ color: "var(--info)" }}>Why It Matters</b> as the &quot;rationale&quot; field when justifying scope to stakeholders or building your pitch deck.</li>
          <li>Categories cluster naturally into <b style={{ color: "var(--fg)" }}>themes</b> — group related insights to spot a bigger strategic bet hiding in the noise.</li>
          <li>Insights age fast — re-run research after major competitor moves or every 3-6 months.</li>
        </ul>
      </div>
    )}
  </div>
  )
})()}

{/* ═══════════════ DIRECTION ═══════════════ */}
{activeTab === "direction" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
    {/* Lede — always visible so users know what this tab is for */}
    <div style={{ ...card(), padding: 16 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <Compass style={{ width: 18, height: 18, color: A, flexShrink: 0, marginTop: 2 }} />
        <div style={{ flex: 1 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", margin: 0 }}>Product direction</h3>
          <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "2px 0 0 0", lineHeight: 1.5 }}>
            The strategic spine of your product — where to enter (<b>Wedge</b>), how to talk about it (<b>Positioning</b>), what users will actually feel (<b>Promise</b>), and the build-order discipline that keeps your MVP small.
          </p>
        </div>
      </div>
    </div>

    {direction ? (
      <>
        {/* Strategy cards */}
        {[
          { label: "Best Product Wedge", value: direction.bestWedge, color: A, icon: Target, hint: "The narrowest, sharpest entry point — where you win first." },
          { label: "Initial Positioning", value: direction.initialPositioning, color: "var(--info)", icon: Compass, hint: "How to introduce the product in one sentence — your headline copy starts here." },
          { label: "Core Product Promise", value: direction.productPromise, color: "var(--success)", icon: Star, hint: "What users feel after using it — the outcome they will pay you for." },
        ].filter(r => r.value).map(r => (
          <PremiumCard key={r.label} title={r.label} icon={r.icon} color={r.color} glowColor={r.color} borderLeft={`3px solid ${r.color}`}>
            <p style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.7 }}>{r.value}</p>
            <p style={{ fontSize: 11.5, color: "var(--muted-fg)", lineHeight: 1.5, marginTop: 8, fontStyle: "italic" }}>{r.hint}</p>
          </PremiumCard>
        ))}

        {/* Build / Don't / Delay */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }} className="research-direction-grid">
          {[
            { title: "Build First", items: direction.buildFirst, color: "var(--success)", icon: CheckCircle, hint: "Your MVP scope" },
            { title: "Don't Overbuild", items: direction.dontOverbuild, color: "var(--warning)", icon: AlertTriangle, hint: "Easy traps to avoid" },
            { title: "Delay to Later", items: direction.delayToLater, color: "var(--muted-fg)", icon: Clock, hint: "Park for v2+" },
          ].filter(g => g.items?.length).map(g => (
            <div key={g.title} style={{ ...card({ padding: 0 }) }}>
              <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--border)", backgroundColor: "var(--muted)", display: "flex", alignItems: "center", gap: 6 }}>
                <g.icon size={11} style={{ color: g.color }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ ...labelText, color: g.color, marginBottom: 0 }}>{g.title}</p>
                  <p style={{ fontSize: 10, color: "var(--muted-fg)", margin: "2px 0 0 0", textTransform: "none", letterSpacing: 0, fontWeight: 500 }}>{g.hint}</p>
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, color: g.color, backgroundColor: `${g.color}15`, padding: "1px 6px", borderRadius: 99 }}>{g.items.length}</span>
              </div>
              <div style={{ padding: "12px 16px" }}>
                <Bullet items={g.items} color={g.color} />
              </div>
            </div>
          ))}
        </div>

        {/* How to use this */}
        <div style={{ ...card(), padding: 16 }}>
          <h4 style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", margin: "0 0 10px 0" }}>How to use direction</h4>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--muted-fg)", lineHeight: 1.7 }}>
            <li><b style={{ color: A }}>Best Wedge</b> → the first three <b style={{ color: "var(--fg)" }}>Initiatives</b> you create. Everything else is noise until the wedge ships.</li>
            <li><b style={{ color: "var(--info)" }}>Initial Positioning</b> → your landing-page H1, the &quot;what is this&quot; line in your pitch, the App Store subtitle.</li>
            <li><b style={{ color: "var(--success)" }}>Build First</b> → your MVP scope. If a feature isn&apos;t on this list, defend why before adding it.</li>
            <li><b style={{ color: "var(--warning)" }}>Don&apos;t Overbuild</b> → review at every sprint planning. Most v0.x scope creep comes from these.</li>
          </ul>
        </div>
      </>
    ) : (
      <EmptyState icon={Compass} title="No direction yet" description="Direction synthesises competitors + clusters + insights into a strategic spine. Re-run research once those tabs have data." />
    )}
  </div>
)}

{/* ═══════════════ FEATURES ═══════════════ */}
{activeTab === "features" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
    <p style={{ fontSize: 12, color: "var(--muted-fg)" }}>{d?.suggestedFeatures?.length ?? 0} features recommended based on research findings.</p>
    {!d?.suggestedFeatures?.length ? (
      <EmptyState icon={Package} title="No feature suggestions" description="No suggestions available." />
    ) : (
      <>
        <div className="research-feature-header" style={{ display: "grid", gridTemplateColumns: "2fr 3fr 100px", padding: "0 22px", gap: 14 }}>
          {["Feature", "Rationale", "Priority"].map(h => (
            <span key={h} style={{ ...labelText, color: "var(--muted-fg)", textAlign: h === "Priority" ? "right" : "left" }}>{h}</span>
          ))}
        </div>
        {d.suggestedFeatures.map((f: any) => {
          const prioColor = f.priority === "high" || f.priority === "must-have-now" ? A : f.priority === "medium" || f.priority === "high-value-next" ? "var(--info)" : "var(--muted-fg)"
          return (
            <div key={f.id} className="research-feature-row" style={{ ...card({ display: "grid" as any, gridTemplateColumns: "2fr 3fr 100px", gap: 14, alignItems: "flex-start" as any, borderLeft: `3px solid ${prioColor}` }) }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = `${prioColor}50`; e.currentTarget.style.borderLeftColor = prioColor }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = prioColor }}
            >
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)", position: "relative" }}>{f.name}</span>
              <span style={{ fontSize: 12.5, color: "var(--muted-fg)", lineHeight: 1.6, position: "relative" }}>{f.rationale}</span>
              <div style={{ textAlign: "right", position: "relative" }}><Badge text={f.priority} type={f.priority} /></div>
            </div>
          )
        })}
      </>
    )}
  </div>
)}

{/* ═══════════════ TAKEAWAY ═══════════════ */}
{activeTab === "takeaway" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
    {takeaway ? (
      [
        { label: "Best Opportunity", value: takeaway.bestOpportunity, color: "var(--success)", icon: TrendingUp },
        { label: "Strongest Positioning", value: takeaway.strongestPositioning, color: "var(--info)", icon: Compass },
        { label: "What to Build", value: takeaway.productType, color: A, icon: Package },
        { label: "Trap to Avoid", value: takeaway.trapToAvoid, color: "var(--destructive)", icon: AlertTriangle },
      ].filter(r => r.value).map(r => (
        <PremiumCard key={r.label} title={r.label} icon={r.icon} color={r.color} glowColor={r.color} borderLeft={`3px solid ${r.color}`}>
          <p style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.7, fontWeight: 500 }}>{r.value}</p>
        </PremiumCard>
      ))
    ) : (
      <p style={{ fontSize: 13, color: "var(--muted-fg)" }}>No takeaway available. Run new research.</p>
    )}
  </div>
)}

            </div>
          </>
        )}
      </div>

      <style>{`
        .research-tabs::-webkit-scrollbar { height: 0; }
        @media (max-width: 768px) {
          .research-tabs { -webkit-mask-image: linear-gradient(to right, black 85%, transparent 100%); mask-image: linear-gradient(to right, black 85%, transparent 100%); }
          .research-tabs:hover, .research-tabs:focus-within { -webkit-mask-image: none; mask-image: none; }
          .research-content { padding: 16px 14px 60px !important; }
          .research-direction-grid { grid-template-columns: 1fr !important; }
          .research-comp-table { display: none !important; }
          .research-gap-header { display: none !important; }
          .research-gap-row { grid-template-columns: 1fr !important; gap: 6px !important; }
          .research-feature-header { display: none !important; }
          .research-feature-row { grid-template-columns: 1fr !important; gap: 6px !important; }
        }
      `}</style>
    </div>
  )
}
