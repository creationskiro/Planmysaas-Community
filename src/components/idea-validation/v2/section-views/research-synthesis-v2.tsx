"use client"

import { motion } from "motion/react"
import { ArrowRight, CheckCircle2, ChevronRight, Compass, Lightbulb, Star, Target, Zap } from "lucide-react"
import type { ResearchSynthesisContent } from "@/lib/idea-validation/sections/research-synthesis"

interface Props { content: unknown }

const MARKET_TYPE_LABEL: Record<string, { text: string; tone: string }> = {
  "existing-market":          { text: "Existing market",           tone: "border-sky-500/30 bg-sky-500/[0.06] text-sky-700" },
  "resegmented-market":       { text: "Resegmented market",        tone: "border-violet-500/30 bg-violet-500/[0.06] text-violet-700" },
  "new-market":               { text: "New market",                tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  "clone-for-new-geography":  { text: "Geographic clone",          tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  "niche-down":               { text: "Niche down",                tone: "border-orange-500/30 bg-orange-500/[0.06] text-orange-700" },
}

const CONFIDENCE_TONE: Record<string, string> = {
  high:   "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30",
  medium: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30",
  low:    "text-red-600 bg-red-500/[0.08] border-red-500/30",
}

const PRIORITY_STYLE: Record<string, { dot: string; chip: string }> = {
  critical: { dot: "bg-red-600",    chip: "border-red-500/30 text-red-700 bg-red-500/[0.08]" },
  high:     { dot: "bg-orange-500", chip: "border-orange-500/30 text-orange-700 bg-orange-500/[0.08]" },
  medium:   { dot: "bg-amber-500",  chip: "border-amber-500/30 text-amber-700 bg-amber-500/[0.08]" },
  low:      { dot: "bg-slate-400",  chip: "border-slate-400/30 text-slate-600 bg-slate-400/[0.08]" },
}

const TIMEFRAME_LABEL: Record<string, string> = {
  "this-week": "This week",
  "30-days":   "30 days",
  quarter:     "Quarter",
  year:        "Year",
}

export function ResearchSynthesisV2({ content }: Props) {
  const c = content as ResearchSynthesisContent | null
  if (!c) return null

  const market = MARKET_TYPE_LABEL[c.marketType] ?? MARKET_TYPE_LABEL["existing-market"]
  const conf   = CONFIDENCE_TONE[c.confidence] ?? CONFIDENCE_TONE.medium
  const recs   = c.strategicRecommendations ?? []
  const tags   = c.marketTags ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* Market type + final takeaway */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-xl border border-primary/25 bg-primary/[0.05] px-5 py-4"
      >
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em] ${market.tone}`}>
            {market.text}
          </span>
          {tags.map((t, i) => (
            <span key={i} className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/65">{t}</span>
          ))}
        </div>
        <p className="text-[14px] font-semibold leading-relaxed text-foreground">{c.finalTakeaway}</p>
      </motion.div>

      {/* Key insight boxes */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {c.strongestOpportunity && (
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">
              <Star className="h-3.5 w-3.5" />
              Strongest opportunity
            </div>
            <p className="text-[13.5px] leading-relaxed text-foreground/85">{c.strongestOpportunity}</p>
          </div>
        )}
        {c.recommendedWedge && (
          <div className="rounded-lg border border-sky-500/25 bg-sky-500/[0.04] p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-sky-700">
              <Target className="h-3.5 w-3.5" />
              Recommended wedge
            </div>
            <p className="text-[13.5px] leading-relaxed text-foreground/85">{c.recommendedWedge}</p>
          </div>
        )}
        {c.primaryBuyer && (
          <div className="rounded-lg border border-violet-500/25 bg-violet-500/[0.04] p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-violet-700">
              <Compass className="h-3.5 w-3.5" />
              Primary buyer
            </div>
            <p className="text-[13.5px] leading-relaxed text-foreground/85">{c.primaryBuyer}</p>
          </div>
        )}
        {c.productDirection && (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.04] p-4">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-amber-700">
              <ArrowRight className="h-3.5 w-3.5" />
              Product direction
            </div>
            <p className="text-[13.5px] leading-relaxed text-foreground/85">{c.productDirection}</p>
          </div>
        )}
      </div>

      {/* Key recommendation */}
      {c.keyRecommendation && (
        <div className="rounded-xl border border-primary/35 bg-primary/[0.08] p-5">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-primary">
            <Lightbulb className="h-3.5 w-3.5" />
            Key recommendation
          </div>
          <p className="text-[14px] font-semibold leading-relaxed text-foreground">{c.keyRecommendation}</p>
        </div>
      )}

      {/* Strategic recommendations */}
      {recs.length > 0 && (
        <div>
          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Strategic actions · {recs.length}
          </div>
          <div className="space-y-3">
            {recs.map((r, i) => {
              const p = PRIORITY_STYLE[r.priority] ?? PRIORITY_STYLE.high
              return (
                <motion.div key={i}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="rounded-lg border border-border/70 bg-card/60 p-4"
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-foreground">{r.title}</span>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${p.chip}`}>
                      {r.priority}
                    </span>
                    <span className="ml-auto rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/65">
                      {TIMEFRAME_LABEL[r.timeframe] ?? r.timeframe}
                    </span>
                  </div>
                  <p className="text-[13.5px] leading-relaxed text-foreground/85">{r.rationale}</p>
                </motion.div>
              )
            })}
          </div>
        </div>
      )}

      {/* Confidence */}
      <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em] ${conf}`}>
        {c.confidence} confidence
      </span>
    </div>
  )
}
