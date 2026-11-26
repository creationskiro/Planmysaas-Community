"use client"

import Link from "next/link"
import { Share2, Download, Pencil, CheckCircle2, Clock, Loader2, AlertCircle, MinusCircle, RefreshCcw, ArrowRight, Sparkles, AlertTriangle } from "lucide-react"
import { VerdictHeroV2 } from "./verdict-hero-v2"
import { IdeaContentShell, TopBarButton } from "./idea-content-shell"
import { motion } from "motion/react"
import type { AnyVerdict, IdeaStatus } from "@/lib/idea-validation/types"

export interface SectionSummary {
  sectionKey: string
  phase:      number | null
  tier:       string | null
  status:     "pending" | "generating" | "complete" | "failed" | "skipped"
  // Completed but an intake edit changed an input it depends on — old content
  // still shows, flagged "inputs changed · re-run".
  stale?:       boolean
  qualityScore: number | null
  startedAt:    string | null
  completedAt:  string | null
  errorMsg:     string | null
  content?:     unknown
}

export interface ReportVersionLite {
  id:         string
  versionTag: string
  label:      string
  reason:     string
  createdAt:  string
  isCurrent:  boolean
}

export interface ReportShellV2Props {
  ideaId:            string
  rawInput:          string
  initialStatus:     IdeaStatus
  initialVerdict:    AnyVerdict | null
  verdictScore:      number | null
  verdictBlurb:      string | null
  promotedAt:        string | null
  promotedProjectId: string | null
  sections:          SectionSummary[]
  expectedSectionKeys: string[]
  paused: boolean
  contentByKey: Record<string, unknown>
  running?: boolean
  onRun?:          () => void
  onRetryFailed?:  () => void
  onResume?:       () => void
  onPdfExport?:    () => void
  onShareOpen?:    () => void
  onPause?:        () => void
  /** Open the intake/context editor to change the idea's inputs. */
  onEditInputs?:   () => void
  /** Re-run the sections flagged stale after an intake edit. */
  onReRunStale?:   () => void
  /** Run the blocks a stopped pipeline never reached (status = pending). */
  onRunUnrun?:     () => void
  /** Create a fresh version of the whole report with the edited intake. */
  onReValidate?:   () => void
  reValidating?:   boolean
  /** Open the "Ask AI about this report" chat. Wired to the main header and
   *  every section header (replaces the old floating button). */
  onAskAI?:        () => void
  /** Report versions (project-style versioning) for the switcher. */
  reportVersions?: ReportVersionLite[]
  /** When set, this report is showing a PAST version (read-only banner). */
  viewingVersionId?:    string | null
  viewingVersionLabel?: string | null
}

const ACCENT = "#FF7A00"

const PHASE_LABEL: Record<number, string> = {
  0: "Snapshot",
  1: "Problem & Customer",
  2: "Market",
  3: "Competition",
  4: "Economics",
  5: "Risk · Legal · Synthesis",
}

export const SECTION_TITLE: Record<string, string> = {
  "quick-verdict":          "Quick Verdict",
  "problem-validation":     "Problem Validation",
  "jtbd-analysis":          "Jobs To Be Done",
  "customer-personas":      "Customer Personas",
  "tam-sam-som":            "TAM / SAM / SOM",
  "why-now":                "Why Now",
  "demand-signals":         "Demand Signals",
  "competitive-landscape":  "Competitive Landscape",
  "brand-naming-check":     "Brand & Naming",
  "content-seo-landscape":  "Content & SEO Landscape",
  "distribution-channels":  "Distribution Channels",
  "founder-market-fit":     "Founder–Market Fit",
  "founder-side-legal":     "Founder-Side Legal",
  "legal-regulatory":       "Legal & Regulatory",
  "risk-register":          "Risk Register",
  "validation-experiments": "Validation Experiments",
  "swot":                   "SWOT",
  "porters-five-forces":    "Porter's Five Forces",
  "business-model-canvas":  "Business Model Canvas",
  "pmf-score":              "PMF Score",
  "roast":                  "The Roast",
  "executive-summary":      "Executive Summary",
  "customer-interview-plan":"Customer Interview Plan",
  "research-synthesis":     "Research Synthesis",
  "analogies-postmortems":  "Analogies & Post-mortems",
  "willingness-to-pay":     "Willingness to Pay",
  "switching-costs":        "Switching Costs",
  "tech-stack-lockin":      "Tech-Stack Lock-in",
  "unit-economics":         "Unit Economics",
  "talent-hiring":          "Talent & Hiring",
  "upgrade-snapshot":       "Current State",
  "upgrade-tech-debt":      "Tech Debt",
  "upgrade-opportunity":    "Opportunity Map",
  "upgrade-positioning":    "Repositioning",
  "upgrade-verdict":        "Upgrade Verdict",
}

