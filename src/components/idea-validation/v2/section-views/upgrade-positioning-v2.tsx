"use client"

import { motion } from "motion/react"
import { AlertTriangle, ChevronRight, Compass, Globe, TrendingUp, Zap } from "lucide-react"
import type { UpgradePositioningContent } from "@/lib/idea-validation/sections/upgrade-positioning"

interface Props { content: unknown }

const TAXONOMY_LABEL: Record<string, string> = {
  "vertical-saas":         "Vertical SaaS",
  "horizontal-feature":    "Horizontal feature play",
  "platform":              "Platform",
  "workflow-automation":   "Workflow automation",
  "ai-native":             "AI-native",
  "marketplace":           "Marketplace",
  "data-product":          "Data product",
  "infrastructure":        "Infrastructure",
  "developer-tool":        "Developer tool",
  "consumer-viral":        "Consumer viral",
  "prosumer":              "Prosumer",
  "enterprise-only":       "Enterprise-only",
  "smb-centric":           "SMB-centric",
}

const OVERLAP_TONE: Record<string, string> = {
  direct:   "border-red-500/30 text-red-700 bg-red-500/[0.08]",
  adjacent: "border-amber-500/30 text-amber-700 bg-amber-500/[0.08]",
  indirect: "border-slate-400/30 text-slate-600 bg-slate-400/[0.08]",
}

const V2FIT_TONE: Record<string, string> = {
  natural:        "border-emerald-500/30 text-emerald-700 bg-emerald-500/[0.08]",
  stretch:        "border-amber-500/30 text-amber-700 bg-amber-500/[0.08]",
  "off-strategy": "border-red-500/30 text-red-700 bg-red-500/[0.08]",
}

const RISK_LEVEL: Record<string, { tone: string; text: string }> = {
  low:          { tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700", text: "Low risk" },
  medium:       { tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700",     text: "Medium risk" },
  high:         { tone: "border-orange-500/30 bg-orange-500/[0.06] text-orange-700",  text: "High risk" },
  existential:  { tone: "border-red-500/30 bg-red-500/[0.06] text-red-700",           text: "Existential risk" },
}

export function UpgradePositioningV2({ content }: Props) {
  const c = content as UpgradePositioningContent | null
  if (!c) return null

  const risk      = RISK_LEVEL[c.positioningRisk?.level] ?? RISK_LEVEL.medium
  const direct    = c.directCompetitors    ?? []
  const adjacent  = c.adjacentThreats      ?? []
  const shifts    = c.marketShiftsSinceLaunch ?? []
  const whitespace = c.whitespaceOpportunities ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* Position summary */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-xl border border-primary/25 bg-primary/[0.05] px-5 py-4"
      >
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary/70">Position</span>
          {c.positionTaxonomy && (
            <span className="rounded-full border border-primary/30 bg-primary/[0.08] px-2.5 py-0.5 text-[11px] font-semibold text-primary">
              {TAXONOMY_LABEL[c.positionTaxonomy] ?? c.positionTaxonomy}
            </span>
          )}
        </div>
        <p className="text-[13.5px] leading-relaxed text-foreground/85">{c.positionSummary}</p>
      </motion.div>

      {/* Positioning risk */}
      {c.positioningRisk && (
        <div className={`rounded-lg border px-5 py-4 ${risk.tone}`}>
          <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] opacity-70">
            <AlertTriangle className="h-3.5 w-3.5" />
            Positioning risk · {risk.text}
          </div>
          <p className="text-[13.5px] leading-relaxed">{c.positioningRisk.reasoning}</p>
        </div>
      )}

      {/* Direct competitors */}
      {direct.length > 0 && (
        <div>
          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Direct competitors · {direct.length}
          </div>
          <div className="space-y-3">
            {direct.map((comp, i) => (
              <motion.div key={i}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="rounded-lg border border-border/70 bg-card/60 p-4"
              >
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-semibold text-foreground">{comp.name}</span>
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${OVERLAP_TONE[comp.overlap]}`}>
                    {comp.overlap}
                  </span>
                  {comp.pricingTier && (
                    <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/65">{comp.pricingTier}</span>
                  )}
                </div>
                <p className="text-[13px] leading-relaxed text-foreground/80">{comp.whyTheyMatter}</p>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Adjacent threats */}
      {adjacent.length > 0 && (
        <div>
          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Adjacent threats · {adjacent.length}
          </div>
          <div className="space-y-2">
            {adjacent.map((comp, i) => (
              <div key={i} className="rounded-lg border border-border/60 bg-card/40 p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-medium text-foreground">{comp.name}</span>
                  {comp.pricingTier && <span className="text-[12px] text-muted-foreground">{comp.pricingTier}</span>}
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/75">{comp.whyTheyMatter}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Market shifts */}
      {shifts.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <TrendingUp className="h-3.5 w-3.5" />
            Market shifts since you launched · {shifts.length}
          </div>
          <div className="space-y-3">
            {shifts.map((s, i) => (
              <div key={i} className="rounded-lg border border-amber-500/25 bg-amber-500/[0.04] p-4">
                <div className="mb-1.5 flex items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-foreground">{s.shift}</span>
                  {s.timeframe && <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/65">{s.timeframe}</span>}
                </div>
                <p className="text-[13px] leading-relaxed text-foreground/80">{s.implicationForProduct}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Whitespace opportunities */}
      {whitespace.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <Compass className="h-3.5 w-3.5" />
            Whitespace opportunities · {whitespace.length}
          </div>
          <div className="space-y-3">
            {whitespace.map((w, i) => (
              <div key={i} className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] p-4">
                <div className="mb-1.5 flex items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-foreground">{w.segment}</span>
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${V2FIT_TONE[w.v2Fit]}`}>
                    {w.v2Fit}
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed text-foreground/80">{w.whyUncovered}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Data confidence */}
      {c.dataConfidenceReasoning && (
        <p className="text-[12px] italic leading-relaxed text-muted-foreground">{c.dataConfidenceReasoning}</p>
      )}
    </div>
  )
}
