"use client"

import { motion } from "motion/react"
import {
  AlertTriangle, ArrowRight, ChevronRight, Compass, Flame, Lightbulb, RefreshCcw,
  Sparkles, Star, Target, Trophy, Zap,
} from "lucide-react"
import type { UpgradeVerdictContent } from "@/lib/idea-validation/sections/upgrade-verdict"
import { renderMd } from "../md"

/**
 * Upgrade Verdict — premium magazine view.
 *
 * Layout:
 *  1. Verdict hero — verdict pill + score gauge + confidence + blurb.
 *  2. Top-3 v2 priorities (emerald) + Top-3 risks (red) split.
 *  3. Conditional branch — based on verdict, render the matching
 *     follow-up section (major upgrade first milestone OR incremental
 *     quick wins OR pivot thesis OR maintain minimum keep-alive).
 *  4. Recommended next action — brand-orange CTA strip.
 */

interface Props { content: unknown }

const VERDICT: Record<string, { text: string; hex: string; tone: string; Icon: React.ElementType }> = {
  MAJOR_UPGRADE: { text: "Major Upgrade", hex: "#16a34a", tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700", Icon: Trophy },
  INCREMENTAL:   { text: "Incremental",   hex: "#0ea5e9", tone: "border-sky-500/30 bg-sky-500/[0.06] text-sky-700",            Icon: Zap },
  PIVOT:         { text: "Pivot",         hex: "#f59e0b", tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700",      Icon: RefreshCcw },
  MAINTAIN:      { text: "Maintain",      hex: "#64748b", tone: "border-slate-500/30 bg-slate-500/[0.06] text-slate-700",      Icon: Compass },
}

const CONFIDENCE: Record<string, { text: string; tone: string }> = {
  high:   { text: "High confidence",   tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30" },
  medium: { text: "Medium confidence", tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30" },
  low:    { text: "Low confidence",    tone: "text-red-600 bg-red-500/[0.08] border-red-500/30" },
}

export function UpgradeVerdictV2({ content }: Props) {
  const c = content as UpgradeVerdictContent | null
  if (!c) return null

  const v = VERDICT[c.verdict] ?? VERDICT.INCREMENTAL
  const VIcon = v.Icon
  const conf = CONFIDENCE[c.confidence] ?? CONFIDENCE.medium
  const topThreeRisks      = c.topThreeRisks      ?? []
  const topThreeV2Priorities = c.topThreeV2Priorities ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Verdict hero */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`rounded-lg border px-5 py-4 ${v.tone}`}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[110px_1fr] sm:items-center">
          <div className="relative inline-flex h-[110px] w-[110px] flex-shrink-0 items-center justify-center">
            <svg width={110} height={110} viewBox="0 0 110 110" className="-rotate-90">
              <circle cx="55" cy="55" r="44" fill="none" stroke="currentColor" strokeOpacity={0.12} strokeWidth={9} />
              <motion.circle
                cx="55" cy="55" r="44"
                fill="none"
                stroke={v.hex}
                strokeWidth={9}
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 44}
                initial={{ strokeDashoffset: 2 * Math.PI * 44 }}
                animate={{ strokeDashoffset: 2 * Math.PI * 44 - (c.score / 100) * 2 * Math.PI * 44 }}
                transition={{ duration: 1.0, ease: [0.16, 1, 0.3, 1] }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[26px] font-bold tabular-nums leading-none tracking-tight" style={{ color: v.hex }}>
                {c.score}
              </span>
              <span className="text-[9.5px] font-medium opacity-70">/ 100</span>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <VIcon className="h-4 w-4" />
              <span className="text-[18px] font-bold leading-tight">
                {v.text}
              </span>
            </div>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-foreground/85">
              {c.blurb}
            </p>
            <div className="mt-2">
              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${conf.tone}`}>
                {conf.text}
              </span>
            </div>
          </div>
        </div>
      </motion.div>

      {/* 2 · Priorities + Risks split */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {topThreeV2Priorities.length > 0 && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.05] p-4">
            <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-emerald-700">
              <Star className="h-3 w-3" />
              Top {topThreeV2Priorities.length} v2 priorities
            </div>
            <ol className="space-y-1">
              {topThreeV2Priorities.map((p, i) => (
                <li key={i} className="flex items-start gap-1.5 text-[13px] leading-relaxed text-foreground/85">
                  <span className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border border-emerald-500/35 bg-background/40 text-[9px] font-bold tabular-nums text-emerald-700">
                    {i + 1}
                  </span>
                  {p}
                </li>
              ))}
            </ol>
          </div>
        )}
        {topThreeRisks.length > 0 && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/[0.05] p-4">
            <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-red-700">
              <AlertTriangle className="h-3 w-3" />
              Top {topThreeRisks.length} risks
            </div>
            <ol className="space-y-1">
              {topThreeRisks.map((r, i) => (
                <li key={i} className="flex items-start gap-1.5 text-[13px] leading-relaxed text-foreground/85">
                  <span className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border border-red-500/35 bg-background/40 text-[9px] font-bold tabular-nums text-red-700">
                    {i + 1}
                  </span>
                  {r}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

      {/* 3 · Conditional branch — based on verdict */}
      {c.verdict === "MAJOR_UPGRADE" && c.ifMajorUpgrade_firstMilestone && (
        <BranchCard
          Icon={Trophy}
          tone="emerald"
          label="If Major Upgrade · first milestone"
          body={c.ifMajorUpgrade_firstMilestone}
        />
      )}
      {c.verdict === "INCREMENTAL" && c.ifIncremental_specificQuickWins && c.ifIncremental_specificQuickWins.length > 0 && (
        <BranchCard
          Icon={Zap}
          tone="sky"
          label="If Incremental · specific quick wins"
          listBody={c.ifIncremental_specificQuickWins}
        />
      )}
      {c.verdict === "PIVOT" && c.ifPivot_pivotThesis && (
        <BranchCard
          Icon={RefreshCcw}
          tone="amber"
          label="If Pivot · pivot thesis"
          body={c.ifPivot_pivotThesis}
        />
      )}
      {c.verdict === "MAINTAIN" && c.ifMaintain_minimumKeepAlive && (
        <BranchCard
          Icon={Compass}
          tone="slate"
          label="If Maintain · minimum keep-alive"
          body={c.ifMaintain_minimumKeepAlive}
        />
      )}

      {/* 4 · Next action */}
      {c.recommendedNextActionThisWeek && (
        <div className="rounded-lg border border-primary/30 bg-primary/[0.08] p-4">
          <div className="flex items-start gap-2">
            <Target className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
            <div>
              <div className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-primary">
                Next action · this week
              </div>
              <p className="mt-0.5 text-[14px] font-semibold leading-relaxed text-foreground">
                {c.recommendedNextActionThisWeek}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── helpers ──────────────────────────────────────────────────────────

const BRANCH_TONE: Record<string, { border: string; bg: string; chip: string }> = {
  emerald: { border: "border-emerald-500/30", bg: "bg-emerald-500/[0.05]", chip: "text-emerald-700" },
  sky:     { border: "border-sky-500/30",     bg: "bg-sky-500/[0.05]",     chip: "text-sky-700" },
  amber:   { border: "border-amber-500/30",   bg: "bg-amber-500/[0.05]",   chip: "text-amber-700" },
  slate:   { border: "border-slate-500/30",   bg: "bg-slate-500/[0.05]",   chip: "text-slate-700" },
}

function BranchCard({
  Icon, tone, label, body, listBody,
}: {
  Icon: React.ElementType
  tone: "emerald" | "sky" | "amber" | "slate"
  label: string
  body?: string
  listBody?: string[]
}) {
  const css = BRANCH_TONE[tone]
  return (
    <div className={`rounded-lg border ${css.border} ${css.bg} p-4`}>
      <div className={`mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] ${css.chip}`}>
        <Icon className="h-3 w-3" />
        {label}
      </div>
      {body && (
        <p className="text-[13.5px] leading-relaxed text-foreground/85">
          {body}
        </p>
      )}
      {listBody && (
        <ul className="space-y-0.5">
          {listBody.map((s, i) => (
            <li key={i} className="flex items-start gap-1.5 text-[13px] leading-relaxed text-foreground/85">
              <ChevronRight className="mt-0.5 h-3 w-3 flex-shrink-0 opacity-70" />
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
