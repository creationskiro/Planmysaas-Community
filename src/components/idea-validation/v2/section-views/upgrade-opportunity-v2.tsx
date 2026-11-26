"use client"

import { motion } from "motion/react"
import {
  AlertTriangle, ArrowUp, Check, Clock, Compass, Sparkles, Target, X, Zap,
} from "lucide-react"
import type { UpgradeOpportunityContent } from "@/lib/idea-validation/sections/upgrade-opportunity"
import { renderMd } from "../md"
import { SvgScatter } from "./_svg-scatter"

/**
 * Upgrade Opportunity — premium magazine view.
 *
 * Layout:
 *  1. Narrative + Goal-alignment gauge (0-100).
 *  2. Effort × Impact scatter — classic 2×2 with reference areas
 *     coloured per bucket (Quick wins · Big bets · Fast follows ·
 *     Speculative). Each opp = one bubble.
 *  3. Top-3 ranked callout (brand-orange).
 *  4. Opportunity cards (sorted by bucket priority) with effort/impact
 *     pills, days estimate, why-now line, proof-required callout.
 *  5. Do-not-pursue list (red, with reasons).
 */

interface Props { content: unknown }

const BUCKET_META: Record<string, { text: string; tone: string; hex: string }> = {
  "quick-win":        { text: "Quick win",        tone: "text-emerald-700 bg-emerald-500/[0.08] border-emerald-500/30", hex: "#10b981" },
  "big-bet":          { text: "Big bet",          tone: "text-violet-700 bg-violet-500/[0.08] border-violet-500/30",    hex: "#8b5cf6" },
  "fast-follow":      { text: "Fast follow",      tone: "text-sky-700 bg-sky-500/[0.08] border-sky-500/30",              hex: "#0ea5e9" },
  "speculative":      { text: "Speculative",      tone: "text-amber-700 bg-amber-500/[0.08] border-amber-500/30",        hex: "#f59e0b" },
  "do-not-pursue":    { text: "Do not pursue",    tone: "text-red-700 bg-red-500/[0.08] border-red-500/30",              hex: "#dc2626" },
}

const SIZE: Record<string, number> = {
  small: 1, medium: 2, large: 3, "extra-large": 4, transformative: 4,
}

function bucketRank(b: string) {
  return b === "quick-win" ? 0
       : b === "big-bet" ? 1
       : b === "fast-follow" ? 2
       : b === "speculative" ? 3
       : 4
}

