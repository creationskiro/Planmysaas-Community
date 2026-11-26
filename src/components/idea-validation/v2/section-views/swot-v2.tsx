"use client"

import { motion } from "motion/react"
import {
  AlertOctagon, ArrowUpRight, Compass, Sparkles, Swords, Target, TrendingUp,
  XOctagon, Zap, ZapOff,
} from "lucide-react"
import type { SwotContent } from "@/lib/idea-validation/sections/swot"
import { renderMd } from "../md"

/**
 * SWOT — premium magazine view.
 *
 * Layout:
 *  1. Strategic position pill + narrative.
 *  2. Classic 2×2 SWOT grid (responsive, stacks on mobile). Each
 *     quadrant has its tone, icon, and weighted items (weight pip
 *     shows minor/moderate/major).
 *  3. Strategic moves: S×O Leverage (green) + W×T Mitigate (red).
 */

interface Props { content: unknown }

const POSITION: Record<string, { text: string; tone: string }> = {
  strong:    { text: "Strong position",    tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  balanced:  { text: "Balanced position",  tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  stretched: { text: "Stretched position", tone: "border-orange-500/30 bg-orange-500/[0.06] text-orange-700" },
  fragile:   { text: "Fragile position",   tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
}

const WEIGHT_DOTS: Record<string, number> = { minor: 1, moderate: 2, major: 3 }

const QUADRANTS = [
  { key: "strengths" as const,     title: "Strengths",     Icon: Zap,         tone: "border-emerald-500/30 bg-emerald-500/[0.05]", chip: "text-emerald-700" },
  { key: "weaknesses" as const,    title: "Weaknesses",    Icon: ZapOff,      tone: "border-red-500/30 bg-red-500/[0.05]",         chip: "text-red-700" },
  { key: "opportunities" as const, title: "Opportunities", Icon: ArrowUpRight,tone: "border-sky-500/30 bg-sky-500/[0.05]",         chip: "text-sky-700" },
  { key: "threats" as const,       title: "Threats",       Icon: AlertOctagon,tone: "border-amber-500/30 bg-amber-500/[0.05]",     chip: "text-amber-700" },
]

export function SwotV2({ content }: Props) {
  const c = content as SwotContent | null
  if (!c) return null

  const pos = POSITION[c.swotPosition] ?? POSITION.balanced

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Position + narrative */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`rounded-lg border px-5 py-4 ${pos.tone}`}
      >
        <div className="flex items-start gap-2">
          <Compass className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] opacity-80">
              {pos.text}
            </div>
            <p className="mt-0.5 text-[13.5px] leading-relaxed">
              {renderMd(c.strategicNarrative)}
            </p>
          </div>
        </div>
      </motion.div>

      {/* 2 · 2×2 SWOT grid */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {QUADRANTS.map((q, i) => {
          const items = c[q.key]
          const Icon = q.Icon
          return (
            <motion.div
              key={q.key}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: i * 0.06 }}
              className={`rounded-lg border ${q.tone} p-4`}
            >
              <div className={`mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] ${q.chip}`}>
                <Icon className="h-3 w-3" />
                {q.title} · {items.length}
              </div>
              <ul className="space-y-2">
                {items.map((it, k) => (
                  <li key={k} className="rounded-md border border-border/40 bg-background/30 p-2">
                    <div className="flex items-start gap-1.5">
                      <span className="mt-0.5 flex-shrink-0 text-[9px] tabular-nums opacity-60" title={`Weight: ${it.weight}`}>
                        {"●".repeat(WEIGHT_DOTS[it.weight] ?? 2)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold leading-relaxed text-foreground">
                          {it.headline}
                        </p>
                        <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground line-clamp-2">
                          {renderMd(it.detail)}
                        </p>
                        {it.source && (
                          <p className="mt-0.5 text-[10px] italic text-muted-foreground/70">
                            Source · {it.source}
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
                {items.length === 0 && (
                  <li className="text-[11px] italic text-muted-foreground/60">
                    None surfaced.
                  </li>
                )}
              </ul>
            </motion.div>
          )
        })}
      </div>

      {/* 3 · Strategic moves */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.05] p-4">
          <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-emerald-700">
            <Target className="h-3 w-3" />
            Leverage move · bet on this
          </div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">
            {renderMd(c.leverageMove)}
          </p>
          <p className="mt-1 text-[10px] italic text-muted-foreground">
            Strength × Opportunity
          </p>
        </div>
        <div className="rounded-lg border border-red-500/30 bg-red-500/[0.05] p-4">
          <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-red-700">
            <Swords className="h-3 w-3" />
            Mitigate first · defuse before scaling
          </div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">
            {renderMd(c.mitigateFirst)}
          </p>
          <p className="mt-1 text-[10px] italic text-muted-foreground">
            Weakness × Threat
          </p>
        </div>
      </div>
    </div>
  )
}
