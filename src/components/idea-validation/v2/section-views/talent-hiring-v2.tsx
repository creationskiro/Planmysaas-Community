"use client"

import { motion } from "motion/react"
import { ChevronRight, Clock, Star, Users, Zap } from "lucide-react"
import type { TalentHiringContent } from "@/lib/idea-validation/sections/talent-hiring"

interface Props { content: unknown }

const NEED_WHEN: Record<string, { text: string; tone: string }> = {
  "v1-day-1":   { text: "Day 1",       tone: "border-red-500/30 text-red-700 bg-red-500/[0.08]" },
  "after-pmf":  { text: "After PMF",   tone: "border-amber-500/30 text-amber-700 bg-amber-500/[0.08]" },
  scale:        { text: "At scale",    tone: "border-sky-500/30 text-sky-700 bg-sky-500/[0.08]" },
  later:        { text: "Later",       tone: "border-slate-400/30 text-slate-600 bg-slate-400/[0.08]" },
}

const CRITICAL: Record<string, { text: string; hex: string }> = {
  "must-be-fulltime":  { text: "Must be full-time", hex: "#dc2626" },
  "fractional-ok":     { text: "Fractional OK",     hex: "#f59e0b" },
  "outsource-ok":      { text: "Outsource OK",      hex: "#16a34a" },
}

const DIFFICULTY: Record<string, { text: string; dot: string }> = {
  easy:     { text: "Easy",     dot: "bg-emerald-500" },
  moderate: { text: "Moderate", dot: "bg-amber-500" },
  hard:     { text: "Hard",     dot: "bg-orange-600" },
  extreme:  { text: "Extreme",  dot: "bg-red-600" },
}

const COMPOSITE: Record<string, { text: string; tone: string }> = {
  easy:               { text: "Easy to staff",       tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  moderate:           { text: "Moderate difficulty",  tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  hard:               { text: "Hard to staff",       tone: "border-orange-500/30 bg-orange-500/[0.06] text-orange-700" },
  "founder-dependent":{ text: "Founder-dependent",   tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
}

export function TalentHiringV2({ content }: Props) {
  const c = content as TalentHiringContent | null
  if (!c) return null

  const comp  = COMPOSITE[c.composite] ?? COMPOSITE.moderate
  const roles = c.roles ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* Composite verdict */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-xl border px-5 py-4 ${comp.tone}`}
      >
        <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] opacity-70">
          <Users className="h-3.5 w-3.5" />
          Hiring difficulty · {comp.text}
        </div>
        {c.selfStaffPath && <p className="text-[13.5px] leading-relaxed">{c.selfStaffPath}</p>}
      </motion.div>

      {/* First hires */}
      {(c.firstHires ?? []).length > 0 && (
        <div className="rounded-lg border border-primary/25 bg-primary/[0.05] p-4">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-primary">
            <Star className="h-3.5 w-3.5" />
            First hires to make
          </div>
          <ol className="space-y-2">
            {(c.firstHires ?? []).map((hire, i) => (
              <li key={i} className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-foreground/85">
                <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border border-primary/35 bg-background/40 text-[10px] font-bold tabular-nums text-primary">
                  {i + 1}
                </span>
                {hire}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Role cards */}
      {roles.length > 0 && (
        <div>
          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Roles breakdown · {roles.length}
          </div>
          <div className="space-y-3">
            {roles.map((role, i) => {
              const nw   = NEED_WHEN[role.needWhen]  ?? NEED_WHEN["after-pmf"]
              const crit = CRITICAL[role.critical]    ?? CRITICAL["fractional-ok"]
              const diff = DIFFICULTY[role.difficulty] ?? DIFFICULTY.moderate
              return (
                <motion.div key={i}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="rounded-lg border border-border/70 bg-card/60 p-4"
                >
                  <div className="mb-2 flex flex-wrap items-start gap-2">
                    <span className="text-[14px] font-semibold text-foreground">{role.role}</span>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${nw.tone}`}>
                      {nw.text}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[12px] text-muted-foreground">
                      <span className={`h-2 w-2 rounded-full ${diff.dot}`} />
                      {diff.text} to hire
                    </span>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-[12.5px]">
                      <span className="font-medium text-muted-foreground">Type:</span>
                      <span style={{ color: crit.hex }} className="font-semibold">{crit.text}</span>
                      {role.compRange && <span className="ml-auto text-muted-foreground">{role.compRange}</span>}
                    </div>
                    <p className="text-[13px] leading-relaxed text-foreground/80">{role.rationale}</p>
                    {role.alternative && (
                      <div className="flex items-start gap-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                        <ChevronRight className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary/50" />
                        Alternative: {role.alternative}
                      </div>
                    )}
                  </div>
                </motion.div>
              )
            })}
          </div>
        </div>
      )}

      {/* Geography */}
      {c.geographyNotes && (
        <div className="rounded-lg border border-border/70 bg-card/40 p-4">
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Geography notes</div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">{c.geographyNotes}</p>
        </div>
      )}
    </div>
  )
}
