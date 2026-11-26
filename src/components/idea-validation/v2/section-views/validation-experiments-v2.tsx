"use client"

import { motion } from "motion/react"
import {
  AlertTriangle, ArrowRight, Beaker, Calendar, CheckCircle2, ChevronRight, Coins, Clock,
  Compass, Sparkles, Target, XCircle, HelpCircle,
} from "lucide-react"
import type { ValidationExperimentsContent } from "@/lib/idea-validation/sections/validation-experiments"
import { fmtNum } from "@/components/idea-validation/section-views/primitives"
import { renderMd } from "../md"

/**
 * Validation Experiments — premium magazine view.
 *
 * Layout:
 *  1. Takeaway hero strip with totals (weeks · $ cost · # experiments).
 *  2. Execution order timeline — numbered chain showing the sequence.
 *  3. Experiment cards: name, hypothesis, method, success metric,
 *     runtime+cost+startWeek stat row, "derisks" chips, pass/fail/
 *     unclear branches, abort signal red callout.
 *  4. Decision tree narrative card at the foot.
 */

interface Props { content: unknown }

export function ValidationExperimentsV2({ content }: Props) {
  const c = content as ValidationExperimentsContent | null
  if (!c) return null

  // Sort experiments by start week so the visual order matches the
  // intended execution flow.
  const sorted = [...c.experiments].sort((a, b) => a.startWeek - b.startWeek)

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Takeaway hero */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
      >
        <div className="flex items-start gap-2">
          <Compass className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-primary">
              Pre-build validation plan
            </div>
            <p className="mt-0.5 text-[13px] leading-relaxed text-foreground/85">
              {renderMd(c.takeaway)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-background/40 px-2 py-0.5 text-[10.5px] font-semibold text-primary">
                <Calendar className="h-2.5 w-2.5" />
                {c.totalRuntimeWeeks} week{c.totalRuntimeWeeks !== 1 ? "s" : ""}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-background/40 px-2 py-0.5 text-[10.5px] font-semibold text-primary">
                <Coins className="h-2.5 w-2.5" />
                ${fmtNum(c.totalCostUsd, "0")}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-background/40 px-2 py-0.5 text-[10.5px] font-semibold text-primary">
                <Beaker className="h-2.5 w-2.5" />
                {c.experiments.length} experiment{c.experiments.length !== 1 ? "s" : ""}
              </span>
            </div>
          </div>
        </div>
      </motion.div>

      {/* 2 · Execution order */}
      {c.executionOrder.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Sparkles className="h-3 w-3" />
            Execution order
          </div>
          <div className="rounded-lg border border-border/60 bg-card/40 p-3">
            <ol className="flex flex-wrap items-center gap-1.5">
              {c.executionOrder.map((step, i) => (
                <li key={i} className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11px] text-foreground/80">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary/[0.12] text-[9px] font-bold tabular-nums text-primary">
                      {i + 1}
                    </span>
                    {step}
                  </span>
                  {i < c.executionOrder.length - 1 && (
                    <ChevronRight className="h-3 w-3 text-muted-foreground" />
                  )}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {/* 3 · Experiment cards */}
      {sorted.length > 0 && (
        <div>
          <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Experiment briefs
          </div>
          <div className="space-y-3">
            {sorted.map((e, i) => (
              <motion.div
                key={e.name + i}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: i * 0.05 }}
                className="rounded-lg border border-border/70 bg-card/60 p-4"
              >
                <div className="mb-1.5 flex items-start justify-between gap-2">
                  <h4 className="text-[14px] font-semibold leading-tight text-foreground">
                    {e.name}
                  </h4>
                  <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary/[0.06] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-primary">
                    Week {e.startWeek}
                  </span>
                </div>

                {/* hypothesis */}
                <p className="text-[12.5px] italic leading-relaxed text-muted-foreground">
                  {renderMd(e.hypothesis)}
                </p>

                {/* stat row */}
                <div className="mt-2 flex flex-wrap gap-1.5 text-[10.5px]">
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-foreground/80">
                    <Clock className="h-2.5 w-2.5" />
                    {e.runtimeDays}d
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-foreground/80">
                    <Coins className="h-2.5 w-2.5" />
                    ${fmtNum(e.costEstimate, "0")}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-foreground/80">
                    <Target className="h-2.5 w-2.5" />
                    Success · {e.successMetric.slice(0, 60)}{e.successMetric.length > 60 ? "…" : ""}
                  </span>
                </div>

                {/* method */}
                <div className="mt-2.5 rounded-md border border-border/60 bg-muted/30 p-3">
                  <div className="mb-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    Method
                  </div>
                  <p className="text-[12.5px] leading-relaxed text-foreground/85">
                    {renderMd(e.method)}
                  </p>
                </div>

                {/* derisks */}
                {e.derisks.length > 0 && (
                  <div className="mt-2">
                    <div className="mb-1 text-[9px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      De-risks
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {e.derisks.slice(0, 5).map((d, j) => (
                        <span key={j} className="rounded-full border border-emerald-500/25 bg-emerald-500/[0.06] px-2 py-0.5 text-[10.5px] text-emerald-700">
                          {d}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* pass/fail/unclear branches */}
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <BranchCard tone="pass"    text={e.ifPass} />
                  <BranchCard tone="fail"    text={e.ifFail} />
                  <BranchCard tone="unclear" text={e.ifUnclear} />
                </div>

                {/* abort */}
                {e.abortSignal && (
                  <div className="mt-2 rounded-md border border-red-500/30 bg-red-500/[0.04] p-3">
                    <div className="mb-0.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.1em] text-red-700">
                      <AlertTriangle className="h-2.5 w-2.5" />
                      Abort signal
                    </div>
                    <p className="text-[12.5px] leading-relaxed text-red-900/85">
                      {renderMd(e.abortSignal)}
                    </p>
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* 4 · Decision tree */}
      {c.decisionTree && (
        <div className="rounded-lg border border-border/70 bg-card/40 p-4">
          <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <ArrowRight className="h-3 w-3" />
            Decision tree · how to read the results
          </div>
          <p className="text-[13px] leading-relaxed text-foreground/85">
            {renderMd(c.decisionTree)}
          </p>
        </div>
      )}
    </div>
  )
}

function BranchCard({
  tone, text,
}: {
  tone: "pass" | "fail" | "unclear"
  text: string
}) {
  const meta = tone === "pass"
    ? { Icon: CheckCircle2, label: "If pass",    css: "border-emerald-500/25 bg-emerald-500/[0.05] text-emerald-700" }
    : tone === "fail"
      ? { Icon: XCircle,    label: "If fail",    css: "border-red-500/25 bg-red-500/[0.05] text-red-700" }
      : { Icon: HelpCircle, label: "If unclear", css: "border-amber-500/25 bg-amber-500/[0.05] text-amber-700" }
  const Icon = meta.Icon
  return (
    <div className={`rounded-md border p-3 ${meta.css}`}>
      <div className="mb-0.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.1em]">
        <Icon className="h-2.5 w-2.5" />
        {meta.label}
      </div>
      <p className="text-[12px] leading-relaxed text-foreground/85">
        {renderMd(text)}
      </p>
    </div>
  )
}