export function UpgradeOpportunityV2({ content }: Props) {
  const c = content as UpgradeOpportunityContent | null
  if (!c) return null

  const opportunities = c.opportunities ?? []
  const rankedTopThree = c.rankedTopThree ?? []
  const doNotPursue = c.doNotPursue ?? []

  const scatterData = opportunities.map((o) => ({
    title:  o.title,
    bucket: o.bucket,
    hex:    BUCKET_META[o.bucket]?.hex ?? "#64748b",
    x:      SIZE[o.effort] ?? 2,
    y:      SIZE[o.impact] ?? 2,
  }))

  const sorted = [...opportunities].sort((a, b) => bucketRank(a.bucket) - bucketRank(b.bucket))

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Narrative + alignment */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_120px] sm:items-center">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-primary">
              Opportunity narrative
            </div>
            <p className="mt-1 text-[13.5px] leading-relaxed text-foreground/85">
              {c.opportunityNarrative}
            </p>
            {c.goalAlignmentReasoning && (
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                <span className="font-semibold text-foreground/75">Goal alignment: </span>
                {c.goalAlignmentReasoning}
              </p>
            )}
          </div>
          {/* alignment gauge */}
          <div className="relative inline-flex h-[110px] w-[110px] flex-shrink-0 items-center justify-center">
            <svg width={110} height={110} viewBox="0 0 110 110" className="-rotate-90">
              <circle cx="55" cy="55" r="44" fill="none" stroke="currentColor" strokeOpacity={0.12} strokeWidth={9} />
              <motion.circle
                cx="55" cy="55" r="44"
                fill="none"
                stroke="var(--accent)"
                strokeWidth={9}
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 44}
                initial={{ strokeDashoffset: 2 * Math.PI * 44 }}
                animate={{ strokeDashoffset: 2 * Math.PI * 44 - (c.goalAlignmentScore / 100) * 2 * Math.PI * 44 }}
                transition={{ duration: 1.0, ease: [0.16, 1, 0.3, 1] }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[24px] font-bold tabular-nums leading-none tracking-tight text-primary">
                {c.goalAlignmentScore}
              </span>
              <span className="text-[9px] font-medium opacity-70">goal align</span>
            </div>
          </div>
        </div>
      </motion.div>

      {/* 2 · Effort × Impact scatter */}
      {scatterData.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border/60 bg-background/40 p-3">
          <div className="mb-1 px-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Effort × Impact · top-left = quick wins
          </div>
          <SvgScatter
            points={scatterData.map((d) => ({ x: d.x, y: d.y, color: d.hex, label: `${d.title} · ${BUCKET_META[d.bucket]?.text ?? d.bucket}` }))}
            xDomain={[0.5, 4.5]}
            yDomain={[0.5, 4.5]}
            xTicks={[{ value: 1, label: "S" }, { value: 2, label: "M" }, { value: 3, label: "L" }, { value: 4, label: "XL" }]}
            yTicks={[{ value: 1, label: "S" }, { value: 2, label: "M" }, { value: 3, label: "L" }, { value: 4, label: "XL" }]}
            xLabel="Effort →"
            yLabel="Impact ↑"
            quadrants={["rgba(16,185,129,0.07)", "rgba(139,92,246,0.07)", "rgba(14,165,233,0.06)", "rgba(245,158,11,0.06)"]}
            height={240}
          />
        </div>
      )}

      {/* 3 · Top 3 ranked */}
      {rankedTopThree.length > 0 && (
        <div className="rounded-md border border-primary/30 bg-primary/[0.06] p-4">
          <div className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-primary">
            <Target className="h-3 w-3" />
            Ranked top {rankedTopThree.length} · do these first
          </div>
          <ol className="space-y-1">
            {rankedTopThree.map((t, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[13.5px] leading-relaxed text-foreground/85">
                <span className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border border-primary/35 bg-background/40 text-[9px] font-bold tabular-nums text-primary">
                  {i + 1}
                </span>
                {t}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* 4 · Opportunity cards */}
      {sorted.length > 0 && (
        <div>
          <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            All opportunities · {sorted.length}
          </div>
          <div className="space-y-2">
            {sorted.slice(0, 8).map((o, i) => {
              const m = BUCKET_META[o.bucket] ?? BUCKET_META["speculative"]
              return (
                <motion.div
                  key={o.title + i}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: i * 0.04 }}
                  className="rounded-lg border border-border/70 bg-card/60 p-4"
                >
                  <div className="mb-1 flex flex-wrap items-start gap-1.5">
                    <h4 className="min-w-0 flex-1 text-[13px] font-semibold leading-tight text-foreground">
                      {o.title}
                    </h4>
                    <span className={`inline-flex flex-shrink-0 items-center rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em] ${m.tone}`}>
                      {m.text}
                    </span>
                  </div>
                  <div className="mb-1.5 flex flex-wrap gap-1 text-[10.5px]">
                    <span className="rounded-full border border-border bg-muted/40 px-1.5 py-0 text-foreground/70">
                      {o.category}
                    </span>
                    <span className="rounded-full border border-border bg-muted/40 px-1.5 py-0 text-foreground/70">
                      Effort · {o.effort}
                    </span>
                    <span className="rounded-full border border-border bg-muted/40 px-1.5 py-0 text-foreground/70">
                      Impact · {o.impact}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-border bg-muted/40 px-1.5 py-0 text-foreground/70">
                      <Clock className="h-2.5 w-2.5" />
                      {o.effortDays}d
                    </span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-foreground/85">
                    {o.thesis}
                  </p>
                  {o.whyNow && (
                    <p className="mt-1 text-[11px] italic leading-relaxed text-muted-foreground">
                      <span className="font-semibold text-foreground/75">Why now: </span>
                      {o.whyNow}
                    </p>
                  )}
                  {o.proofRequired && (
                    <div className="mt-2 rounded-md border border-sky-500/25 bg-sky-500/[0.05] p-3">
                      <div className="mb-0.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.1em] text-sky-700">
                        <Check className="h-2.5 w-2.5" />
                        Proof required
                      </div>
                      <p className="text-[12.5px] leading-relaxed text-foreground/80">
                        {o.proofRequired}
                      </p>
                    </div>
                  )}
                </motion.div>
              )
            })}
          </div>
        </div>
      )}

      {/* 5 · Do not pursue */}
      {doNotPursue.length > 0 && (
        <div className="rounded-md border border-red-500/25 bg-red-500/[0.04] p-4">
          <div className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-red-700">
            <X className="h-3 w-3" />
            Do not pursue
          </div>
          <ul className="space-y-1.5">
            {doNotPursue.map((d, i) => (
              <li key={i} className="text-[13px] leading-relaxed">
                <span className="font-semibold text-red-800">{d.title}</span>
                {d.reason && <span className="text-red-900/75"> · {d.reason}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
