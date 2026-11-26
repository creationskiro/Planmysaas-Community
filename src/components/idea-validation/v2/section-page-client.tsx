"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Loader2, AlertCircle, MinusCircle, CreditCard, Sparkles, AlertTriangle } from "lucide-react"
import { TamSamSomV2 }            from "./section-views/tam-sam-som-v2"
import { ProblemValidationV2 }    from "./section-views/problem-validation-v2"
import { CustomerPersonasV2 }     from "./section-views/customer-personas-v2"
import { JtbdAnalysisV2 }         from "./section-views/jtbd-analysis-v2"
import { FounderMarketFitV2 }     from "./section-views/founder-market-fit-v2"
import { CustomerInterviewPlanV2 }from "./section-views/customer-interview-plan-v2"
import { WhyNowV2 }               from "./section-views/why-now-v2"
import { DemandSignalsV2 }        from "./section-views/demand-signals-v2"
import { AnalogiesPostmortemsV2 } from "./section-views/analogies-postmortems-v2"
import { CompetitiveLandscapeV2 } from "./section-views/competitive-landscape-v2"
import { BrandNamingCheckV2 }     from "./section-views/brand-naming-check-v2"
import { SwitchingCostsV2 }       from "./section-views/switching-costs-v2"
import { WillingnessToPayV2 }     from "./section-views/willingness-to-pay-v2"
import { UnitEconomicsV2 }        from "./section-views/unit-economics-v2"
import { DistributionChannelsV2 } from "./section-views/distribution-channels-v2"
import { SectionRenderBoundary } from "./section-render-boundary"
import { SectionTakeaway } from "./section-takeaway"
import { ContentSeoLandscapeV2 }  from "./section-views/content-seo-landscape-v2"
import { BusinessModelCanvasV2 }  from "./section-views/business-model-canvas-v2"
import { PmfScoreV2 }             from "./section-views/pmf-score-v2"
import { RiskRegisterV2 }         from "./section-views/risk-register-v2"
import { LegalRegulatoryV2 }      from "./section-views/legal-regulatory-v2"
import { FounderSideLegalV2 }     from "./section-views/founder-side-legal-v2"
import { TechStackLockinV2 }      from "./section-views/tech-stack-lockin-v2"
import { TalentHiringV2 }         from "./section-views/talent-hiring-v2"
import { ValidationExperimentsV2 }from "./section-views/validation-experiments-v2"
import { SwotV2 }                 from "./section-views/swot-v2"
import { PortersFiveForcesV2 }    from "./section-views/porters-five-forces-v2"
import { ResearchSynthesisV2 }    from "./section-views/research-synthesis-v2"
import { ExecutiveSummaryV2 }     from "./section-views/executive-summary-v2"
import { RoastV2 }                from "./section-views/roast-v2"
import { UpgradeSnapshotV2 }      from "./section-views/upgrade-snapshot-v2"
import { UpgradePositioningV2 }   from "./section-views/upgrade-positioning-v2"
import { UpgradeTechDebtV2 }      from "./section-views/upgrade-tech-debt-v2"
import { UpgradeOpportunityV2 }   from "./section-views/upgrade-opportunity-v2"
import { UpgradeVerdictV2 }       from "./section-views/upgrade-verdict-v2"
import { SECTION_TITLE }          from "./idea-sidebar"
import { IdeaContentShell }       from "./idea-content-shell"
import { ReportChatPanel }        from "./report-chat-panel"

const ACCENT = "#FF7A00"

type SectionStatus = "pending" | "generating" | "complete" | "failed" | "skipped"

interface SectionPageClientProps {
  ideaId:        string
  sectionKey:    string
  sectionTitle:  string
  status:        SectionStatus
  qualityScore:  number | null
  errorMsg:      string | null
  content:       unknown
  prevKey:       string | null
  nextKey:       string | null
  rawInput:      string
  /** True when the idea's run paused because the user's credits ran out —
   *  so a not-yet-run section shows "recharge to continue" instead of a
   *  progress spinner that would never finish. */
  pausedForCredits?: boolean
}