const SECTION_PHASE_MAP: Record<string, number> = {
  "problem-validation":      1,
  "customer-personas":       1,
  "jtbd-analysis":           1,
  "founder-market-fit":      1,
  "customer-interview-plan": 1,
  "tam-sam-som":             2,
  "why-now":                 2,
  "demand-signals":          2,
  "analogies-postmortems":   2,
  "competitive-landscape":   3,
  "brand-naming-check":      3,
  "switching-costs":         3,
  "willingness-to-pay":      4,
  "unit-economics":          4,
  "distribution-channels":   4,
  "content-seo-landscape":   4,
  "legal-regulatory":        5,
  "founder-side-legal":      5,
  "tech-stack-lockin":       5,
  "talent-hiring":           5,
  "risk-register":           5,
  "validation-experiments":  5,
  "swot":                    5,
  "porters-five-forces":     5,
  "business-model-canvas":   5,
  "pmf-score":               5,
  "research-synthesis":      5,
  "roast":                   5,
  "executive-summary":       5,
  "quick-verdict":           5,
  "upgrade-snapshot":        1,
  "upgrade-positioning":     2,
  "upgrade-tech-debt":       3,
  "upgrade-opportunity":     4,
  "upgrade-verdict":         5,
}

// The "you edited inputs" prompt — offers the cheap targeted re-run first,
// full re-validate second. Rendered at the TOP of the report (prominent, right
// where the founder just edited) AND kept at the bottom of a long report so it
// is reachable without scrolling back up. A customer's feedback: the cheap
// option was buried below 30 sections, so only the full re-validate got used.
function StaleActionsBar({
  staleCount, canReRun, onReRunStale, onReValidate, reValidating, prominent,
}: {
  staleCount: number
  canReRun: boolean
  onReRunStale?: () => void
  onReValidate?: () => void
  reValidating?: boolean
  prominent?: boolean
}) {
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      gap: 12, padding: prominent ? "15px 18px" : "14px 18px", flexWrap: "wrap",
      backgroundColor: "rgba(255,122,0,0.06)",
      border: `1px solid rgba(255,122,0,${prominent ? "0.42" : "0.28"})`,
      borderRadius: 10,
      ...(prominent ? { boxShadow: "0 2px 12px -4px rgba(255,122,0,0.22)" } : {}),
    }}>
      <span style={{ fontSize: 13, color: "#c2410c", fontWeight: 500, lineHeight: 1.5 }}>
        {prominent ? <><strong style={{ fontWeight: 700 }}>You changed inputs.</strong>{" "}</> : null}
        {staleCount} block{staleCount !== 1 ? "s are" : " is"} out of date.{" "}
        {canReRun
          ? <>Re-run just {staleCount !== 1 ? "these" : "this"} (cheaper), or re-validate the whole idea.</>
          : <>Re-validate to refresh with your edits.</>}
      </span>
      <div style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
        {canReRun && onReRunStale && (
          <button className="btn-std"
            onClick={onReRunStale}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontSize: 12, fontWeight: 700, padding: "6px 14px" }}
          >
            <RefreshCcw style={{ width: 12, height: 12 }} />
            Re-run {staleCount} affected block{staleCount !== 1 ? "s" : ""}
          </button>
        )}
        {onReValidate && (
          <button
            onClick={onReValidate}
            disabled={reValidating}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontSize: 12, fontWeight: 600, padding: "6px 14px", borderRadius: 99,
              border: "1px solid rgba(255,122,0,0.4)", backgroundColor: "transparent",
              color: "#c2410c", cursor: reValidating ? "default" : "pointer", opacity: reValidating ? 0.6 : 1,
            }}
          >
            {reValidating ? "Creating new version…" : "Re-validate (new version)"}
          </button>
        )}
      </div>
    </div>
  )
}

