"use client"

import { motion } from "motion/react"
import {
  AlertCircle, AlertTriangle, ChevronRight, Hash, MapPin, Sparkles, Target, Zap,
} from "lucide-react"
import type { CustomerPersonasContent } from "@/lib/idea-validation/sections/customer-personas"
import { renderMd } from "../md"

interface Props { content: unknown }

const SEVERITY: Record<string, { dot: string; chip: string }> = {
  low:      { dot: "bg-slate-400",  chip: "border-slate-400/30 text-slate-600 bg-slate-400/[0.08]" },
  medium:   { dot: "bg-amber-500",  chip: "border-amber-500/30 text-amber-600 bg-amber-500/[0.08]" },
  high:     { dot: "bg-orange-600", chip: "border-orange-600/30 text-orange-600 bg-orange-600/[0.08]" },
  critical: { dot: "bg-red-600",    chip: "border-red-600/30 text-red-600 bg-red-600/[0.08]" },
}

const PERSONA_PALETTE = [
  { ring: "ring-sky-500/40",     bg: "bg-sky-500/[0.10]",     text: "text-sky-700" },
  { ring: "ring-violet-500/40",  bg: "bg-violet-500/[0.10]",  text: "text-violet-700" },
  { ring: "ring-emerald-500/40", bg: "bg-emerald-500/[0.10]", text: "text-emerald-700" },
]

function paletteFor(name: string) {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0
  return PERSONA_PALETTE[Math.abs(h) % PERSONA_PALETTE.length]
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).slice(0, 2)
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?"
}

// If text is longer than 60 chars it's a sentence, not a chip label — render
// as a list item instead of a pill so it doesn't break into wrapped paragraphs
// inside a rounded border.
function TextOrChip({ items, className }: { items: string[]; className?: string }) {
  const hasLong = items.some((t) => t.length > 60)
  if (hasLong) {
    return (
      <ul className="space-y-2">
        {items.map((t, i) => (
          <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/80">
            <ChevronRight className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary/50" />
            {t}
          </li>
        ))}
      </ul>
    )
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((t, i) => (
        <span key={i} className={`rounded-full border px-2.5 py-0.5 text-[12px] text-foreground/75 ${className ?? "border-border bg-muted/40"}`}>
          {t}
        </span>
      ))}
    </div>
  )
}

export function CustomerPersonasV2({ content }: Props) {
  const c = content as CustomerPersonasContent | null
  if (!c || c.personas.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/[0.05] px-4 py-3 text-[13px] text-amber-700">
        <AlertCircle className="h-4 w-4 flex-shrink-0" />
        No personas surfaced — likely too-niche or too-broad target. Re-run the section after sharpening the intake.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Primary persona spotlight */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
      >
        <div className="flex items-start gap-3">
          <Target className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary/70">
              Primary persona
            </div>
            <div className="mt-1 text-[14px] font-semibold leading-snug text-primary">
              {c.primaryPersona}
            </div>
            <p className="mt-2 text-[13.5px] leading-relaxed text-foreground/80">
              {c.primaryRationale}
            </p>
          </div>
        </div>
      </motion.div>

      {/* 2 · Persona cards */}
      <div className="space-y-5">
        {c.personas.map((p, i) => {
          const pal = paletteFor(p.name)
          const isPrimary = p.name.trim().toLowerCase() === c.primaryPersona.trim().toLowerCase()
          return (
            <motion.div
              key={p.name + i}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: i * 0.08 }}
              className={`relative rounded-xl border bg-card/60 p-5 ${
                isPrimary ? "border-primary/30 ring-1 ring-primary/15" : "border-border/70"
              }`}
            >
              {isPrimary && (
                <div className="absolute -top-2.5 left-4 inline-flex items-center gap-1 rounded-full border border-primary/35 bg-primary px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-primary-foreground">
                  <Sparkles className="h-2.5 w-2.5" />
                  Primary
                </div>
              )}

              {/* Header — avatar + name + role */}
              <div className="flex items-start gap-3.5">
                <div className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full ring-2 ${pal.ring} ${pal.bg}`}>
                  <span className={`text-[14px] font-bold ${pal.text}`}>{initials(p.name)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-[15px] font-semibold leading-tight text-foreground">{p.name}</h4>
                  <p className="mt-1 text-[12.5px] leading-snug text-muted-foreground">{p.role}</p>
                </div>
              </div>

              {/* Snapshot */}
              {p.snapshot && (
                <p className="mt-4 text-[13.5px] leading-relaxed text-foreground/85">
                  {renderMd(p.snapshot)}
                </p>
              )}

              {/* Pain points */}
              {p.painPoints.length > 0 && (
                <div className="mt-5">
                  <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    Pain points
                  </div>
                  <ul className="space-y-3">
                    {p.painPoints.map((pp, j) => {
                      const sev = SEVERITY[pp.severity] ?? SEVERITY.medium
                      return (
                        <li key={j} className="flex items-start gap-2.5">
                          <span
                            className={`mt-2 inline-block h-2 w-2 flex-shrink-0 rounded-full ${sev.dot}`}
                            aria-hidden
                          />
                          <div className="min-w-0 flex-1">
                            {/* Severity chip ABOVE the text — avoids overlap when text wraps */}
                            <div className="mb-1">
                              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${sev.chip}`}>
                                {pp.severity}
                              </span>
                            </div>
                            <p className="text-[13.5px] leading-relaxed text-foreground/90">{pp.pain}</p>
                            {pp.evidence && (
                              <p className="mt-1.5 text-[11.5px] italic leading-relaxed text-muted-foreground line-clamp-3">
                                "{pp.evidence}"
                              </p>
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {/* JTBD */}
              {p.jobsToBeDone.length > 0 && (
                <div className="mt-5">
                  <div className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    Jobs to be done
                  </div>
                  <ul className="space-y-2.5">
                    {p.jobsToBeDone.map((j, k) => (
                      <li key={k} className="flex items-start gap-2 text-[13.5px] leading-relaxed text-foreground/80">
                        <ChevronRight className="mt-1 h-3.5 w-3.5 flex-shrink-0 text-primary/70" />
                        {j}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Current workaround */}
              {p.currentWorkaround && (
                <div className="mt-5 rounded-lg border border-border/60 bg-muted/30 px-4 py-3">
                  <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    Current workaround
                  </div>
                  <p className="text-[13px] italic leading-relaxed text-foreground/80">
                    {p.currentWorkaround}
                  </p>
                </div>
              )}

              {/* Triggers + channels */}
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {p.buyingTriggers.length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                      <Zap className="h-3 w-3" />
                      Buying triggers
                    </div>
                    <TextOrChip items={p.buyingTriggers} />
                  </div>
                )}
                {p.channels.length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                      <MapPin className="h-3 w-3" />
                      Found on
                    </div>
                    <TextOrChip items={p.channels} />
                  </div>
                )}
              </div>

              {/* Anti-persona */}
              {p.antiPersona && (
                <div className="mt-5 rounded-lg border border-red-500/25 bg-red-500/[0.04] px-4 py-3">
                  <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-red-600/80">
                    <AlertTriangle className="h-3 w-3" />
                    Anti-persona · do NOT sell to
                  </div>
                  <p className="text-[13px] leading-relaxed text-red-700/85">
                    {p.antiPersona}
                  </p>
                </div>
              )}
            </motion.div>
          )
        })}
      </div>

      {/* Footer hint */}
      <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <Hash className="h-3.5 w-3.5" />
        {c.personas.length} persona{c.personas.length !== 1 ? "s" : ""} · prioritize the primary above for the first 50 customers.
      </div>
    </div>
  )
}