const STATUS_CFG: Record<SectionStatus, { label: string; Icon: React.ElementType; color: string; spin?: boolean }> = {
  pending:    { label: "Pending",    Icon: Clock,        color: "var(--muted-fg)" },
  generating: { label: "Generating", Icon: Loader2,      color: ACCENT, spin: true },
  complete:   { label: "Complete",   Icon: CheckCircle2, color: "#16a34a" },
  failed:     { label: "Failed",     Icon: AlertCircle,  color: "#dc2626" },
  skipped:    { label: "Skipped",    Icon: MinusCircle,  color: "var(--muted-fg)" },
}

function SectionDispatch({ sectionKey, content }: { sectionKey: string; content: unknown }) {
  switch (sectionKey) {
    case "tam-sam-som":            return <TamSamSomV2 content={content} />
    case "problem-validation":     return <ProblemValidationV2 content={content} />
    case "customer-personas":      return <CustomerPersonasV2 content={content} />
    case "jtbd-analysis":          return <JtbdAnalysisV2 content={content} />
    case "founder-market-fit":     return <FounderMarketFitV2 content={content} />
    case "customer-interview-plan":return <CustomerInterviewPlanV2 content={content} />
    case "why-now":                return <WhyNowV2 content={content} />
    case "demand-signals":         return <DemandSignalsV2 content={content} />
    case "analogies-postmortems":  return <AnalogiesPostmortemsV2 content={content} />
    case "competitive-landscape":  return <CompetitiveLandscapeV2 content={content} />
    case "brand-naming-check":     return <BrandNamingCheckV2 content={content} />
    case "switching-costs":        return <SwitchingCostsV2 content={content} />
    case "willingness-to-pay":     return <WillingnessToPayV2 content={content} />
    case "unit-economics":         return <UnitEconomicsV2 content={content} />
    case "distribution-channels":  return <DistributionChannelsV2 content={content} />
    case "content-seo-landscape":  return <ContentSeoLandscapeV2 content={content} />
    case "business-model-canvas":  return <BusinessModelCanvasV2 content={content} />
    case "pmf-score":              return <PmfScoreV2 content={content} />
    case "risk-register":          return <RiskRegisterV2 content={content} />
    case "legal-regulatory":       return <LegalRegulatoryV2 content={content} />
    case "founder-side-legal":     return <FounderSideLegalV2 content={content} />
    case "tech-stack-lockin":      return <TechStackLockinV2 content={content} />
    case "talent-hiring":          return <TalentHiringV2 content={content} />
    case "validation-experiments": return <ValidationExperimentsV2 content={content} />
    case "swot":                   return <SwotV2 content={content} />
    case "porters-five-forces":    return <PortersFiveForcesV2 content={content} />
    case "research-synthesis":     return <ResearchSynthesisV2 content={content} />
    case "executive-summary":      return <ExecutiveSummaryV2 content={content} />
    case "roast":                  return <RoastV2 content={content} />
    case "upgrade-snapshot":       return <UpgradeSnapshotV2 content={content} />
    case "upgrade-positioning":    return <UpgradePositioningV2 content={content} />
    case "upgrade-tech-debt":      return <UpgradeTechDebtV2 content={content} />
    case "upgrade-opportunity":    return <UpgradeOpportunityV2 content={content} />
    case "upgrade-verdict":        return <UpgradeVerdictV2 content={content} />
    default: return null
  }
}

