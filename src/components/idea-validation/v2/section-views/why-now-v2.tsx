"use client"

import { motion } from "motion/react"
import {
  AlertTriangle, Calendar, ChevronRight, Coins, Cpu, DollarSign, Megaphone, Network,
  ShieldCheck, Sparkles, TrendingDown, Users,
} from "lucide-react"
import type { WhyNowContent } from "@/lib/idea-validation/sections/why-now"
import { renderMd } from "../md"

/**
 * Why Now — premium magazine view.
 *
 * Layout:
 *  1. Thesis strip (tone-coded by thesisStrength: strong/moderate/thin)
 *  2. Enabling-shifts vertical timeline — each shift is a connected card
 *     with category icon, date pill, "unlocks" implication strip, and
 *     evidence excerpt. Connector line gives the temporal sequence
 *     feel even when shifts are simultaneous.
 *  3. Two-side comparison: "Why not earlier" vs "Why harder later" —
 *     mirrored cards forcing the founder to see both walls.
 *  4. Race-condition risk: "What if competitors get there first" callout.
 */

interface Props { content: unknown }

const STRENGTH: Record<string, { text: string; tone: string }> = {
  strong:   { text: "Strong thesis",   tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  moderate: { text: "Moderate thesis", tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  thin:     { text: "Thin thesis",     tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
}

const CATEGORY: Record<string, { label: string; Icon: React.ElementType; tone: string }> = {
  "tech-cost":       { label: "Tech cost",       Icon: Coins,       tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30" },
  "tech-capability": { label: "Tech capability", Icon: Cpu,         tone: "text-sky-600 bg-sky-500/[0.08] border-sky-500/30" },
  "regulatory":      { label: "Regulatory",      Icon: ShieldCheck, tone: "text-violet-600 bg-violet-500/[0.08] border-violet-500/30" },
  "behaviour":       { label: "Behaviour",       Icon: Users,       tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30" },
  "distribution":    { label: "Distribution",    Icon: Network,     tone: "text-orange-600 bg-orange-500/[0.08] border-orange-500/30" },
  "funding":         { label: "Funding",         Icon: DollarSign,  tone: "text-rose-600 bg-rose-500/[0.08] border-rose-500/30" },
}

export function WhyNowV2({ content }: Props) {
  const c = content as WhyNowContent | null
  if (!c) return null

  const strength = STRENGTH[c.thesisStrength] ?? STRENGTH.moderate

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Thesis */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`rounded-lg border px-5 py-4 ${strength.tone}`}
      >
        <div className="mb-1.5 flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5" />
          <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] opacity-80">
            {strength.text}
          </span>
        </div>
        <p className="text-[13.5px] font-medium leading-relaxed text-foreground">
          {renderMd(c.thesis)}
        </p>
      </motion.div>

      {/* 2 · Enabling shifts timeline */}
      {c.enablingShifts.length > 0 && (
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
              Enabling shifts · {c.enablingShifts.length}
            </span>
          </div>
          <div className="relative">
            {/* connector */}
            <span
              aria-hidden
              className="absolute left-[18px] top-2 bottom-2 w-px bg-gradient-to-b from-primary/40 via-primary/20 to-transparent"
            />
            <ul className="space-y-3">
              {c.enablingShifts.map((s, i) => {
                const cat = CATEGORY[s.category] ?? CATEGORY["tech-capability"]
                const CatIcon = cat.Icon
                return (
                  <motion.li
                    key={i}
                    initial={{ opacity: 0, x: -4 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.35, delay: i * 0.07 }}
                    className="relative pl-12"
                  >
                    {/* node */}
                    <div
                      className={`absolute left-0 top-0 flex h-9 w-9 items-center justify-center rounded-full border ${cat.tone}`}
                    >
                      <CatIcon className="h-4 w-4" />
                    </div>
                    {/* card */}
                    <div className="rounded-lg border border-border/70 bg-card/60 p-4">
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] ${cat.tone}`}>
                          {cat.label}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-muted-foreground">
                          <Calendar className="h-2.5 w-2.5" />
                          {s.approxDate}
                        </span>
                      </div>
                      <p className="text-[13px] font-semibold leading-relaxed text-foreground">
                        {s.shift}
                      </p>
                      {s.evidence && (
                        <p className="mt-1.5 text-[11.5px] italic leading-relaxed text-muted-foreground line-clamp-2">
                          &ldquo;{renderMd(s.evidence)}&rdquo;
                        </p>
                      )}
                      <div className="mt-2 flex items-start gap-1.5 rounded-md border border-primary/20 bg-primary/[0.05] p-2">
                        <ChevronRight className="mt-0.5 h-3 w-3 flex-shrink-0 text-primary" />
                        <p className="text-[13px] leading-relaxed text-foreground/85">
                          <span className="font-semibold text-primary/90">Unlocks: </span>
                          {renderMd(s.unlocks)}
                        </p>
                      </div>
                    </div>
                  </motion.li>
                )
              })}
            </ul>
          </div>
        </div>
      )}

      {/* 3 · Two-side comparison */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-lg border border-border/70 bg-card/60 p-4">
          <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <TrendingDown className="h-2.5 w-2.5" />
            Why not 2 years ago
          </div>
          <p className="text-[13px] leading-relaxed text-foreground/85">
            {renderMd(c.whyNotEarlier)}
          </p>
        </div>
        <div className="rounded-lg border border-border/70 bg-card/60 p-4">
          <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <Megaphone className="h-2.5 w-2.5" />
            Why harder in 2 years
          </div>
          <p className="text-[13px] leading-relaxed text-foreground/85">
            {renderMd(c.whyHarderLater)}
          </p>
        </div>
      </div>

      {/* 4 · Race condition */}
      {c.alreadyHappeningRisk && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/[0.05] p-3">
          <div className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-amber-700">
            <AlertTriangle className="h-3 w-3" />
            Race condition &mdash; what if you wait
          </div>
          <p className="text-[13px] leading-relaxed text-amber-900/85">
            {renderMd(c.alreadyHappeningRisk)}
          </p>
        </div>
      )}
    </div>
  )
}
