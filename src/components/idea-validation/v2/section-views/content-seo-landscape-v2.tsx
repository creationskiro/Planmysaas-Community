"use client"

import { motion } from "motion/react"
import { BarChart2, ChevronRight, FileText, Search, TrendingUp } from "lucide-react"
import type { ContentSeoLandscapeContent } from "@/lib/idea-validation/sections/content-seo-landscape"
import { fmtNum } from "@/components/idea-validation/section-views/primitives"

interface Props { content: unknown }

const VIABILITY: Record<string, { text: string; tone: string }> = {
  primary:     { text: "Primary channel",    tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  secondary:   { text: "Secondary channel",  tone: "border-sky-500/30 bg-sky-500/[0.06] text-sky-700" },
  supporting:  { text: "Supporting channel", tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  "non-viable":{ text: "Non-viable",         tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
}

const INTENT_TONE: Record<string, string> = {
  informational: "border-sky-500/30 text-sky-700 bg-sky-500/[0.08]",
  navigational:  "border-violet-500/30 text-violet-700 bg-violet-500/[0.08]",
  commercial:    "border-amber-500/30 text-amber-700 bg-amber-500/[0.08]",
  transactional: "border-emerald-500/30 text-emerald-700 bg-emerald-500/[0.08]",
}

const TIMEFRAME_LABEL: Record<number, string> = {
  0: "Wk 1–2", 1: "Wk 1–2", 2: "Wk 3–4", 3: "Wk 3–4",
  4: "Wk 5–6", 5: "Wk 5–6", 6: "Wk 7–8", 7: "Wk 7–8",
  8: "Wk 9–10", 9: "Wk 9–10", 10: "Wk 11–12", 11: "Wk 11–12",
  12: "Wk 13", 13: "Wk 13",
}

export function ContentSeoLandscapeV2({ content }: Props) {
  const c = content as ContentSeoLandscapeContent | null
  if (!c) return null

  const viability = VIABILITY[c.seoViability] ?? VIABILITY.supporting
  const keywords   = c.keywords    ?? []
  const pillars    = c.pillars     ?? []
  const gaps       = c.contentGaps ?? []
  const plan90     = c.ninetyDayPlan ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* Viability verdict */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-xl border px-5 py-4 ${viability.tone}`}
      >
        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] opacity-70">SEO viability · {viability.text}</div>
        {c.seoViabilityRationale && <p className="text-[13.5px] leading-relaxed">{c.seoViabilityRationale}</p>}
      </motion.div>

      {/* Keywords */}
      {keywords.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <Search className="h-3.5 w-3.5" />
            Target keywords · {keywords.length}
          </div>
          <div className="space-y-2">
            {keywords.map((kw, i) => (
              <motion.div key={i}
                initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="rounded-lg border border-border/70 bg-card/60 p-4"
              >
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-semibold text-foreground">{kw.keyword}</span>
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${INTENT_TONE[kw.intent] ?? INTENT_TONE.informational}`}>
                    {kw.intent}
                  </span>
                </div>
                <div className="flex items-center gap-4 text-[12.5px] text-muted-foreground">
                  <span>Vol ~{fmtNum(kw.estMonthlyVolume)}/mo</span>
                  <span>Difficulty {kw.estDifficulty}/100</span>
                </div>
                {kw.rationale && <p className="mt-1.5 text-[12.5px] leading-relaxed text-foreground/75">{kw.rationale}</p>}
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Content pillars */}
      {pillars.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <BarChart2 className="h-3.5 w-3.5" />
            Content pillars · {pillars.length}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {pillars.map((p, i) => (
              <div key={i} className="rounded-lg border border-border/70 bg-card/60 p-4">
                <div className="mb-1 text-[13.5px] font-semibold text-foreground">{p.topic}</div>
                <div className="mb-1.5 text-[12px] text-muted-foreground">
                  Vol ~{fmtNum(p.estMonthlyVolume)}/mo · {p.clusterCount} cluster articles
                </div>
                {p.angle && <p className="text-[13px] leading-relaxed text-foreground/80">{p.angle}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Content gaps */}
      {gaps.length > 0 && (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.04] p-4">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-amber-700">
            <TrendingUp className="h-3.5 w-3.5" />
            Content gaps (competitors haven't covered)
          </div>
          <ul className="space-y-2">
            {gaps.map((g, i) => (
              <li key={i} className="flex items-start gap-2 text-[13.5px] leading-relaxed text-foreground/85">
                <ChevronRight className="mt-1 h-3.5 w-3.5 flex-shrink-0 text-amber-600/70" />
                {g}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 90-day plan */}
      {plan90.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <FileText className="h-3.5 w-3.5" />
            90-day content plan · {plan90.length} pieces
          </div>
          <div className="space-y-2">
            {plan90.map((item, i) => (
              <div key={i} className="flex items-start gap-3 rounded-md border border-border/60 bg-card/40 px-4 py-3">
                <span className="min-w-[52px] rounded-full border border-border bg-muted/40 px-2 py-0.5 text-center text-[10.5px] font-bold text-muted-foreground">
                  {TIMEFRAME_LABEL[item.week] ?? `Wk ${item.week}`}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-medium text-foreground">{item.piece}</div>
                  {item.targetKeyword && (
                    <div className="mt-0.5 text-[12px] text-muted-foreground">Target: {item.targetKeyword}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confidence disclaimer */}
      {c.disclaimer && (
        <p className="text-[12px] italic leading-relaxed text-muted-foreground">{c.disclaimer}</p>
      )}
    </div>
  )
}
