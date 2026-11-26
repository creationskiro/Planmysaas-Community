"use client"

import { motion } from "motion/react"
import {
  PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer,
} from "recharts"
import {
  AlertCircle, ChevronRight, ShieldAlert, Sparkles, Target, TrendingUp, Trophy, Zap,
} from "lucide-react"
import type { PmfScoreContent } from "@/lib/idea-validation/sections/pmf-score"
import { renderMd } from "../md"

/**
 * PMF Score — premium magazine view.
 *
 * Visual hierarchy:
 *  1. Composite gauge — big number + tone-coded band (strong/moderate/
 *     weak/concerning).
 *  2. Radar — 5 dimensions on a single chart so the founder sees the
 *     shape at a glance.
 *  3. Weakest link ↔ Strongest pillar mirror cards.
 *  4. Per-dimension breakdown (collapsed by default) — band + score +
 *     reasoning + raisers (concrete actions to lift the score).
 *  5. Takeaway strip at the bottom + weighting note.
 */

interface Props { content: unknown }

const BAND: Record<string, { text: string; tone: string; hex: string }> = {
  strong:     { text: "Strong",     tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700", hex: "#16a34a" },
  moderate:   { text: "Moderate",   tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700",      hex: "#f59e0b" },
  weak:       { text: "Weak",       tone: "border-orange-500/30 bg-orange-500/[0.06] text-orange-700",   hex: "#ea580c" },
  concerning: { text: "Concerning", tone: "border-red-500/30 bg-red-500/[0.06] text-red-700",            hex: "#dc2626" },
}

const DIMENSIONS = [
  { key: "problemClarity",          label: "Problem clarity" },
  { key: "marketPull",              label: "Market pull" },
  { key: "personaSpecificity",      label: "Persona specificity" },
  { key: "founderFit",              label: "Founder fit" },
  { key: "solutionDifferentiation", label: "Solution differentiation" },
] as const

export function PmfScoreV2({ content }: Props) {
  const c = content as PmfScoreContent | null
  if (!c) return null

  const compBand = BAND[c.compositeBand] ?? BAND.moderate
  const radarData = DIMENSIONS.map((d) => {
    const dim = (c as unknown as Record<string, { score: number }>)[d.key]
    return { dimension: d.label, value: dim?.score ?? 0 }
  })

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Composite gauge */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`rounded-lg border p-4 ${compBand.tone}`}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[120px_1fr] sm:items-center">
          <div className="relative inline-flex h-[120px] w-[120px] flex-shrink-0 items-center justify-center">
            <svg width={120} height={120} viewBox="0 0 120 120" className="-rotate-90">
              <circle cx="60" cy="60" r="48" fill="none" stroke="currentColor" strokeOpacity={0.12} strokeWidth={10} />
              <motion.circle
                cx="60" cy="60" r="48"
                fill="none"
                stroke={compBand.hex}
                strokeWidth={10}
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 48}
                initial={{ strokeDashoffset: 2 * Math.PI * 48 }}
                animate={{ strokeDashoffset: 2 * Math.PI * 48 - ((c.compositeScore / 100) * 2 * Math.PI * 48) }}
                transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[34px] font-bold tabular-nums leading-none tracking-tight" style={{ color: compBand.hex }}>
                {c.compositeScore}
              </span>
              <span className="text-[10px] font-medium tabular-nums opacity-70">/ 100</span>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] opacity-80">
              PMF Readiness · composite
            </div>
            <h4 className="mt-0.5 text-[22px] font-bold leading-tight">
              {compBand.text}
            </h4>
            {c.takeaway && (
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-foreground/85">
                {renderMd(c.takeaway)}
              </p>
            )}
          </div>
        </div>
      </motion.div>

      {/* 2 · Radar */}
      <div className="overflow-hidden rounded-lg border border-border/60 bg-background/40 p-3">
        <div className="mb-1 px-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
          Dimensions · shape at a glance
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <RadarChart data={radarData} outerRadius="78%">
            <PolarGrid stroke="rgba(120,120,130,0.16)" />
            <PolarAngleAxis dataKey="dimension" tick={{ fontSize: 10.5, fontWeight: 600, fill: "var(--muted-fg)" }} />
            <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 9, fill: "var(--muted-fg)" }} />
            <Radar
              dataKey="value"
              stroke={compBand.hex}
              fill={compBand.hex}
              fillOpacity={0.18}
              strokeWidth={1.5}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>

      {/* 3 · Weakest ↔ Strongest */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.05] p-4">
          <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-amber-700">
            <ShieldAlert className="h-3 w-3" />
            Weakest · fix this first
          </div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">
            {renderMd(c.weakestLink)}
          </p>
        </div>
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.05] p-4">
          <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-emerald-700">
            <Trophy className="h-3 w-3" />
            Strongest · lead with this
          </div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">
            {renderMd(c.strongestPillar)}
          </p>
        </div>
      </div>

      {/* 4 · Per-dimension breakdown */}
      <div>
        <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
          Per-dimension breakdown
        </div>
        <div className="space-y-2">
          {DIMENSIONS.map((d) => {
            const dim = (c as unknown as Record<string, { score: number; band: string; reasoning: string; raisers: string[] }>)[d.key]
            if (!dim) return null
            const band = BAND[dim.band] ?? BAND.moderate
            return (
              <div key={d.key} className="rounded-lg border border-border/70 bg-card/40 p-4">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="text-[13.5px] font-semibold text-foreground">
                    {d.label}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${band.tone}`}>
                      {band.text}
                    </span>
                    <span className="text-[14px] font-bold tabular-nums" style={{ color: band.hex }}>
                      {dim.score}
                    </span>
                  </div>
                </div>
                {/* score bar */}
                <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-muted/60">
                  <motion.div
                    className="h-full"
                    style={{ backgroundColor: band.hex }}
                    initial={{ width: 0 }}
                    animate={{ width: `${dim.score}%` }}
                    transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
                {dim.reasoning && (
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    {renderMd(dim.reasoning)}
                  </p>
                )}
                {dim.raisers.length > 0 && (
                  <div className="mt-2">
                    <div className="mb-0.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.1em] text-primary">
                      <Zap className="h-2.5 w-2.5" />
                      Raise this score · do these
                    </div>
                    <ul className="space-y-0.5">
                      {dim.raisers.slice(0, 3).map((r, k) => (
                        <li key={k} className="flex items-start gap-1 text-[13px] leading-relaxed text-foreground/80">
                          <ChevronRight className="mt-0.5 h-2.5 w-2.5 flex-shrink-0 text-primary/70" />
                          {r}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* 5 · Weighting */}
      {c.weighting && (
        <p className="rounded-md border border-border/60 bg-muted/30 px-3 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground/75">Weighting: </span>
          {renderMd(c.weighting)}
        </p>
      )}
    </div>
  )
}
