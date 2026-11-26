"use client"

import { motion } from "motion/react"
import { Flame, Heart, Quote, Sparkles, Zap } from "lucide-react"
import type { RoastContent } from "@/lib/idea-validation/sections/roast"
import { renderMd } from "../md"

/**
 * Roast — premium magazine view.
 *
 * The Roast is intentionally "honest > polite". UI matches that energy:
 *   1. Flame-tinted thesis card (the one-line roast).
 *   2. Main roast text — large, narrative-friendly, italic.
 *   3. Brutal points list — severity-coded dots, cited-section
 *      breadcrumb when present.
 *   4. Kind alternative — emerald counterpoint card framing the "yes
 *      but here's a version that could work" angle.
 */

interface Props { content: unknown }

const SEVERITY_DOT: Record<string, string> = {
  minor:    "bg-amber-500",
  moderate: "bg-orange-600",
  major:    "bg-red-600",
}

const SEVERITY_CHIP: Record<string, string> = {
  minor:    "text-amber-700 bg-amber-500/[0.08] border-amber-500/30",
  moderate: "text-orange-700 bg-orange-500/[0.08] border-orange-500/30",
  major:    "text-red-700 bg-red-500/[0.08] border-red-500/30",
}

export function RoastV2({ content }: Props) {
  const c = content as RoastContent | null
  if (!c) return null

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · One-line thesis */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-lg border border-red-500/30 bg-red-500/[0.05] px-5 py-4"
      >
        <div className="flex items-start gap-2">
          <Flame className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-600" />
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-red-700/80">
              The roast · one-line thesis
            </div>
            <p className="mt-0.5 text-[15px] font-semibold leading-tight text-foreground">
              {renderMd(c.oneLineThesis)}
            </p>
          </div>
        </div>
      </motion.div>

      {/* 2 · Main roast text */}
      <div className="rounded-lg border border-border/70 bg-card/40 p-4">
        <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
          <Quote className="h-3 w-3" />
          Honest read
        </div>
        <p className="text-[13.5px] italic leading-relaxed text-foreground/90 whitespace-pre-line">
          {renderMd(c.text)}
        </p>
      </div>

      {/* 3 · Brutal points */}
      {c.brutalPoints.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Zap className="h-3 w-3" />
            Brutal points · {c.brutalPoints.length}
          </div>
          <div className="space-y-2">
            {c.brutalPoints.map((bp, i) => {
              const dot = SEVERITY_DOT[bp.severity] ?? SEVERITY_DOT.moderate
              const chip = SEVERITY_CHIP[bp.severity] ?? SEVERITY_CHIP.moderate
              return (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.3, delay: i * 0.05 }}
                  className="rounded-lg border border-border/70 bg-card/60 p-4"
                >
                  <div className="flex items-start gap-2">
                    <span className={`mt-1 inline-block h-2 w-2 flex-shrink-0 rounded-full ${dot}`} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="mb-0.5 flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center rounded-full border px-1.5 py-0 text-[9.5px] font-bold uppercase tracking-[0.06em] ${chip}`}>
                          {bp.severity}
                        </span>
                        {bp.citedSection && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-border bg-muted/40 px-1.5 py-0 text-[10px] uppercase tracking-[0.06em] text-foreground/65">
                            From · {bp.citedSection}
                          </span>
                        )}
                      </div>
                      <p className="text-[13.5px] leading-relaxed text-foreground/85">
                        {renderMd(bp.point)}
                      </p>
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </div>
        </div>
      )}

      {/* 4 · Kind alternative */}
      {c.kindAlternative && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.05] p-4">
          <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-emerald-700">
            <Heart className="h-3 w-3" />
            The kind version · how to make it work
          </div>
          <p className="text-[13px] leading-relaxed text-foreground/85">
            {renderMd(c.kindAlternative)}
          </p>
        </div>
      )}
    </div>
  )
}
