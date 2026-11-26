"use client"

import { motion } from "motion/react"
import {
  ArrowRight, Briefcase, Brain, Clock, Flame, Heart, Lock, MessageSquareQuote,
  Sparkles, UserX, Users, Zap,
} from "lucide-react"
import {
  PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer,
} from "recharts"
import type { JtbdAnalysisContent } from "@/lib/idea-validation/sections/jtbd-analysis"
import { renderMd } from "../md"

/**
 * JTBD Analysis — premium magazine view.
 *
 * Visual hierarchy:
 *  1. Dominant force callout — big tone-coded strip naming the
 *     strongest of push/pull/anxiety/habit, with the product
 *     implication that follows.
 *  2. Per-job cards (up to 4): job statement + context + shape +
 *     trigger event, plus a Recharts RadarChart visualizing the four
 *     forces equally so the founder sees push vs habit at a glance.
 *  3. Switch interview brief — questions, recruiting target,
 *     disqualifiers — laid out as 3 compact stacks.
 *
 * Forces are scored qualitatively by string length (longer = more
 * substantive answer from the model). This is a heuristic, not perfect
 * — but it gives the radar a useful relative shape without an extra
 * AI call. The numeric scale is hidden (axis tick = false).
 */

interface Props { content: unknown }

const FORCE_META: Record<string, { Icon: React.ElementType; tone: string; label: string }> = {
  push:    { Icon: Flame, tone: "text-orange-600 bg-orange-500/[0.08] border-orange-500/30", label: "Push out of old" },
  pull:    { Icon: Heart, tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30", label: "Pull to new" },
  anxiety: { Icon: Brain, tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30", label: "Anxiety / FUD" },
  habit:   { Icon: Lock,  tone: "text-slate-600 bg-slate-500/[0.08] border-slate-500/30",  label: "Habit / inertia" },
}

const SHAPE_LABEL: Record<string, { text: string; tone: string; Icon: React.ElementType }> = {
  episodic:   { text: "Episodic",   tone: "text-sky-600 bg-sky-500/[0.08] border-sky-500/30",       Icon: Clock },
  habitual:   { text: "Habitual",   tone: "text-violet-600 bg-violet-500/[0.08] border-violet-500/30", Icon: Lock },
  background: { text: "Background", tone: "text-slate-600 bg-slate-500/[0.08] border-slate-500/30", Icon: Briefcase },
}

export function JtbdAnalysisV2({ content }: Props) {
  const c = content as JtbdAnalysisContent | null
  if (!c) return null

  const dom = FORCE_META[c.dominantForce] ?? FORCE_META.push
  const DomIcon = dom.Icon

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Dominant force + implication */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`rounded-lg border px-5 py-4 ${dom.tone}`}
      >
        <div className="mb-3 flex items-center gap-1.5">
          <DomIcon className="h-3.5 w-3.5" />
          <span className="text-[11px] font-bold uppercase tracking-[0.12em] opacity-80">
            Dominant force · {dom.label}
          </span>
        </div>
        <p className="text-[13.5px] leading-relaxed text-foreground/90">
          {renderMd(c.productImplication)}
        </p>
      </motion.div>

      {/* 2 · Job cards */}
      {c.jobs.length === 0 ? (
        <div className="rounded-md border border-dashed border-border bg-muted/20 px-3 py-4 text-center text-[13.5px] text-muted-foreground">
          No discrete jobs surfaced — re-run with sharper intake.
        </div>
      ) : (
        <div className="space-y-3">
          {c.jobs.map((j, i) => {
            const shape = SHAPE_LABEL[j.shape] ?? SHAPE_LABEL.episodic
            const ShapeIcon = shape.Icon
            const radarData = forcesToRadarData(j.forces, c.dominantForce)
            return (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: i * 0.08 }}
                className="rounded-lg border border-border/70 bg-card/60 p-4"
              >
                {/* Header */}
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    <Sparkles className="h-2.5 w-2.5" />
                    Job {i + 1}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${shape.tone}`}
                  >
                    <ShapeIcon className="h-2.5 w-2.5" />
                    {shape.text}
                  </span>
                </div>

                <h4 className="text-[14px] font-semibold leading-snug text-foreground">
                  {j.statement}
                </h4>
                {j.context && (
                  <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">
                    {renderMd(j.context)}
                  </p>
                )}

                {/* Trigger event */}
                {j.triggerEvent && (
                  <div className="mt-2.5 flex items-start gap-1.5 rounded-md border border-primary/20 bg-primary/[0.05] p-2.5">
                    <Zap className="mt-0.5 h-3 w-3 flex-shrink-0 text-primary" />
                    <p className="text-[13.5px] leading-relaxed text-foreground/85">
                      <span className="font-semibold text-primary/90">Trigger: </span>
                      {renderMd(j.triggerEvent)}
                    </p>
                  </div>
                )}

                {/* Forces — Radar + textual */}
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-[140px_1fr]">
                  <div className="-my-1 min-w-0 overflow-hidden">
                    <ResponsiveContainer width="100%" height={140}>
                      <RadarChart data={radarData} outerRadius="78%">
                        <PolarGrid stroke="rgba(120,120,130,0.18)" />
                        <PolarAngleAxis
                          dataKey="force"
                          tick={{ fontSize: 9.5, fontWeight: 700, fill: "var(--muted-fg)" }}
                        />
                        <PolarRadiusAxis tick={false} axisLine={false} />
                        <Radar
                          dataKey="value"
                          stroke="var(--accent)"
                          fill="var(--accent)"
                          fillOpacity={0.22}
                          strokeWidth={1.5}
                        />
                      </RadarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-1.5">
                    <ForceLine label="Push"    value={j.forces.push}    isDominant={c.dominantForce === "push"} />
                    <ForceLine label="Pull"    value={j.forces.pull}    isDominant={c.dominantForce === "pull"} />
                    <ForceLine label="Anxiety" value={j.forces.anxiety} isDominant={c.dominantForce === "anxiety"} />
                    <ForceLine label="Habit"   value={j.forces.habit}   isDominant={c.dominantForce === "habit"} />
                  </div>
                </div>
              </motion.div>
            )
          })}
        </div>
      )}

      {/* 3 · Switch interview brief */}
      {c.switchInterview && (
        <div className="rounded-lg border border-border/70 bg-card/40 p-4">
          <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <MessageSquareQuote className="h-3 w-3" />
            Switch interview brief
          </div>

          {/* Recruiting */}
          {c.switchInterview.recruitingBrief && (
            <div className="mb-3 rounded-md border border-primary/20 bg-primary/[0.04] p-3">
              <div className="mb-3 flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.1em] text-primary">
                <Users className="h-2.5 w-2.5" />
                Who to recruit
              </div>
              <p className="text-[13.5px] leading-relaxed text-foreground/85">
                {renderMd(c.switchInterview.recruitingBrief)}
              </p>
            </div>
          )}

          {/* Questions */}
          {c.switchInterview.questions.length > 0 && (
            <div className="mb-3">
              <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Questions · {c.switchInterview.questions.length}
              </div>
              <ol className="space-y-2">
                {c.switchInterview.questions.map((q, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13.5px] leading-relaxed text-foreground/85">
                    <span className="mt-0.5 inline-flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-muted text-[9px] font-bold tabular-nums text-muted-foreground">
                      {i + 1}
                    </span>
                    {q}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Disqualifiers */}
          {c.switchInterview.disqualifiers.length > 0 && (
            <div className="rounded-md border border-red-500/20 bg-red-500/[0.04] p-3">
              <div className="mb-3 flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.1em] text-red-600/80">
                <UserX className="h-2.5 w-2.5" />
                Disqualify if…
              </div>
              <ul className="space-y-2">
                {c.switchInterview.disqualifiers.map((d, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-[13.5px] leading-relaxed text-red-700/85">
                    <ArrowRight className="mt-0.5 h-3 w-3 flex-shrink-0" />
                    {d}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ─── helpers ──────────────────────────────────────────────────────────

function ForceLine({
  label, value, isDominant,
}: {
  label: string
  value: string
  isDominant: boolean
}) {
  return (
    <div className={`rounded-md border px-2 py-1.5 ${isDominant ? "border-primary/35 bg-primary/[0.06]" : "border-border/60 bg-muted/30"}`}>
      <div className={`mb-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em] ${isDominant ? "text-primary" : "text-muted-foreground"}`}>
        {label}{isDominant && " · dominant"}
      </div>
      <p className="text-[13.5px] leading-relaxed text-foreground/85 line-clamp-3">
        {renderMd(value)}
      </p>
    </div>
  )
}

// Convert the qualitative force descriptions into a relative numeric
// score for the radar. Heuristic: longer description = more substantive
// force. The dominant force gets a +25% boost so the chart visually
// surfaces it. Capped at 100, floor at 25 to keep the polygon legible.
function forcesToRadarData(
  forces: { push: string; pull: string; anxiety: string; habit: string },
  dominant: "push" | "pull" | "anxiety" | "habit",
) {
  const raw = {
    push:    forces.push.length,
    pull:    forces.pull.length,
    anxiety: forces.anxiety.length,
    habit:   forces.habit.length,
  }
  const max = Math.max(raw.push, raw.pull, raw.anxiety, raw.habit, 1)
  const scale = (v: number) => Math.max(25, Math.min(100, (v / max) * 100))
  const boost = (k: keyof typeof raw, v: number) => k === dominant ? Math.min(100, v * 1.25) : v
  return [
    { force: "Push",    value: boost("push",    scale(raw.push))    },
    { force: "Pull",    value: boost("pull",    scale(raw.pull))    },
    { force: "Anxiety", value: boost("anxiety", scale(raw.anxiety)) },
    { force: "Habit",   value: boost("habit",   scale(raw.habit))   },
  ]
}