export function SectionPageClient({
  ideaId,
  sectionKey,
  sectionTitle,
  status: initialStatus,
  qualityScore,
  errorMsg: initialErrorMsg,
  content: initialContent,
  prevKey,
  nextKey,
  pausedForCredits = false,
}: SectionPageClientProps) {
  const [status, setStatus]     = useState<SectionStatus>(initialStatus)
  const [content, setContent]   = useState<unknown>(initialContent)
  const [errorMsg, setErrorMsg] = useState<string | null>(initialErrorMsg)
  const [askOpen, setAskOpen]   = useState(false)

  useEffect(() => {
    if (status === "complete" || status === "failed" || status === "skipped") return
    const es = new EventSource(`/api/ideas/${ideaId}/stream`)

    es.addEventListener("section-update", (ev) => {
      const raw = JSON.parse((ev as MessageEvent).data) as {
        sectionKey: string; status: string; errorMsg?: string | null
      }
      if (raw.sectionKey !== sectionKey) return
      const next = normaliseStatus(raw.status)
      setStatus(next)
      setErrorMsg(raw.errorMsg ?? null)
      if (next === "complete") {
        void fetch(`/api/ideas/${ideaId}/sections/${sectionKey}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => { if (j?.content !== undefined) setContent(j.content) })
        es.close()
      } else if (next === "failed") {
        es.close()
      }
    })

    es.onerror = () => {/* browser auto-reconnects */}
    return () => es.close()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideaId, sectionKey])

  const cfg = STATUS_CFG[status]
  const StatusIcon = cfg.Icon

  return (
    <IdeaContentShell
      header={
        <>
          {/* Left: back link + section title */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
            <Link
              href={`/app/ideas/${ideaId}`}
              style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                fontSize: 12, fontWeight: 600,
                color: "var(--muted-fg)", textDecoration: "none",
                padding: "5px 12px", borderRadius: 99,
                border: "1px solid var(--border)",
                backgroundColor: "var(--card)",
                flexShrink: 0,
                transition: "all 0.15s",
              }}
              onMouseEnter={(e) => { const el = e.currentTarget; el.style.borderColor = `${ACCENT}35`; el.style.color = ACCENT }}
              onMouseLeave={(e) => { const el = e.currentTarget; el.style.borderColor = "var(--border)"; el.style.color = "var(--muted-fg)" }}
            >
              <ArrowLeft style={{ width: 11, height: 11 }} />
              Overview
            </Link>
            <span style={{ color: "var(--border)", userSelect: "none", flexShrink: 0 }}>/</span>
            <h1 style={{
              fontSize: 13, fontWeight: 700, color: "var(--fg)",
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              margin: 0,
            }}>
              {sectionTitle}
            </h1>
          </div>

          {/* Right: Ask AI + quality badge + status pill */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <button
              onClick={() => setAskOpen(true)}
              style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                fontSize: 12, fontWeight: 600, color: "var(--muted-fg)",
                padding: "5px 12px", borderRadius: 99,
                border: "1px solid var(--border)", backgroundColor: "var(--card)",
                cursor: "pointer", transition: "all 0.15s",
              }}
              onMouseEnter={(e) => { const el = e.currentTarget; el.style.borderColor = `${ACCENT}35`; el.style.color = ACCENT }}
              onMouseLeave={(e) => { const el = e.currentTarget; el.style.borderColor = "var(--border)"; el.style.color = "var(--muted-fg)" }}
            >
              <Sparkles style={{ width: 12, height: 12 }} />
              Ask AI
            </button>
            {/* Same inversion as the card: warn when the write-up is thin,
                stay quiet when it is fine. The old gold number was our
                analysis quality wearing the costume of an idea score. */}
            {status === "complete" && typeof qualityScore === "number" && qualityScore < 0.6 && (
              <span
                title="Our analysis of this section came out thin — re-run it. This is about the write-up, not about your idea."
                style={{
                  display: "inline-flex", alignItems: "center", gap: 4,
                  fontSize: 10, fontWeight: 700,
                  backgroundColor: "rgba(196,84,75,0.12)",
                  border: "1px solid rgba(196,84,75,0.38)",
                  color: "#a33c33",
                  borderRadius: 99, padding: "3px 9px",
                }}>
                <AlertTriangle style={{ width: 10, height: 10 }} />
                Thin analysis
              </span>
            )}
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 5,
              fontSize: 11, fontWeight: 700,
              textTransform: "uppercase", letterSpacing: "0.07em",
              padding: "3px 9px", borderRadius: 99,
              color: cfg.color,
              backgroundColor: `${cfg.color}12`,
              border: `1px solid ${cfg.color}38`,
            }}>
              <StatusIcon style={{ width: 10, height: 10 }} className={cfg.spin ? "animate-spin" : ""} />
              {cfg.label}
            </span>
          </div>
        </>
      }
    >
      {/* ── Status states ── */}

      {/* Paused-for-credits takes priority: a not-yet-run section otherwise
          shows a spinner that would never finish. */}
      {pausedForCredits && (status === "pending" || status === "generating") && (
        <SectionPausedForCredits ideaId={ideaId} />
      )}

      {!pausedForCredits && status === "pending" && (
        <RunThisSection ideaId={ideaId} sectionKey={sectionKey} />
      )}

      {!pausedForCredits && status === "generating" && (
        <SectionGeneratingProgress sectionKey={sectionKey} />
      )}

      {status === "failed" && (
        <div style={{
          backgroundColor: "rgba(239,68,68,0.04)", border: "1px solid rgba(239,68,68,0.22)",
          borderRadius: 12, padding: "28px 24px",
        }}>
          <AlertCircle style={{ width: 26, height: 26, color: "#dc2626", marginBottom: 10, display: "block" }} />
          <p style={{ fontWeight: 600, color: "#dc2626", marginBottom: 4, fontSize: 14 }}>Generation failed</p>
          <p style={{ fontSize: 13, color: "var(--muted-fg)", lineHeight: 1.6, margin: 0 }}>
            {errorMsg ?? "An error occurred. Go back to the overview and use Retry to try again."}
          </p>
        </div>
      )}

      {status === "skipped" && (
        <div style={{
          backgroundColor: "var(--card)", border: "1px solid var(--border)",
          borderRadius: 12, padding: "32px 24px",
          textAlign: "center", color: "var(--muted-fg)", fontSize: 14,
        }}>
          <MinusCircle style={{ width: 28, height: 28, opacity: 0.3, margin: "0 auto 10px", display: "block" }} />
          <p style={{ fontWeight: 600, color: "var(--fg)", marginBottom: 4 }}>Skipped</p>
          <p style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>
            This section was skipped for your plan tier.
          </p>
        </div>
      )}

      {/* ── Complete: render the section view directly ──
          No wrapper card + no duplicate title. The sticky top bar already
          shows the section title + a "Complete" status pill, and every
          section view renders its own self-contained cards. Wrapping them
          in ANOTHER titled card produced 3 levels of nested borders and
          the title printed twice. The view now sits directly in the 900px
          content column, matching the overview page's rhythm. */}
      {status === "complete" && content != null && (
        <>
          {/* The polish stage already wrote a TL;DR and this week's actions for
              every section; until now nothing displayed them. */}
          <SectionTakeaway content={content} />
          <SectionRenderBoundary sectionKey={sectionKey} sectionTitle={sectionTitle} content={content}>
            <SectionDispatch sectionKey={sectionKey} content={content} />
          </SectionRenderBoundary>
        </>
      )}

      {/* ── Refine this section (section-level "discuss & improve") ── */}
      {status === "complete" && (
        <RefineSectionPanel ideaId={ideaId} sectionKey={sectionKey} />
      )}

      {/* ── Ask AI (report-level discuss), opened from the header above ── */}
      <ReportChatPanel ideaId={ideaId} open={askOpen} onClose={() => setAskOpen(false)} />

      {/* ── Prev / Next navigation ── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {prevKey ? (
          <Link
            href={`/app/ideas/${ideaId}/${prevKey}`}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontSize: 12, fontWeight: 600, color: "var(--muted-fg)",
              textDecoration: "none",
              padding: "5px 12px", borderRadius: 99,
              border: "1px solid var(--border)",
              backgroundColor: "var(--card)",
              transition: "all 0.15s",
            }}
            onMouseEnter={(e) => { const el = e.currentTarget; el.style.borderColor = `${ACCENT}35`; el.style.color = ACCENT }}
            onMouseLeave={(e) => { const el = e.currentTarget; el.style.borderColor = "var(--border)"; el.style.color = "var(--muted-fg)" }}
          >
            <ArrowLeft style={{ width: 12, height: 12 }} />
            {SECTION_TITLE[prevKey] ?? prevKey}
          </Link>
        ) : <span />}

        {nextKey ? (
          <Link
            href={`/app/ideas/${ideaId}/${nextKey}`}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontSize: 12, fontWeight: 600, color: "var(--muted-fg)",
              textDecoration: "none",
              padding: "5px 12px", borderRadius: 99,
              border: "1px solid var(--border)",
              backgroundColor: "var(--card)",
              transition: "all 0.15s",
            }}
            onMouseEnter={(e) => { const el = e.currentTarget; el.style.borderColor = `${ACCENT}35`; el.style.color = ACCENT }}
            onMouseLeave={(e) => { const el = e.currentTarget; el.style.borderColor = "var(--border)"; el.style.color = "var(--muted-fg)" }}
          >
            {SECTION_TITLE[nextKey] ?? nextKey}
            <ArrowRight style={{ width: 12, height: 12 }} />
          </Link>
        ) : <span />}
      </div>
    </IdeaContentShell>
  )
}

function normaliseStatus(s: string): SectionStatus {
  switch (s) {
    case "complete": case "completed":  return "complete"
    case "generating": case "running": return "generating"
    case "failed": case "error":       return "failed"
    case "skipped":                    return "skipped"
    default:                           return "pending"
  }
}

// ── Live generation progress (stage checklist) ───────────────────────────────
// The V3 pipeline genuinely runs each section through Plan → Research → Draft →
// Critique → Refine (see lib/idea-validation/v3/run-section.ts). We can't read
// the exact live stage without a DB round-trip per tick, so we advance a timed
// checklist through those real stages and HOLD on the last one until the SSE
// "complete" event swaps in the content — so it never claims "done" early.
const GEN_STAGES = [
  "Planning the analysis",
  "Researching real market data",   // replaced per-section below
  "Drafting the findings",
  "Pressure-testing the draft",
  "Refining for clarity",
]

// Section-aware label for the research stage so it reads specific, not generic.
const RESEARCH_LABEL: Record<string, string> = {
  "tam-sam-som":           "Sizing the market — TAM, SAM, SOM",
  "problem-validation":    "Checking the problem is real",
  "competitive-landscape": "Finding real competitors",
  "customer-personas":     "Profiling the target customers",
  "jtbd-analysis":         "Mapping the jobs to be done",
  "willingness-to-pay":    "Testing what buyers will pay",
  "unit-economics":        "Modelling the unit economics",
  "distribution-channels": "Mapping distribution channels",
  "demand-signals":        "Reading live demand signals",
  "why-now":               "Checking why now is the moment",
  "risk-register":         "Surfacing the real risks",
  "legal-regulatory":      "Scanning legal + regulatory rules",
  "content-seo-landscape": "Scanning the content + SEO landscape",
  "switching-costs":       "Weighing switching costs + lock-in",
  "founder-market-fit":    "Assessing founder–market fit",
  "brand-naming-check":    "Checking the name + domain",
  "porters-five-forces":   "Running Porter's five forces",
  "swot":                  "Building the SWOT picture",
}

// Per-stage dwell (ms) for stages 0-3; the final stage holds until "complete".
const STAGE_DWELL = [4200, 11000, 9000, 7000]

function SectionGeneratingProgress({ sectionKey }: { sectionKey: string }) {
  const [active, setActive] = useState(0)

  useEffect(() => {
    if (active >= GEN_STAGES.length - 1) return   // hold on the last stage
    const t = setTimeout(() => setActive((a) => Math.min(a + 1, GEN_STAGES.length - 1)), STAGE_DWELL[active] ?? 8000)
    return () => clearTimeout(t)
  }, [active])

  const labels = GEN_STAGES.map((l, i) => (i === 1 ? RESEARCH_LABEL[sectionKey] ?? l : l))

  return (
    <div style={{
      backgroundColor: "var(--card)", border: "1px solid var(--border)",
      borderRadius: 12, padding: "32px 24px",
    }}>
      <p style={{ fontWeight: 700, color: "var(--fg)", fontSize: 15, textAlign: "center", margin: "0 0 4px" }}>
        Generating this section…
      </p>
      <p style={{ fontSize: 12.5, color: "var(--muted-fg)", textAlign: "center", margin: "0 0 20px" }}>
        Working through the analysis the way a real analyst would.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 320, margin: "0 auto" }}>
        {labels.map((label, i) => {
          const done = i < active
          const now  = i === active
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 11, opacity: done || now ? 1 : 0.45, transition: "opacity 0.3s" }}>
              {done ? (
                <CheckCircle2 style={{ width: 17, height: 17, color: "#16a34a", flexShrink: 0 }} />
              ) : now ? (
                <Loader2 style={{ width: 17, height: 17, color: ACCENT, flexShrink: 0 }} className="animate-spin" />
              ) : (
                <span style={{ width: 17, height: 17, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ width: 9, height: 9, borderRadius: 99, border: "1.5px solid var(--border)" }} />
                </span>
              )}
              <span style={{ fontSize: 13, fontWeight: now ? 600 : 500, color: done ? "#16a34a" : now ? "var(--fg)" : "var(--muted-fg)" }}>
                {label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Paused for credits (section-level) ───────────────────────────────────────
// Shown on a not-yet-run section when the whole run paused on 0 credits — so the
// user sees "recharge to continue" instead of a spinner that never finishes.
// The full resume flow (Continue / balance / needed) lives on the overview.
function SectionPausedForCredits({ ideaId }: { ideaId: string }) {
  return (
    <div style={{
      background: "linear-gradient(135deg, rgba(255,122,0,0.06), rgba(255,154,53,0.03))",
      border: `1px solid ${ACCENT}55`, borderRadius: 12, padding: "28px 24px", textAlign: "center",
    }}>
      <span style={{
        width: 44, height: 44, borderRadius: 12, background: `${ACCENT}1A`, border: `1px solid ${ACCENT}40`,
        display: "inline-flex", alignItems: "center", justifyContent: "center", color: ACCENT, marginBottom: 12,
      }}>
        <AlertCircle style={{ width: 21, height: 21 }} />
      </span>
      <p style={{ fontWeight: 700, color: "var(--fg)", fontSize: 15, margin: "0 0 6px" }}>
        Paused — your credits ran out
      </p>
      <p style={{ fontSize: 13, lineHeight: 1.6, color: "var(--muted-fg)", margin: "0 auto 18px", maxWidth: 380 }}>
        This section hasn&apos;t run yet. Add credits, then hit Continue on the overview to pick up right where it paused — every finished section is saved.
      </p>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
        <Link className="btn-std" href="/app/billing" style={{
          display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 16px", textDecoration: "none",
          fontSize: 13, fontWeight: 700 }}>
          <CreditCard style={{ width: 14, height: 14 }} /> Add credits
        </Link>
        <Link href={`/app/ideas/${ideaId}`} style={{
          display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 16px", borderRadius: 9,
          background: "var(--card)", border: "1px solid var(--border)", color: "var(--fg)", textDecoration: "none",
          fontSize: 13, fontWeight: 600,
        }}>
          Back to overview
        </Link>
      </div>
    </div>
  )
}

/**
 * RunThisSection — the "this block never ran" state.
 *
 * A section sits at `pending` whenever the pipeline stopped before reaching it:
 * credits ran out, a failure ended the run, the user paused. The screen used to
 * say only "Waiting to run — this section will generate once validation
 * starts", which is a dead end: nothing was going to start on its own, and the
 * only control anywhere in the product was "Re-validate (new version)" on the
 * overview — a full regeneration of every section, ~1500 credits, to fill one
 * ~35-credit gap. A customer reported exactly that dead end (Sep 2026).
 *
 * This runs just this one section, through the same targeted path the refine
 * flow uses.
 */
function RunThisSection({ ideaId, sectionKey }: { ideaId: string; sectionKey: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [err, setErr]   = useState<string | null>(null)

  async function run() {
    setBusy(true); setErr(null)
    try {
      const res = await fetch(`/api/ideas/${ideaId}/run-v2`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ reRunSections: [sectionKey] }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) { setErr(json?.error ?? `Couldn't start this section (HTTP ${res.status}).`); setBusy(false); return }
      router.refresh()
    } catch {
      setErr("Network error. Try again."); setBusy(false)
    }
  }

  return (
    <div style={{
      backgroundColor: "var(--card)", border: "1px solid var(--border)",
      borderRadius: 12, padding: "40px 24px",
      textAlign: "center", color: "var(--muted-fg)", fontSize: 14,
    }}>
      <Clock style={{ width: 30, height: 30, opacity: 0.35, margin: "0 auto 12px", display: "block" }} />
      <p style={{ fontWeight: 600, color: "var(--fg)", marginBottom: 6 }}>This block hasn&apos;t run yet</p>
      <p style={{ fontSize: 13, lineHeight: 1.6, margin: "0 0 16px" }}>
        The earlier run stopped before reaching it. You can run just this one —
        you&apos;ll only be charged for this block, not the whole report.
      </p>
      <button
        onClick={run}
        disabled={busy}
        style={{
          display: "inline-flex", alignItems: "center", gap: 7,
          fontSize: 13, fontWeight: 600, padding: "9px 18px", borderRadius: 10,
          border: `1px solid ${ACCENT}55`, background: "transparent",
          color: ACCENT, cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1,
        }}
      >
        <Sparkles style={{ width: 14, height: 14 }} />
        {busy ? "Starting…" : "Run this block"}
      </button>
      {err && (
        <p style={{ fontSize: 12.5, color: "#ef4444", margin: "12px 0 0" }}>{err}</p>
      )}
    </div>
  )
}

/**
 * RefineSectionPanel — section-level "discuss & improve".
 * The founder gives a free-text instruction and ONLY this section regenerates
 * with it (via run-v2 { reRunSections: [{ key, feedback }] }). Cheap — one
 * section's credits, not a full re-validate.
 */
function RefineSectionPanel({ ideaId, sectionKey }: { ideaId: string; sectionKey: string }) {
  const router = useRouter()
  const [open, setOpen]         = useState(false)
  const [feedback, setFeedback] = useState("")
  const [busy, setBusy]         = useState(false)
  const [err, setErr]           = useState<string | null>(null)

  async function submit() {
    const text = feedback.trim()
    if (text.length < 4) { setErr("Tell the AI what to change — a few words at least."); return }
    setBusy(true); setErr(null)
    try {
      const res = await fetch(`/api/ideas/${ideaId}/run-v2`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reRunSections: [{ key: sectionKey, feedback: text }] }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) { setErr(json?.error ?? `Couldn't start the refine (HTTP ${res.status}).`); setBusy(false); return }
      // This section resets to pending → regenerates with the instruction.
      // Refresh so the server re-reads the running state and the SSE progress
      // view takes over.
      router.refresh()
    } catch {
      setErr("Network error. Try again."); setBusy(false)
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        style={{
          display: "inline-flex", alignItems: "center", gap: 7, alignSelf: "flex-start",
          fontSize: 13, fontWeight: 600, padding: "9px 16px", borderRadius: 10,
          border: `1px solid ${ACCENT}55`, background: "transparent", color: ACCENT, cursor: "pointer",
          transition: "all 0.15s",
        }}
        onMouseEnter={(e) => { e.currentTarget.style.background = `${ACCENT}0F` }}
        onMouseLeave={(e) => { e.currentTarget.style.background = "transparent" }}
      >
        <Sparkles style={{ width: 14, height: 14 }} />
        Refine this section
      </button>
    )
  }

  return (
    <div style={{
      display: "flex", flexDirection: "column", gap: 10,
      padding: "16px 18px", borderRadius: 12,
      border: `1px solid ${ACCENT}40`, background: `${ACCENT}08`,
    }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 700, color: "var(--fg)" }}>
        <Sparkles style={{ width: 14, height: 14, color: ACCENT }} />
        Refine this section
      </div>
      <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: 0, lineHeight: 1.5 }}>
        Tell the AI what to change, and only this section regenerates with your instruction — not the whole report.
      </p>
      <textarea
        value={feedback}
        onChange={(e) => setFeedback(e.target.value)}
        placeholder="e.g. Focus the personas on solo founders only · Assume a Rs 499/mo price and redo the math · Be more critical about demand"
        rows={3}
        disabled={busy}
        style={{
          width: "100%", padding: "10px 12px", borderRadius: 9,
          background: "var(--bg)", border: "1px solid var(--border)", color: "var(--fg)",
          fontSize: 13, fontFamily: "inherit", outline: "none", resize: "vertical", minHeight: 72,
        }}
      />
      {err && <p style={{ fontSize: 12, color: "#e07a7a", margin: 0 }}>{err}</p>}
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button className="btn-std"
          onClick={submit}
          disabled={busy}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            fontSize: 13, fontWeight: 700, padding: "9px 18px" }}
        >
          {busy ? <><Loader2 style={{ width: 13, height: 13 }} className="animate-spin" /> Regenerating…</> : <>Regenerate with this</>}
        </button>
        <button
          onClick={() => { setOpen(false); setFeedback(""); setErr(null) }}
          disabled={busy}
          style={{
            fontSize: 13, fontWeight: 600, padding: "9px 16px", borderRadius: 9,
            background: "transparent", border: "1px solid var(--border)", color: "var(--muted-fg)",
            cursor: busy ? "default" : "pointer",
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
