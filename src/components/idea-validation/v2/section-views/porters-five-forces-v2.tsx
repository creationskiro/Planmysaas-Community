"use client"

import { motion } from "motion/react"
import {
  PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer,
} from "recharts"
import {
  ArrowDownRight, ArrowUpRight, ChevronRight, Compass, Crown, Hammer, Repeat, Sparkles, Users,
} from "lucide-react"
import type { PortersFiveForcesContent } from "@/lib/idea-validation/sections/porters-five-forces"
import { renderMd } from "../md"

/**
 * Porter's Five Forces — premium magazine view.
 *
 * Layout:
 *  1. Industry read pill (attractive/mixed/hostile) + composite
 *     score + takeaway.
 *  2. Radar chart visualising all 5 forces on a single pentagon.
 *     INVERTED — lower scores plotted at the EDGE so a green
 *     polygon = founder-friendly. (Recharts radar is "more = further",
 *     so we plot (10 - score) for the visual.)
 *  3. Per-force cards (5 of them): score (1-10), reasoning, signals
 *     chip row, founder lever blue callout.
 */

interface Props { content: unknown }

const READ: Record<string, { text: string; tone: string; hex: string }> = {
  attractive: { text: "Attractive industry",  tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700", hex: "#16a34a" },
  mixed:      { text: "Mixed industry",       tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700",      hex: "#f59e0b" },
  hostile:    { text: "Hostile industry",     tone: "border-red-500/30 bg-red-500/[0.06] text-red-700",            hex: "#dc2626" },
}

const FORCES = [
  { key: "rivalry" as const,          label: "Rivalry",            short: "Rivalry",          Icon: Crown },
  { key: "supplierPower" as const,    label: "Supplier power",     short: "Suppliers",        Icon: Hammer },
  { key: "buyerPower" as const,       label: "Buyer power",        short: "Buyers",           Icon: Users },
  { key: "substituteThreat" as const, label: "Substitute threat",  short: "Substitutes",      Icon: Repeat },
  { key: "newEntrantThreat" as const, label: "New-entrant threat", short: "New entrants",     Icon: ArrowDownRight },
]

function scoreTone(s: number) {
  return s <= 3 ? { hex: "#16a34a", chip: "text-emerald-700 bg-emerald-500/[0.08] border-emerald-500/30", label: "Low force" }
       : s <= 6 ? { hex: "#f59e0b", chip: "text-amber-700 bg-amber-500/[0.08] border-amber-500/30",       label: "Medium force" }
       :         { hex: "#dc2626", chip: "text-red-700 bg-red-500/[0.08] border-red-500/30",             label: "High force" }
}

export function PortersFiveForcesV2({ content }: Props) {
  const c = content as PortersFiveForcesContent | null
  if (!c) return null

  const read = READ[c.industryRead] ?? READ.mixed

  // Radar uses (10 - score) so attractive = bigger polygon → green
  // is naturally large, hostile = small polygon → small.
  // But that flips interpretation. Stick with raw score for honesty
  // — bigger = more force = more hostile. Just colour the polygon by
  // industry-read so the meaning lands.
  const radarData = FORCES.map((f) => {
    const force = (c as unknown as Record<string, { score: number }>)[f.key]
    return { force: f.short, value: force?.score ?? 0 }
  })

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Industry read */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`rounded-lg border px-5 py-4 ${read.tone}`}
      >
        <div className="flex items-start gap-2">
          <Compass className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] opacity-80">
                {read.text}
              </span>
              <span className="text-[10.5px] opacity-50">·</span>
              <span className="text-[10.5px] font-bold uppercase tracking-[0.12em]">
                Composite {c.compositeScore.toFixed(1)}/10
              </span>
            </div>
            <p className="mt-1 text-[13.5px] leading-relaxed">
              {renderMd(c.takeaway)}
            </p>
          </div>
        </div>
      </motion.div>

      {/* 2 · Radar */}
      <div className="overflow-hidden rounded-lg border border-border/60 bg-background/40 p-3">
        <div className="mb-1 px-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
          5-force pressure map · bigger = more hostile
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <RadarChart data={radarData} outerRadius="78%">
            <PolarGrid stroke="rgba(120,120,130,0.16)" />
            <PolarAngleAxis dataKey="force" tick={{ fontSize: 10.5, fontWeight: 600, fill: "var(--muted-fg)" }} />
            <PolarRadiusAxis angle={90} domain={[0, 10]} tick={{ fontSize: 9, fill: "var(--muted-fg)" }} />
            <Radar
              dataKey="value"
              stroke={read.hex}
              fill={read.hex}
              fillOpacity={0.18}
              strokeWidth={1.5}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>

      {/* 3 · Per-force cards */}
      <div className="space-y-2.5">
        {FORCES.map((f, i) => {
          const force = (c as unknown as Record<string, { score: number; reasoning: string; signals: string[]; founderLever: string }>)[f.key]
          if (!force) return null
          const tone = scoreTone(force.score)
          const Icon = f.Icon
          return (
            <motion.div
              key={f.key}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: i * 0.05 }}
              className="rounded-lg border border-border/70 bg-card/60 p-4"
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                  <h4 className="text-[13px] font-semibold text-foreground">
                    {f.label}
                  </h4>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em] ${tone.chip}`}>
                    {tone.label}
                  </span>
                  <span className="text-[14px] font-bold tabular-nums" style={{ color: tone.hex }}>
                    {force.score}
                  </span>
                </div>
              </div>
              {/* score bar */}
              <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-muted/60">
                <motion.div
                  className="h-full"
                  style={{ backgroundColor: tone.hex }}
                  initial={{ width: 0 }}
                  animate={{ width: `${(force.score / 10) * 100}%` }}
                  transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
              {force.reasoning && (
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  {renderMd(force.reasoning)}
                </p>
              )}
              {force.signals.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {force.signals.slice(0, 4).map((s, k) => (
                    <span key={k} className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10.5px] text-foreground/75">
                      {s}
                    </span>
                  ))}
                </div>
              )}
              {force.founderLever && (
                <div className="mt-2 rounded-md border border-primary/25 bg-primary/[0.05] p-3">
                  <div className="mb-0.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.1em] text-primary">
                    <Sparkles className="h-2.5 w-2.5" />
                    Founder lever
                  </div>
                  <p className="text-[13px] leading-relaxed text-foreground/85">
                    {renderMd(force.founderLever)}
                  </p>
                </div>
              )}
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}
