"use client"

import { motion } from "motion/react"
import { CheckCircle2, ChevronRight, ClipboardList, MessageCircle, Users, X, Zap } from "lucide-react"
import type { CustomerInterviewPlanContent } from "@/lib/idea-validation/sections/customer-interview-plan"

interface Props { content: unknown }

export function CustomerInterviewPlanV2({ content }: Props) {
  const c = content as CustomerInterviewPlanContent | null
  if (!c) return null

  const questions = c.questions ?? []
  const proceedIf = c.decisionRules?.proceedIf ?? []
  const pivotIf   = c.decisionRules?.pivotIf   ?? []
  const killIf    = c.decisionRules?.killIf    ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* Mom Test notes */}
      {c.momTestNotes && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-primary/25 bg-primary/[0.05] px-5 py-4"
        >
          <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-primary">
            <MessageCircle className="h-3.5 w-3.5" />
            Mom Test framing
          </div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">{c.momTestNotes}</p>
        </motion.div>
      )}

      {/* Interview questions */}
      {questions.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <ClipboardList className="h-3.5 w-3.5" />
            Interview questions · {questions.length}
          </div>
          <div className="space-y-3">
            {questions.map((q, i) => (
              <motion.div key={i}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="rounded-lg border border-border/70 bg-card/60 p-4"
              >
                <div className="mb-2 flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border border-primary/35 bg-background/40 text-[10px] font-bold tabular-nums text-primary">
                    {i + 1}
                  </span>
                  <p className="text-[14px] font-semibold leading-snug text-foreground">{q.q}</p>
                </div>
                {q.purpose && (
                  <p className="mb-2.5 ml-7 text-[12.5px] italic leading-relaxed text-muted-foreground">
                    Why: {q.purpose}
                  </p>
                )}
                {(q.probes ?? []).length > 0 && (
                  <div className="ml-7">
                    <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Follow-up probes</div>
                    <ul className="space-y-1.5">
                      {(q.probes ?? []).map((p, j) => (
                        <li key={j} className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/80">
                          <ChevronRight className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary/50" />
                          {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Recruiting plan */}
      {c.recruiting && (
        <div className="rounded-lg border border-border/70 bg-card/60 p-5">
          <div className="mb-4 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <Users className="h-3.5 w-3.5" />
            Recruiting plan · {c.recruiting.targetCount} interviews
          </div>
          <div className="space-y-4">
            {c.recruiting.profileBrief && (
              <div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Target profile</div>
                <p className="text-[13.5px] leading-relaxed text-foreground/85">{c.recruiting.profileBrief}</p>
              </div>
            )}
            {(c.recruiting.sourceChannels ?? []).length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Source channels</div>
                <div className="flex flex-wrap gap-2">
                  {(c.recruiting.sourceChannels ?? []).map((ch, i) => (
                    <span key={i} className="rounded-full border border-border bg-muted/40 px-3 py-1 text-[12.5px] text-foreground/75">{ch}</span>
                  ))}
                </div>
              </div>
            )}
            {c.recruiting.incentive && (
              <div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Incentive</div>
                <p className="text-[13px] text-foreground/80">{c.recruiting.incentive}</p>
              </div>
            )}
            {(c.recruiting.screenerQuestions ?? []).length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Screener questions</div>
                <ul className="space-y-1.5">
                  {(c.recruiting.screenerQuestions ?? []).map((sq, i) => (
                    <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/80">
                      <ChevronRight className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary/50" />
                      {sq}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Decision rules */}
      {(proceedIf.length > 0 || pivotIf.length > 0 || killIf.length > 0) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {proceedIf.length > 0 && (
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] p-4">
              <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Proceed if
              </div>
              <ul className="space-y-2">
                {proceedIf.map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-foreground/85">
                    <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-emerald-500" />{r}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {pivotIf.length > 0 && (
            <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.04] p-4">
              <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-amber-700">
                <Zap className="h-3.5 w-3.5" />
                Pivot if
              </div>
              <ul className="space-y-2">
                {pivotIf.map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-foreground/85">
                    <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-amber-500" />{r}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {killIf.length > 0 && (
            <div className="rounded-lg border border-red-500/25 bg-red-500/[0.04] p-4">
              <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-red-700">
                <X className="h-3.5 w-3.5" />
                Kill if
              </div>
              <ul className="space-y-2">
                {killIf.map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-foreground/85">
                    <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-red-500" />{r}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Note template */}
      {(c.noteTemplate ?? []).length > 0 && (
        <div className="rounded-lg border border-border/60 bg-muted/20 p-4">
          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Note-taking template</div>
          <ul className="space-y-2">
            {(c.noteTemplate ?? []).map((n, i) => (
              <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/80">
                <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-muted-foreground/40" />{n}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
