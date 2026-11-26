"use client"

import { motion } from "motion/react"
import { AlertTriangle, BookOpen, CheckCircle2, ChevronRight, Flame, TrendingUp, X } from "lucide-react"
import type { AnalogiesPostmortemsContent } from "@/lib/idea-validation/sections/analogies-postmortems"

interface Props { content: unknown }

const OUTCOME_STYLE: Record<string, { text: string; tone: string }> = {
  succeeded: { text: "Succeeded",  tone: "text-emerald-700 bg-emerald-500/[0.08] border-emerald-500/30" },
  failed:    { text: "Failed",     tone: "text-red-700 bg-red-500/[0.08] border-red-500/30" },
  mixed:     { text: "Mixed",      tone: "text-amber-700 bg-amber-500/[0.08] border-amber-500/30" },
  ongoing:   { text: "Ongoing",    tone: "text-sky-700 bg-sky-500/[0.08] border-sky-500/30" },
}

const PATTERN_STYLE: Record<string, { text: string; hex: string; tone: string }> = {
  favourable:  { text: "Favourable",  hex: "#16a34a", tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  mixed:       { text: "Mixed",       hex: "#f59e0b", tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  cautionary:  { text: "Cautionary", hex: "#dc2626", tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
}

function AnalogyCard({ analogy, kind }: { analogy: AnalogiesPostmortemsContent["successes"][number]; kind: "success" | "failure" }) {
  const outcome = OUTCOME_STYLE[analogy.outcome] ?? OUTCOME_STYLE.mixed
  const borderColor = kind === "success" ? "border-emerald-500/20" : "border-red-500/20"
  const leftBorder  = kind === "success" ? "#16a34a" : "#dc2626"

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-lg border border-l-2 border-y border-r border-border/60 bg-card/60 p-4`}
      style={{ borderLeftColor: leftBorder }}
    >
      <div className="mb-2 flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <span className="text-[14px] font-semibold text-foreground">{analogy.company}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {analogy.era && <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/65">{analogy.era}</span>}
          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${outcome.tone}`}>{outcome.text}</span>
        </div>
      </div>
      <div className="space-y-2">
        <div>
          <div className="mb-0.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">The bet</div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">{analogy.bet}</p>
        </div>
        <div>
          <div className="mb-0.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Parallel to your idea</div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">{analogy.parallel}</p>
        </div>
        <div>
          <div className="mb-0.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Key lesson</div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">{analogy.lesson}</p>
        </div>
        {analogy.evidence && (
          <p className="text-[11.5px] italic text-muted-foreground line-clamp-2">Source: {analogy.evidence}</p>
        )}
      </div>
    </motion.div>
  )
}

export function AnalogiesPostmortemsV2({ content }: Props) {
  const c = content as AnalogiesPostmortemsContent | null
  if (!c) return null

  const pattern = PATTERN_STYLE[c.patternRead] ?? PATTERN_STYLE.mixed

  return (
    <div className="flex flex-col gap-6">
      {/* Pattern read hero */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-xl border px-5 py-4 ${pattern.tone}`}
      >
        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] opacity-70">
          Historical pattern · {pattern.text}
        </div>
        <p className="text-[14px] leading-relaxed">{c.takeaway}</p>
      </motion.div>

      {/* Success analogies */}
      {c.successes.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
            Successful analogies · {c.successes.length}
          </div>
          <div className="space-y-3">
            {c.successes.map((a, i) => <AnalogyCard key={i} analogy={a} kind="success" />)}
          </div>
        </div>
      )}

      {/* Failure postmortems */}
      {c.failures.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <Flame className="h-3.5 w-3.5 text-red-600" />
            Cautionary post-mortems · {c.failures.length}
          </div>
          <div className="space-y-3">
            {c.failures.map((a, i) => <AnalogyCard key={i} analogy={a} kind="failure" />)}
          </div>
        </div>
      )}

      {/* Patterns to copy + mistakes to avoid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {c.patternsToCopy.length > 0 && (
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] p-4">
            <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Patterns to copy
            </div>
            <ul className="space-y-2">
              {c.patternsToCopy.map((p, i) => (
                <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/85">
                  <ChevronRight className="mt-1 h-3 w-3 flex-shrink-0 text-emerald-600/70" />
                  {p}
                </li>
              ))}
            </ul>
          </div>
        )}
        {c.mistakesToAvoid.length > 0 && (
          <div className="rounded-lg border border-red-500/25 bg-red-500/[0.04] p-4">
            <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-red-700">
              <X className="h-3.5 w-3.5" />
              Mistakes to avoid
            </div>
            <ul className="space-y-2">
              {c.mistakesToAvoid.map((m, i) => (
                <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/85">
                  <AlertTriangle className="mt-1 h-3 w-3 flex-shrink-0 text-red-600/70" />
                  {m}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
