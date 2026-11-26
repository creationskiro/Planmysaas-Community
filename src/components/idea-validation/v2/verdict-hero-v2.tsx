"use client"

import { motion } from "motion/react"
import Link from "next/link"
import {
  Sparkles, ArrowRight, Share2, Download, GitBranch, RefreshCcw,
  CheckCircle2, AlertTriangle, ShieldAlert, XCircle, Loader2, Pause, Shield, Lock,
} from "lucide-react"
import { ScoreRing, type RingTone } from "./score-ring"
import type { AnyVerdict, IdeaStatus } from "@/lib/idea-validation/types"
import { BUILD_UNLOCK_RATIO } from "@/lib/idea-validation/build-unlock"

/**
 * VerdictHeroV2 — the big, share-friendly verdict card at the top of
 * the Magazine layout. Premium quality bar: matches the admin panel
 * design language (deep card surface + brand-orange accents +
 * glassmorphism + smooth motion).
 *
 * Responsive: 2-column on ≥md (ScoreRing left + content right),
 * stacks vertically on phones.
 *
 * States it handles:
 *   · Pre-run         → "Ready to validate" CTA pulse
 *   · Running         → animated shimmer + "Generating section X of Y"
 *   · Done            → verdict + score + blurb + action buttons
 *   · Paused (creds)  → "paused" badge + Top up CTA
 *   · Done + promoted → "Promoted to project" pill linking to project
 */

interface VerdictHeroV2Props {
  status:          IdeaStatus
  verdict:         AnyVerdict | null
  verdictScore:    number | null
  verdictBlurb:    string | null
  ideaId:          string
  promotedAt:      string | null
  promotedProjectId: string | null
  /** sectionsCompleted / sectionsTotal for live progress. */
  sectionsCompleted: number
  sectionsTotal:     number
  /** Count of failed sections. Drives the "validation incomplete" state
   *  shown when the orchestrator landed on _done but couldn't compute
   *  a final verdict because the synthesis chain failed mid-pipeline. */
  sectionsFailed?:   number
  /** true when orchestrator paused mid-run for insufficient credits. */
  paused: boolean
  /** Click handlers wired by the parent shell. */
  onRunClick?:    () => void
  onPdfClick?:    () => void
  onShareClick?:  () => void
  onResumeClick?: () => void
  /** User-initiated pause — stops orchestrator at next section boundary.
   *  Already-charged credits for in-flight section are NOT refunded; future
   *  sections stay un-charged until Resume. */
  onPauseClick?:  () => void
  /** Retry every failed section in one shot — used by the "Validation
   *  needs a retry" prominent CTA. Same backend op as the top-nav pill
   *  (POST /run-v2 with retryFailed: true). */
  onRetryClick?:  () => void
}

const VERDICT_LABEL: Record<string, { text: string; tone: RingTone; Icon: React.ElementType }> = {
  BUILD_NOW:        { text: "Build Now",       tone: "build",      Icon: CheckCircle2 },
  BUILD_WITH_PIVOT: { text: "Build with Pivot",tone: "pivot",      Icon: AlertTriangle },
  RECONSIDER:       { text: "Reconsider",      tone: "reconsider", Icon: ShieldAlert },
  DO_NOT_BUILD:     { text: "Do Not Build",    tone: "dont",       Icon: XCircle },
  MAJOR_UPGRADE:    { text: "Major Upgrade",   tone: "build",      Icon: CheckCircle2 },
  INCREMENTAL:      { text: "Incremental",     tone: "pivot",      Icon: AlertTriangle },
  PIVOT:            { text: "Pivot",           tone: "pivot",      Icon: AlertTriangle },
  MAINTAIN:         { text: "Maintain",        tone: "reconsider", Icon: ShieldAlert },
}

