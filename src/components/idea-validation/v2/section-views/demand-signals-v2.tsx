"use client"

import { motion } from "motion/react"
import {
  AlertCircle, Magnet, MinusCircle, Search, ShoppingBag, TrendingDown, TrendingUp, Waves,
} from "lucide-react"
import type { DemandSignalsContent } from "@/lib/idea-validation/sections/demand-signals"
import { renderMd } from "../md"

/**
 * Demand Signals — premium magazine view.
 *
 * Layout:
 *  1. Composite signal — big tone-coded callout (pulling / stirring /
 *     absent) with the count of underlying signals.
 *  2. Signals grid — each signal as a card with source + metric + trend
 *     icon + window + interpretation + strength chip.
 *  3. Synthesis narrative (if present).
 *  4. "Where demand shops" chip row — channels where the target
 *     audience is already looking.
 *  5. "What's missing" callout — honesty about gaps in the signal.
 */

interface Props { content: unknown }

const COMPOSITE: Record<string, {
  text: string
  long: string
  Icon: React.ElementType
  tone: string
}> = {
  pulling:  {
    text: "Pulling",
    long: "Real demand actively pulling — people are already searching, asking, complaining.",
    Icon: Magnet,
    tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700",
  },
  stirring: {
    text: "Stirring",
    long: "Some demand surfacing — early signals worth tracking but not yet a tailwind.",
    Icon: Waves,
    tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700",
  },
  absent:   {
    text: "Absent",
    long: "No clear demand signal — you'd be creating the category, not riding it.",
    Icon: AlertCircle,
    tone: "border-red-500/30 bg-red-500/[0.06] text-red-700",
  },
}

const TREND_ICON: Record<string, { Icon: React.ElementType; tone: string }> = {
  growing:   { Icon: TrendingUp,   tone: "text-emerald-600" },
  flat:      { Icon: MinusCircle,  tone: "text-amber-600" },
  declining: { Icon: TrendingDown, tone: "text-red-600" },
}

const STRENGTH: Record<string, string> = {
  strong:   "border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-700",
  moderate: "border-amber-500/30 bg-amber-500/[0.08] text-amber-700",
  weak:     "border-slate-500/30 bg-slate-500/[0.08] text-slate-600",
}

export function DemandSignalsV2({ content }: Props) {
  const c = content as DemandSignalsContent | null
  if (!c) return null

  const comp = COMPOSITE[c.composite] ?? COMPOSITE.stirring
  const CompIcon = comp.Icon

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Composite */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`rounded-lg border px-5 py-4 ${comp.tone}`}
      >
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-current/30 bg-background/30">
            <CompIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] opacity-80">
                Composite signal
              </span>
              <span className="text-[10.5px] opacity-50">·</span>
              <span className="text-[10.5px] font-bold uppercase tracking-[0.12em]">
                {c.signals.length} signal{c.signals.length !== 1 ? "s" : ""}
              </span>
            </div>
            <div className="mt-0.5 text-[16px] font-bold leading-tight">
              {comp.text}
            </div>
            <p className="mt-0.5 text-[13px] leading-relaxed opacity-85">
              {comp.long}
            </p>
          </div>
        </div>
      </motion.div>

      {/* 2 · Signals grid */}
      {c.signals.length > 0 && (
        <div>
          <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Signals
          </div>
          <div className="space-y-2.5">
            {c.signals.map((s, i) => {
              const tr = TREND_ICON[s.trend] ?? TREND_ICON.flat
              const TrIcon = tr.Icon
              return (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, delay: i * 0.05 }}
                  className="rounded-lg border border-border/70 bg-card/60 p-4"
                >
                  <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10.5px] font-semibold text-foreground/85">
                      {s.source}
                    </span>
                    <span className="text-[10.5px] text-muted-foreground opacity-50">·</span>
                    <span className="inline-flex items-center gap-0.5 text-[10.5px] text-muted-foreground">
                      {s.window}
                    </span>
                    <span className={`ml-auto inline-flex items-center gap-1 rounded-full border px-1.5 py-0 text-[9.5px] font-bold uppercase tracking-[0.06em] ${STRENGTH[s.strength] ?? STRENGTH.moderate}`}>
                      {s.strength}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <TrIcon className={`h-3.5 w-3.5 flex-shrink-0 ${tr.tone}`} />
                    <span className="text-[13px] font-semibold leading-relaxed text-foreground">
                      {s.metric}
                    </span>
                  </div>
                  {s.evidence && (
                    <p className="mt-1.5 text-[11.5px] italic leading-relaxed text-muted-foreground line-clamp-2">
                      “{s.evidence}”
                    </p>
                  )}
                  {s.interpretation && (
                    <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/80">
                      <span className="font-semibold text-foreground/90">Read: </span>
                      {renderMd(s.interpretation)}
                    </p>
                  )}
                </motion.div>
              )
            })}
          </div>
        </div>
      )}

      {/* 3 · Synthesis */}
      {c.narrative && (
        <div className="rounded-lg border border-border/70 bg-card/40 p-4">
          <div className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Synthesis
          </div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">
            {renderMd(c.narrative)}
          </p>
        </div>
      )}

      {/* 4 · Where demand shops */}
      {c.whereDemandShops.length > 0 && (
        <div>
          <div className="mb-1.5 flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <ShoppingBag className="h-3 w-3" />
            Where demand shops · {c.whereDemandShops.length} channel{c.whereDemandShops.length !== 1 ? "s" : ""}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {c.whereDemandShops.map((ch, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/80"
              >
                <Search className="h-2.5 w-2.5 text-muted-foreground" />
                {ch}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 5 · What's missing */}
      {c.missingDemand && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/[0.05] p-3">
          <div className="mb-0.5 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-amber-700">
            <AlertCircle className="h-2.5 w-2.5" />
            Honest gap · what we couldn&apos;t find
          </div>
          <p className="text-[13px] leading-relaxed text-amber-900/85">
            {renderMd(c.missingDemand)}
          </p>
        </div>
      )}

      {/* No signals at all */}
      {c.signals.length === 0 && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/30 bg-red-500/[0.05] px-3 py-2 text-[12px] text-red-700">
          <AlertCircle className="h-3.5 w-3.5" />
          No demand signals surfaced — interview prospects + validate with a paid landing before building.
        </div>
      )}
    </div>
  )
}