// The "some blocks never ran" prompt. A run that stops early — credits gone, a
// failure, a pause — leaves sections at `pending` with no content and no way
// back: nothing restarts them, and the only control on this page was
// "Re-validate (new version)", which regenerates all 30 sections. A customer
// reported it with ONE pending block left on an otherwise complete report
// (Sep 2026): the cheap path existed in the API but had no button anywhere.
function UnrunActionsBar({
  unrunCount, onRunUnrun, onReValidate, reValidating,
}: {
  unrunCount: number
  onRunUnrun?: () => void
  onReValidate?: () => void
  reValidating?: boolean
}) {
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      gap: 12, padding: "15px 18px", flexWrap: "wrap",
      backgroundColor: "rgba(255,122,0,0.06)",
      border: "1px solid rgba(255,122,0,0.42)",
      borderRadius: 10,
      boxShadow: "0 2px 12px -4px rgba(255,122,0,0.22)",
    }}>
      <span style={{ fontSize: 13, color: "#c2410c", fontWeight: 500, lineHeight: 1.5 }}>
        <strong style={{ fontWeight: 700 }}>
          {unrunCount} block{unrunCount !== 1 ? "s" : ""} never ran.
        </strong>{" "}
        {onRunUnrun
          ? <>Run just {unrunCount !== 1 ? "them" : "it"} — you only pay for {unrunCount !== 1 ? "those blocks" : "that block"}, not the whole report.</>
          : <>Re-validate to generate the whole report again.</>}
      </span>
      <div style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
        {onRunUnrun && (
          <button className="btn-std"
            onClick={onRunUnrun}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontSize: 12, fontWeight: 700, padding: "6px 14px" }}
          >
            <RefreshCcw style={{ width: 12, height: 12 }} />
            Run {unrunCount} missing block{unrunCount !== 1 ? "s" : ""}
          </button>
        )}
        {onReValidate && (
          <button
            onClick={onReValidate}
            disabled={reValidating}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontSize: 12, fontWeight: 600, padding: "6px 14px", borderRadius: 99,
              border: "1px solid rgba(255,122,0,0.4)", backgroundColor: "transparent",
              color: "#c2410c", cursor: reValidating ? "default" : "pointer", opacity: reValidating ? 0.6 : 1,
            }}
          >
            {reValidating ? "Creating new version…" : "Re-validate (new version)"}
          </button>
        )}
      </div>
    </div>
  )
}

function sectionPhaseOf(s: SectionSummary): number {
  return s.phase ?? SECTION_PHASE_MAP[s.sectionKey] ?? 99
}

const STATUS_CONFIG: Record<SectionSummary["status"], {
  label: string; Icon: React.ElementType; color: string; spin?: boolean
}> = {
  pending:    { label: "Pending",    Icon: Clock,        color: "var(--muted-fg)" },
  generating: { label: "Generating", Icon: Loader2,      color: ACCENT, spin: true },
  complete:   { label: "Complete",   Icon: CheckCircle2, color: "#16a34a" },
  failed:     { label: "Failed",     Icon: AlertCircle,  color: "#dc2626" },
  skipped:    { label: "Skipped",    Icon: MinusCircle,  color: "var(--muted-fg)" },
}