export function VerdictHeroV2({
  status,
  verdict,
  verdictScore,
  verdictBlurb,
  ideaId,
  promotedAt,
  promotedProjectId,
  sectionsCompleted,
  sectionsTotal,
  sectionsFailed = 0,
  paused,
  onRunClick,
  onPdfClick,
  onShareClick,
  onResumeClick,
  onPauseClick,
  onRetryClick,
}: VerdictHeroV2Props) {
  const isPreRun  = status === "draft" || status === "intake_complete"
  const isRunning =
    status === "quick_running" || status === "full_running" || status === "upgrade_running"
  const isDone =
    status === "quick_done" || status === "full_done" || status === "upgrade_done" || status === "promoted"

  // "Incomplete" — orchestrator's loop finished but a verdict couldn't
  // be synthesised because the section(s) that produce the verdict
  // failed. Treated as a distinct state from "Done with verdict" so
  // the UI surfaces a clear retry CTA instead of pretending it's
  // finished.
  const isIncomplete = isDone && verdict == null && sectionsFailed > 0

  const v = verdict ? VERDICT_LABEL[verdict] : null
  const tone: RingTone = v?.tone ?? "neutral"
  const Icon = v?.Icon ?? Sparkles

  const progressPct = sectionsTotal > 0 ? Math.round((sectionsCompleted / sectionsTotal) * 100) : 0

  // Build unlocks at 50%+ of the report — the founder can start building the
  // moment there's enough signal, without waiting for the full run or a final
  // verdict. BUILD_UNLOCK_RATIO is shared with the build page and promote API.
  const canBuild =
    !promotedAt &&
    sectionsTotal > 0 &&
    sectionsCompleted >= Math.ceil(sectionsTotal * BUILD_UNLOCK_RATIO)

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="relative overflow-hidden rounded-2xl border border-border bg-card"
      style={{
        // Premium gradient halo behind the card content. Hardcoded
        // brand orange channels (not hex) so it composes correctly
        // through the alpha layers.
        backgroundImage:
          "radial-gradient(120% 80% at 0% 0%, rgba(255,122,0,0.10) 0%, transparent 55%), radial-gradient(80% 60% at 100% 100%, rgba(255,122,0,0.06) 0%, transparent 50%)",
      }}
    >
      {/* Top accent stripe — verdict-toned, full-bleed. Amber for the
          incomplete state so it reads as a warning, not a half-done
          progress bar. */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{
          background: isIncomplete
            ? "linear-gradient(90deg, transparent, #f59e0b, transparent)"
            : tone === "neutral"
            ? "linear-gradient(90deg, transparent, var(--accent), transparent)"
            : `linear-gradient(90deg, transparent, ${
                tone === "build" ? "#16a34a" :
                tone === "pivot" ? "#f59e0b" :
                tone === "reconsider" ? "#ea580c" : "#dc2626"
              }, transparent)`,
        }}
      />

      {/* Layout dial:
          · score available  → 2-col with big animated ring on the left
          · no score (pre-run / running / incomplete) → SINGLE column.
            No empty ring outline, no orphan icon-in-a-circle. The hero
            is a clean stack: pill → headline → paragraph → CTAs. A
            small brand-orange Sparkles sits next to the pill as a
            decorative accent, not a load-bearing centerpiece. */}
      {(() => {
        const showsBigRing = isDone && verdictScore != null
        return (
      <div
        className={
          showsBigRing
            ? "grid grid-cols-1 gap-8 p-6 md:grid-cols-[200px_1fr] md:items-center md:p-10"
            : "p-6 md:p-9"
        }
      >
        {/* LEFT — Score ring (only when there's a real score). */}
        {showsBigRing && (
          <div className="flex items-center justify-center md:justify-start">
            <ScoreRing
              score={verdictScore}
              tone={tone}
              size={176}
              stroke={14}
              label={v?.text?.toUpperCase()}
              showSuffix
            />
          </div>
        )}

        {/* RIGHT — content (or full-width content in single-col mode) */}
        <div className="flex flex-col gap-4">
          {/* badge row */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] ${
                isIncomplete
                  ? "border-amber-500/30 bg-amber-500/[0.08] text-amber-700"
                  : "border-primary/30 bg-primary/[0.08] text-primary"
              }`}
            >
              {isIncomplete ? <AlertTriangle className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
              {isPreRun       && "Ready to validate"}
              {isRunning      && "Validation in progress"}
              {isIncomplete   && `Validation incomplete · ${sectionsFailed} failed`}
              {isDone && !isIncomplete && "Validation complete"}
            </span>
            {paused && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/[0.08] px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-amber-600">
                Paused
              </span>
            )}
            {promotedAt && promotedProjectId && (
              <Link
                href={`/app/projects/${promotedProjectId}/overview`}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/[0.08] px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-emerald-600 hover:bg-emerald-500/[0.14]"
              >
                <GitBranch className="h-3 w-3" />
                Promoted to project
              </Link>
            )}
          </div>

          {/* headline */}
          <div>
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-foreground md:text-4xl">
              {isPreRun  && "Ready when you are"}
              {isRunning && `Generating · ${sectionsCompleted} of ${sectionsTotal} sections`}
              {isDone && v && (
                <span className="inline-flex items-center gap-3">
                  <Icon className="h-7 w-7" style={{ color: getToneColor(tone) }} />
                  {v.text}
                </span>
              )}
              {isIncomplete && "Validation needs a retry"}
              {isDone && !v && !isIncomplete && "Validation complete"}
            </h1>

            {/* live progress bar (running) */}
            {isRunning && (
              <div className="mt-3">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <motion.div
                    className="h-full"
                    style={{ backgroundColor: "var(--accent)" }}
                    initial={{ width: 0 }}
                    animate={{ width: `${progressPct}%` }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                  />
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" style={{ color: "var(--accent)" }} />
                  <span>~{Math.max(1, Math.round((sectionsTotal - sectionsCompleted) * 0.7))} min remaining</span>
                </div>
                {/* Background-safe reassurance — tells the founder they can
                    close the tab and come back, no work lost. Critical for
                    a 15-min run that no one wants to babysit. */}
                <div className="mt-2.5 flex items-start gap-1.5 rounded-md border border-emerald-500/20 bg-emerald-500/[0.04] px-2.5 py-1.5 text-[11px] leading-snug text-emerald-700">
                  <Shield className="mt-0.5 h-3 w-3 flex-shrink-0" />
                  <span>
                    This runs in the background. Safe to close the tab &mdash; come back to {" "}
                    <span className="font-semibold">/app/ideas</span> anytime to see progress.
                  </span>
                </div>
              </div>
            )}

            {/* verdict blurb (done with verdict) */}
            {isDone && verdictBlurb && !isIncomplete && (
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
                {verdictBlurb}
              </p>
            )}

            {/* incomplete explainer — single source of truth on what
                happened + what the founder should do next. */}
            {isIncomplete && (
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
                {sectionsCompleted} of {sectionsTotal} sections finished but {sectionsFailed} hit an error,
                so the final verdict could not be computed. One click retries every failed section
                without re-running anything that already worked. Most retries succeed on the first attempt.
              </p>
            )}

            {/* pre-run hint */}
            {isPreRun && (
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
                Run a full validation — {sectionsTotal} sections, 30–45 minutes, source-backed,
                with an honest verdict at the end.
              </p>
            )}
          </div>

          {/* CTA row */}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {/* Build this idea — unlocks at 50%+ of the report, across every
                state (running / incomplete / done). The founder decides the
                idea is worth building; the plan is grounded in whatever
                sections have completed so far (nothing is faked). Primary CTA. */}
            {canBuild && (
              <Link
                href={`/app/ideas/${ideaId}/build`}
                className="group inline-flex items-center gap-2 rounded-full border border-primary/50 bg-primary/[0.10] px-5 py-2.5 text-sm font-semibold text-primary transition hover:bg-primary/[0.18] hover:border-primary/70"
              >
                <Sparkles className="h-4 w-4" />
                Build this idea
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </Link>
            )}

            {/* Locked hint — so the founder knows Build EXISTS and exactly how
                close they are, instead of discovering the gate only on click. */}
            {!canBuild && sectionsTotal > 0 && (
              <div
                title={`Keep validating — "Build this idea" unlocks once ${Math.round(BUILD_UNLOCK_RATIO * 100)}% of the report is complete.`}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/40 px-4 py-2 text-[12.5px] font-medium text-muted-foreground"
              >
                <Lock className="h-3.5 w-3.5" />
                Build unlocks at {Math.round(BUILD_UNLOCK_RATIO * 100)}% — you&apos;re at {progressPct}%
              </div>
            )}

            {/* Pre-run run button — kept as a fallback for the rare case
                where the auto-start-from-intake flow didn't fire (e.g.
                user navigated here directly without going through intake,
                or the intake-side POST silently dropped). Premium outline. */}
            {isPreRun && onRunClick && (
              <button
                onClick={onRunClick}
                className="group inline-flex items-center gap-2 rounded-full border border-primary/40 bg-transparent px-5 py-2.5 text-sm font-semibold text-primary transition hover:bg-primary/[0.12] hover:border-primary/60"
              >
                <Sparkles className="h-4 w-4" />
                Run validation
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </button>
            )}

            {/* User-initiated pause — graceful stop at next section
                boundary. Already-running section finishes and gets saved;
                remaining sections stay pending. Resume picks up from there. */}
            {isRunning && onPauseClick && (
              <button
                onClick={onPauseClick}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-transparent px-4 py-2.5 text-sm font-medium text-foreground/75 transition hover:border-amber-500/40 hover:bg-amber-500/[0.06] hover:text-amber-700"
              >
                <Pause className="h-4 w-4" />
                Pause
              </button>
            )}

            {/* Incomplete state — the retry IS the primary action. Same
                premium outline pattern as a verdict's Build CTA so the
                visual weight matches. PDF + Share kept as secondary
                actions: the partial report is still valuable evidence
                and the founder shouldn't have to retry first to share
                what already works. */}
            {isIncomplete && (
              <>
                {onRetryClick && (
                  <button
                    onClick={onRetryClick}
                    className="group inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/[0.08] px-5 py-2.5 text-sm font-semibold text-amber-700 transition hover:bg-amber-500/[0.16] hover:border-amber-500/60"
                  >
                    <RefreshCcw className="h-4 w-4" />
                    Retry {sectionsFailed} failed section{sectionsFailed !== 1 ? "s" : ""}
                    <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                  </button>
                )}
                {onPdfClick && (
                  <button
                    onClick={onPdfClick}
                    className="inline-flex items-center gap-2 rounded-full border border-border bg-transparent px-4 py-2.5 text-sm font-medium text-foreground/80 transition hover:bg-muted"
                  >
                    <Download className="h-4 w-4" />
                    Export PDF
                  </button>
                )}
                {onShareClick && (
                  <button
                    onClick={onShareClick}
                    className="inline-flex items-center gap-2 rounded-full border border-border bg-transparent px-4 py-2.5 text-sm font-medium text-foreground/80 transition hover:bg-muted"
                  >
                    <Share2 className="h-4 w-4" />
                    Share
                  </button>
                )}
              </>
            )}

            {isDone && !isIncomplete && (
              <>
                {/* "Build this idea" now lives at the top of the CTA row via
                    `canBuild` (50%+ unlock), so it's not duplicated here. */}
                {onPdfClick && (
                  <button
                    onClick={onPdfClick}
                    className="inline-flex items-center gap-2 rounded-full border border-border bg-transparent px-4 py-2.5 text-sm font-medium text-foreground/80 transition hover:bg-muted"
                  >
                    <Download className="h-4 w-4" />
                    Export PDF
                  </button>
                )}
                {onShareClick && (
                  <button
                    onClick={onShareClick}
                    className="inline-flex items-center gap-2 rounded-full border border-border bg-transparent px-4 py-2.5 text-sm font-medium text-foreground/80 transition hover:bg-muted"
                  >
                    <Share2 className="h-4 w-4" />
                    Share
                  </button>
                )}
              </>
            )}

            {paused && onResumeClick && (
              <button
                onClick={onResumeClick}
                className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/[0.08] px-5 py-2.5 text-sm font-semibold text-amber-600 transition hover:bg-amber-500/[0.16]"
              >
                <RefreshCcw className="h-4 w-4" />
                Top up + Resume
              </button>
            )}
          </div>
        </div>
      </div>
      )})()}
    </motion.section>
  )
}

function getToneColor(tone: RingTone): string {
  return tone === "build" ? "#16a34a"
       : tone === "pivot" ? "#f59e0b"
       : tone === "reconsider" ? "#ea580c"
       : tone === "dont" ? "#dc2626"
       : "var(--accent)"
}
