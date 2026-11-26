"use client"

import { motion } from "motion/react"
import {
  AlertCircle, AlertOctagon, ChevronRight, Clock, Hammer, Shield, ShieldAlert, Sparkles,
  WandSparkles, Wrench,
} from "lucide-react"
import type { UpgradeTechDebtContent } from "@/lib/idea-validation/sections/upgrade-tech-debt"
import { renderMd } from "../md"

/**
 * Upgrade Tech Debt — premium magazine view.
 *
 * Layout:
 *  1. Overall-health pill (green/yellow/orange/red) + summary.
 *  2. v2 blockers callout (must-fix before v2 work).
 *  3. Debt items: severity-bordered cards, area pill, days estimate,
 *     "v2 blocker" red flag chip when set.
 *  4. Maintenance-burden stat block.
 *  5. Rewrite vs refactor recommendation strip with reasoning.
 */

interface Props { content: unknown }

const HEALTH: Record<string, { text: string; tone: string }> = {
  green:  { text: "Healthy",    tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  yellow: { text: "Manageable", tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  orange: { text: "Concerning", tone: "border-orange-500/30 bg-orange-500/[0.06] text-orange-700" },
  red:    { text: "Critical",   tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
}

const SEVERITY: Record<string, { color: string; chip: string; border: string }> = {
  low:      { color: "#64748b", chip: "text-slate-600 bg-slate-500/[0.08] border-slate-500/30",   border: "border-slate-500/30" },
  medium:   { color: "#f59e0b", chip: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30",   border: "border-amber-500/30" },
  high:     { color: "#ea580c", chip: "text-orange-600 bg-orange-500/[0.08] border-orange-500/30", border: "border-orange-500/30" },
  critical: { color: "#dc2626", chip: "text-red-600 bg-red-500/[0.08] border-red-500/30",         border: "border-red-500/30" },
}

const RECOMMENDATION: Record<string, { text: string; Icon: React.ElementType; tone: string }> = {
  "refactor-incrementally":     { text: "Refactor incrementally",        Icon: Wrench,         tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  "refactor-with-rewrites":     { text: "Refactor + targeted rewrites",  Icon: Hammer,         tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  "full-rewrite":               { text: "Full rewrite",                  Icon: WandSparkles,   tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
  "keep-and-extend":            { text: "Keep + extend",                 Icon: Shield,         tone: "border-sky-500/30 bg-sky-500/[0.06] text-sky-700" },
  "sunset-and-rebuild":         { text: "Sunset + rebuild",              Icon: ShieldAlert,    tone: "border-violet-500/30 bg-violet-500/[0.06] text-violet-700" },
}

export function UpgradeTechDebtV2({ content }: Props) {
  const c = content as UpgradeTechDebtContent | null
  if (!c) return null

  const health = HEALTH[c.overallHealth] ?? HEALTH.yellow
  const rec = RECOMMENDATION[c.rewriteVsRefactorRecommendation] ?? RECOMMENDATION["refactor-incrementally"]
  const RecIcon = rec.Icon
  const debtItems  = c.debtItems  ?? []
  const v2Blockers = c.v2Blockers ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Overall health */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`rounded-lg border px-5 py-4 ${health.tone}`}
      >
        <div className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] opacity-80">
              Codebase health · {health.text}
            </div>
            <p className="mt-0.5 text-[13.5px] leading-relaxed">
              {c.debtSummary}
            </p>
          </div>
        </div>
      </motion.div>

      {/* 2 · v2 blockers */}
      {v2Blockers.length > 0 && (
        <div className="rounded-md border border-red-500/30 bg-red-500/[0.04] p-4">
          <div className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-red-700">
            <AlertOctagon className="h-3 w-3" />
            v2 blockers · fix before any new feature work
          </div>
          <ol className="space-y-1">
            {v2Blockers.map((b, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[13px] leading-relaxed text-red-900/85">
                <span className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border border-red-500/35 bg-background/40 text-[9px] font-bold tabular-nums text-red-700">
                  {i + 1}
                </span>
                {b}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* 3 · Debt items */}
      {debtItems.length > 0 && (
        <div>
          <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Debt items · {debtItems.length}
          </div>
          <div className="space-y-2">
            {[...debtItems]
              .sort((a, b) => severityRank(b.severity) - severityRank(a.severity))
              .slice(0, 8)
              .map((d, i) => {
                const sv = SEVERITY[d.severity] ?? SEVERITY.medium
                return (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: i * 0.04 }}
                    className={`rounded-lg border-l-2 border-y border-r border-border/70 bg-card/60 p-4 ${sv.border}`}
                    style={{ borderLeftColor: sv.color }}
                  >
                    <div className="mb-1 flex flex-wrap items-start gap-1.5">
                      <span className="inline-flex items-center rounded-full border border-border bg-muted/40 px-1.5 py-0 text-[9.5px] uppercase tracking-[0.06em] text-foreground/65">
                        {d.area}
                      </span>
                      <span className={`inline-flex items-center rounded-full border px-1.5 py-0 text-[9.5px] font-bold uppercase tracking-[0.06em] ${sv.chip}`}>
                        {d.severity}
                      </span>
                      {d.v2Blocker && (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-red-500/30 bg-red-500/[0.08] px-1.5 py-0 text-[9.5px] font-bold uppercase tracking-[0.06em] text-red-700">
                          v2 blocker
                        </span>
                      )}
                      <span className="ml-auto inline-flex items-center gap-0.5 text-[10.5px] text-muted-foreground">
                        <Clock className="h-2.5 w-2.5" />
                        {d.remediationEffortDays}d
                      </span>
                    </div>
                    <p className="text-[13px] leading-relaxed text-foreground/85">
                      {d.description}
                    </p>
                    {d.evidence && (
                      <p className="mt-1 text-[10.5px] italic leading-relaxed text-muted-foreground line-clamp-2">
                        Evidence · {d.evidence}
                      </p>
                    )}
                  </motion.div>
                )
              })}
          </div>
        </div>
      )}

      {/* 4 · Maintenance burden */}
      <div className="rounded-lg border border-border/70 bg-card/40 p-4">
        <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
          <Wrench className="h-2.5 w-2.5" />
          Maintenance burden
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-[18px] font-bold tabular-nums text-foreground">
            {c.maintenanceBurden.estimateHoursPerMonth}
          </span>
          <span className="text-[11px] text-muted-foreground">hrs / month</span>
        </div>
        {c.maintenanceBurden.reasoning && (
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
            {c.maintenanceBurden.reasoning}
          </p>
        )}
      </div>

      {/* 5 · Recommendation */}
      <div className={`rounded-lg border px-4 py-3 ${rec.tone}`}>
        <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] opacity-80">
          <RecIcon className="h-3 w-3" />
          Recommendation · {rec.text}
        </div>
        {c.rewriteReasoning && (
          <p className="text-[13.5px] leading-relaxed">
            {c.rewriteReasoning}
          </p>
        )}
      </div>
    </div>
  )
}

function severityRank(s: string) {
  return s === "critical" ? 3 : s === "high" ? 2 : s === "medium" ? 1 : 0
}