function SectionTile({
  ideaId, sectionKey, status, title, qualityScore, delay, stale,
}: {
  ideaId: string
  sectionKey: string
  status: SectionSummary["status"]
  title: string
  qualityScore: number | null
  delay: number
  stale?: boolean
}) {
  const cfg = STATUS_CONFIG[status]
  const StatusIcon = cfg.Icon

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1], delay: delay * 0.03 }}
    >
      <Link href={`/app/ideas/${ideaId}/${sectionKey}`} style={{ textDecoration: "none", display: "block" }}>
        <div
          className="group"
          style={{
            backgroundColor: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: "14px 16px",
            cursor: "pointer",
            transition: "all 0.18s ease",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
          onMouseEnter={(e) => {
            const el = e.currentTarget
            el.style.borderColor = `${ACCENT}40`
            el.style.boxShadow = `0 4px 16px -4px ${ACCENT}20`
            el.style.transform = "translateY(-1px)"
          }}
          onMouseLeave={(e) => {
            const el = e.currentTarget
            el.style.borderColor = "var(--border)"
            el.style.boxShadow = "none"
            el.style.transform = "none"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
            <StatusIcon
              style={{ width: 14, height: 14, color: cfg.color, flexShrink: 0 }}
              className={cfg.spin ? "animate-spin" : ""}
            />
            <span style={{
              fontSize: 13, fontWeight: 600, color: "var(--fg)",
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {title}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {stale && status === "complete" && (
              <span title="Inputs changed after this ran — re-run to refresh" style={{
                display: "inline-flex", alignItems: "center", gap: 3,
                fontSize: 10, fontWeight: 700,
                backgroundColor: "rgba(255,122,0,0.1)",
                border: "1px solid rgba(255,122,0,0.4)",
                color: "#c2410c",
                borderRadius: 99, padding: "2px 7px",
              }}>
                <RefreshCcw style={{ width: 9, height: 9 }} />
                re-run
              </span>
            )}
            {/* Third copy of the same badge. Inverted with the other two:
                quiet when the write-up is fine, a warning when it is thin. */}
            {status === "complete" && typeof qualityScore === "number" && qualityScore < 0.6 && (
              <span
                title="Our analysis of this section came out thin — re-run it. This is about the write-up, not about your idea."
                style={{
                  display: "inline-flex", alignItems: "center", gap: 3,
                  fontSize: 10, fontWeight: 700,
                  backgroundColor: "rgba(196,84,75,0.12)",
                  border: "1px solid rgba(196,84,75,0.38)",
                  color: "#a33c33",
                  borderRadius: 99, padding: "2px 7px",
                }}>
                <AlertTriangle style={{ width: 9, height: 9 }} />
                Thin
              </span>
            )}
            <ArrowRight
              style={{ width: 13, height: 13, color: "var(--muted-fg)", transition: "transform 0.15s ease" }}
              className="group-hover:translate-x-0.5"
            />
          </div>
        </div>
      </Link>
    </motion.div>
  )
}

// ── Version switcher ──────────────────────────────────────────────────────
// Project-style report versioning. Lets the founder jump between snapshots
// (v1 · Original, v2 · Re-validated …). Selecting the current version routes
// to the clean URL; a past version adds ?v=<id> and renders read-only.
function VersionSwitcher({
  ideaId, versions, viewingVersionId,
}: {
  ideaId: string
  versions: ReportVersionLite[]
  viewingVersionId: string | null
}) {
  if (!versions || versions.length < 2) return null
  const current = versions.find((v) => v.isCurrent)
  const selected = viewingVersionId ?? current?.id ?? ""
  // Newest first — the current/latest is the most common jump target.
  const ordered = versions.slice().reverse()
  return (
    <select
      value={selected}
      onChange={(e) => {
        const id = e.target.value
        const isCurrent = versions.find((v) => v.id === id)?.isCurrent
        window.location.assign(isCurrent ? `/app/ideas/${ideaId}` : `/app/ideas/${ideaId}?v=${id}`)
      }}
      title="Switch report version"
      style={{
        fontSize: 11, fontWeight: 600, color: "var(--fg)",
        background: "var(--card)", border: "1px solid var(--border)",
        borderRadius: 8, padding: "4px 8px", cursor: "pointer", maxWidth: 220,
      }}
    >
      {ordered.map((v) => (
        <option key={v.id} value={v.id}>
          {v.versionTag} · {v.label}{v.isCurrent ? " (current)" : ""}
        </option>
      ))}
    </select>
  )
}

export function ReportShellV2({
  ideaId,
  rawInput,
  initialStatus,
  initialVerdict,
  verdictScore,
  verdictBlurb,
  promotedAt,
  promotedProjectId,
  sections,
  expectedSectionKeys,
  paused,
  running,
  onRun,
  onRetryFailed,
  onResume,
  onPdfExport,
  onShareOpen,
  onPause,
  onEditInputs,
  onReRunStale,
  onRunUnrun,
  onReValidate,
  reValidating,
  onAskAI,
  reportVersions,
  viewingVersionId,
  viewingVersionLabel,
}: ReportShellV2Props) {
  const byKey = new Map(sections.map((s) => [s.sectionKey, s]))
  const renderList: SectionSummary[] = expectedSectionKeys
    .filter((k) => k !== "quick-verdict")
    .map((k) => byKey.get(k) ?? {
      sectionKey: k, phase: null, tier: null,
      status: "pending" as const,
      qualityScore: null, startedAt: null, completedAt: null, errorMsg: null,
    })

  const completed  = renderList.filter((s) => s.status === "complete").length
  const failedKeys = renderList.filter((s) => s.status === "failed").map((s) => s.sectionKey)
  // Stale = completed section whose inputs changed after it ran. Include the
  // verdict too (it's filtered out of renderList but is the key dependent).
  const staleKeys  = sections.filter((s) => s.stale === true && s.status === "complete").map((s) => s.sectionKey)
  // Blocks a stopped run never reached. Distinct from `staleKeys` (which are
  // COMPLETE sections whose inputs changed) — these have no content at all.
  const unrunKeys  = sections.filter((s) => s.status === "pending").map((s) => s.sectionKey)
  const pct        = renderList.length > 0 ? Math.round((completed / renderList.length) * 100) : 0
  // In-place targeted re-run is available for finished reports AND promoted
  // ideas — the orchestrator now preserves "promoted" across an in-place
  // re-run (keepPromoted), so it no longer risks losing that status.
  const isDoneRunnable = typeof initialStatus === "string"
    && ["full_done", "upgrade_done", "quick_done", "promoted"].includes(initialStatus)
  // Re-validate (fresh version) is available whenever a report actually
  // exists — finished, promoted, or partially run. Keyed on "has completed
  // sections" rather than a status string so promoted ideas are covered.
  const hasReport = completed > 0

  const phaseGroups = new Map<number, SectionSummary[]>()
  for (const s of renderList) {
    const p = sectionPhaseOf(s)
    if (!phaseGroups.has(p)) phaseGroups.set(p, [])
    phaseGroups.get(p)!.push(s)
  }
  const sortedPhaseKeys = Array.from(phaseGroups.keys()).sort((a, b) => a - b)
  let tileIndex = 0

  const title = rawInput.length > 72 ? rawInput.slice(0, 72) + "…" : rawInput

  return (
    <IdeaContentShell
      header={
        <>
          {/* Left: idea title */}
          <p style={{
            fontSize: 13, fontWeight: 600, color: "var(--fg)",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            flex: 1, minWidth: 0,
          }}>
            {title}
          </p>

          {/* Right: action buttons */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {reportVersions && reportVersions.length > 1 && (
              <VersionSwitcher
                ideaId={ideaId}
                versions={reportVersions}
                viewingVersionId={viewingVersionId ?? null}
              />
            )}
            {onAskAI && (
              <TopBarButton onClick={onAskAI}>
                <Sparkles style={{ width: 12, height: 12 }} />
                Ask AI
              </TopBarButton>
            )}
            {onEditInputs && !running && hasReport && !viewingVersionId && (
              <TopBarButton onClick={onEditInputs}>
                <Pencil style={{ width: 12, height: 12 }} />
                Edit inputs
              </TopBarButton>
            )}
            {onShareOpen && (
              <TopBarButton onClick={onShareOpen}>
                <Share2 style={{ width: 12, height: 12 }} />
                Share
              </TopBarButton>
            )}
            {onPdfExport && (
              <TopBarButton onClick={onPdfExport}>
                <Download style={{ width: 12, height: 12 }} />
                PDF
              </TopBarButton>
            )}
          </div>
        </>
      }
    >
      {/* Read-only banner when viewing a past report version. */}
      {viewingVersionId && (
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: 12, flexWrap: "wrap",
          fontSize: 12, fontWeight: 600, color: "#b45309",
          background: "rgba(251,191,36,0.10)", border: "1px solid rgba(251,191,36,0.35)",
          borderRadius: 10, padding: "8px 12px", marginBottom: 12,
        }}>
          <span>
            Viewing {viewingVersionLabel ?? "an earlier version"} — read-only historical snapshot.
          </span>
          <Link href={`/app/ideas/${ideaId}`} style={{ color: ACCENT, textDecoration: "underline", whiteSpace: "nowrap" }}>
            Back to current version
          </Link>
        </div>
      )}

      {/* ── Verdict hero (dashboard top: verdict, status + primary actions —
             incl. Continue when paused — sit ABOVE the idea text so the most
             important action is never buried below the fold) ── */}
      <VerdictHeroV2
        status={initialStatus}
        verdict={initialVerdict}
        verdictScore={verdictScore}
        verdictBlurb={verdictBlurb}
        ideaId={ideaId}
        promotedAt={promotedAt}
        promotedProjectId={promotedProjectId}
        sectionsCompleted={completed}
        sectionsTotal={renderList.length}
        sectionsFailed={failedKeys.length}
        paused={paused}
        onRunClick={onRun}
        onPdfClick={onPdfExport}
        onShareClick={onShareOpen}
        onResumeClick={onResume}
        onPauseClick={onPause}
        onRetryClick={onRetryFailed}
      />

      {/* ── Edited-inputs prompt, PROMINENT at the top so the cheap targeted
             re-run is the obvious choice right where the founder just edited
             (not buried below 30 sections). ── */}
{unrunKeys.length > 0 && !running && !viewingVersionId && (onRunUnrun || onReValidate) && (
        <UnrunActionsBar
          unrunCount={unrunKeys.length}
          onRunUnrun={isDoneRunnable ? onRunUnrun : undefined}
          onReValidate={onReValidate}
          reValidating={reValidating}
        />
      )}

            {staleKeys.length > 0 && !running && !viewingVersionId && ((onReRunStale && isDoneRunnable) || onReValidate) && (
        <StaleActionsBar
          staleCount={staleKeys.length}
          canReRun={!!onReRunStale && isDoneRunnable}
          onReRunStale={onReRunStale}
          onReValidate={onReValidate}
          reValidating={reValidating}
          prominent
        />
      )}

      {/* ── Your idea card (now below the dashboard header) ── */}
      <div style={{
        backgroundColor: "var(--card)",
        border: "1px solid var(--border)",
        borderLeft: `3px solid ${ACCENT}`,
        borderRadius: 12,
        padding: "16px 20px",
      }}>
        <div style={{
          fontSize: 10, fontWeight: 700, textTransform: "uppercase",
          letterSpacing: "0.12em", color: ACCENT, marginBottom: 6,
        }}>
          Your idea
        </div>
        <p style={{ fontSize: 14, color: "var(--fg)", lineHeight: 1.65, margin: 0 }}>
          {rawInput}
        </p>
      </div>

      {/* ── Section nav ── */}
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>

        {/* Header + progress */}
        <div style={{
          display: "flex", alignItems: "flex-end", justifyContent: "space-between",
          gap: 16, paddingBottom: 14, borderBottom: "1px solid var(--border)",
        }}>
          <div>
            <div style={{
              fontSize: 10, fontWeight: 700, textTransform: "uppercase",
              letterSpacing: "0.12em", color: "var(--muted-fg)", marginBottom: 4,
            }}>
              Section by section
            </div>
            <h2 style={{
              fontSize: 19, fontWeight: 700, color: "var(--fg)",
              letterSpacing: "-0.01em", margin: 0,
            }}>
              Full validation report
            </h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, paddingBottom: 4 }}>
            <div style={{
              width: 88, height: 4, backgroundColor: "var(--border)",
              borderRadius: 99, overflow: "hidden",
            }}>
              <div style={{
                height: "100%", width: `${pct}%`,
                backgroundColor: pct === 100 ? "#22c55e" : ACCENT,
                borderRadius: 99, transition: "width 0.5s ease",
              }} />
            </div>
            <span style={{
              fontSize: 11, fontWeight: 700, color: "var(--muted-fg)",
              fontVariantNumeric: "tabular-nums",
            }}>
              {completed}/{renderList.length}
            </span>
          </div>
        </div>

        {/* Phase groups */}
        {sortedPhaseKeys.map((phase) => {
          const phaseSections = phaseGroups.get(phase)!
          const phaseCompleted = phaseSections.filter((s) => s.status === "complete").length

          return (
            <div key={phase}>
              {/* Phase divider */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                <div style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  backgroundColor: `${ACCENT}12`,
                  border: `1px solid ${ACCENT}30`,
                  borderRadius: 99, padding: "4px 12px", flexShrink: 0,
                }}>
                  <span style={{ width: 5, height: 5, borderRadius: "50%", backgroundColor: ACCENT, flexShrink: 0 }} />
                  <span style={{
                    fontSize: 10, fontWeight: 800, textTransform: "uppercase",
                    letterSpacing: "0.12em", color: ACCENT,
                  }}>
                    Phase {phase}
                  </span>
                  <span style={{
                    fontSize: 10, fontWeight: 600, textTransform: "uppercase",
                    letterSpacing: "0.08em", color: "var(--fg)", opacity: 0.65,
                  }}>
                    {PHASE_LABEL[phase] ?? "Other"}
                  </span>
                </div>
                <div style={{ flex: 1, height: 1, backgroundColor: "var(--border)" }} />
                <span style={{
                  fontSize: 10, fontWeight: 700, color: "var(--muted-fg)",
                  backgroundColor: "var(--muted)", border: "1px solid var(--border)",
                  borderRadius: 99, padding: "3px 9px", flexShrink: 0,
                  fontVariantNumeric: "tabular-nums",
                }}>
                  {phaseCompleted}/{phaseSections.length}
                </span>
              </div>

              {/* 2-col tile grid */}
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {phaseSections.map((s) => {
                  const idx = tileIndex++
                  return (
                    <SectionTile
                      key={s.sectionKey}
                      ideaId={ideaId}
                      sectionKey={s.sectionKey}
                      status={s.status}
                      title={SECTION_TITLE[s.sectionKey] ?? s.sectionKey}
                      qualityScore={s.qualityScore}
                      delay={idx}
                      stale={s.stale}
                    />
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {/* ── Stale-sections re-run banner ──
          Shown when an intake edit changed inputs some completed sections
          depend on. This is the affordance the "edit founder info → re-run"
          flow was missing: re-run just the affected sections, or re-validate
          the whole idea as a fresh version. */}
      {/* Same prompt, repeated at the bottom of a long report so it's reachable
          without scrolling back to the top. */}
      {staleKeys.length > 0 && !running && !viewingVersionId && ((onReRunStale && isDoneRunnable) || onReValidate) && (
        <StaleActionsBar
          staleCount={staleKeys.length}
          canReRun={!!onReRunStale && isDoneRunnable}
          onReRunStale={onReRunStale}
          onReValidate={onReValidate}
          reValidating={reValidating}
        />
      )}

      {/* ── Persistent re-validate affordance (discoverability) ──
          Even with nothing flagged stale, a founder who changed their thinking
          needs an obvious way to regenerate. Kept subtle so it doesn't compete
          with the report. Hidden while running or when the stale banner above
          is already offering it. */}
      {onReValidate && !running && hasReport && staleKeys.length === 0 && (
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: 12, padding: "12px 18px", flexWrap: "wrap",
          backgroundColor: "var(--muted, rgba(0,0,0,0.02))",
          border: "1px solid var(--border, rgba(0,0,0,0.08))",
          borderRadius: 10,
        }}>
          <span style={{ fontSize: 12.5, color: "var(--muted-fg, #6b7280)", lineHeight: 1.5 }}>
            Changed the idea or your inputs since this ran? Create a fresh version — the original stays saved for comparison.
          </span>
          <button
            onClick={onReValidate}
            disabled={reValidating}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0,
              fontSize: 12, fontWeight: 600, padding: "6px 14px", borderRadius: 99,
              border: `1px solid ${ACCENT}`, backgroundColor: "transparent",
              color: ACCENT, cursor: reValidating ? "default" : "pointer", opacity: reValidating ? 0.6 : 1,
            }}
          >
            <RefreshCcw style={{ width: 12, height: 12 }} />
            {reValidating ? "Creating new version…" : "Re-validate (new version)"}
          </button>
        </div>
      )}

      {/* ── Failed-sections retry banner ── */}
      {failedKeys.length > 0 && !running && onRetryFailed && (
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: 12, padding: "14px 18px",
          backgroundColor: "rgba(239,68,68,0.05)",
          border: "1px solid rgba(239,68,68,0.22)",
          borderRadius: 10,
        }}>
          <span style={{ fontSize: 13, color: "#dc2626", fontWeight: 500 }}>
            {failedKeys.length} section{failedKeys.length !== 1 ? "s" : ""} failed — retry with one click.
          </span>
          <button
            onClick={onRetryFailed}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontSize: 12, fontWeight: 600, padding: "5px 12px", borderRadius: 99,
              border: "1px solid rgba(239,68,68,0.38)",
              backgroundColor: "transparent", color: "#dc2626", cursor: "pointer",
            }}
          >
            <RefreshCcw style={{ width: 12, height: 12 }} />
            Retry all failed
          </button>
        </div>
      )}
    </IdeaContentShell>
  )
}
