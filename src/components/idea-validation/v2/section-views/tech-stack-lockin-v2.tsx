"use client"

import { motion } from "motion/react"
import { ChevronRight, Clock, Lock, Shield, Unlock } from "lucide-react"
import type { TechStackLockinContent } from "@/lib/idea-validation/sections/tech-stack-lockin"

interface Props { content: unknown }

const SEVERITY: Record<string, { chip: string; bar: number; leftColor: string }> = {
  low:     { chip: "border-slate-400/30 text-slate-600 bg-slate-400/[0.08]",   bar: 25,  leftColor: "#94a3b8" },
  medium:  { chip: "border-amber-500/30 text-amber-600 bg-amber-500/[0.08]",   bar: 50,  leftColor: "#f59e0b" },
  high:    { chip: "border-orange-500/30 text-orange-600 bg-orange-500/[0.08]", bar: 75, leftColor: "#ea580c" },
  extreme: { chip: "border-red-600/30 text-red-600 bg-red-600/[0.08]",         bar: 100, leftColor: "#dc2626" },
}

const CATEGORY_LABEL: Record<string, string> = {
  vendor:     "Vendor",
  framework:  "Framework",
  model:      "AI Model",
  infra:      "Infra",
  data:       "Data",
  regulatory: "Regulatory",
}

const COMPOSITE: Record<string, { text: string; tone: string }> = {
  light:    { text: "Light lock-in",    tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  moderate: { text: "Moderate lock-in", tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  heavy:    { text: "Heavy lock-in",    tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
}

export function TechStackLockinV2({ content }: Props) {
  const c = content as TechStackLockinContent | null
  if (!c) return null

  const composite = COMPOSITE[c.composite] ?? COMPOSITE.moderate
  const lockins   = c.lockins ?? []
  const early     = c.earlyInvestments ?? []
  const safe      = c.safeToDefer    ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* Composite verdict */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-xl border px-5 py-4 ${composite.tone}`}
      >
        <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] opacity-70">
          <Lock className="h-3.5 w-3.5" />
          Tech stack lock-in · {composite.text}
        </div>
        {c.takeaway && <p className="text-[13.5px] leading-relaxed">{c.takeaway}</p>}
      </motion.div>

      {/* Lock-in items */}
      {lockins.length > 0 && (
        <div>
          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Dependencies · {lockins.length}
          </div>
          <div className="space-y-3">
            {lockins
              .sort((a, b) => (b.severity === "extreme" ? 1 : 0) - (a.severity === "extreme" ? 1 : 0))
              .map((loc, i) => {
                const sev = SEVERITY[loc.severity] ?? SEVERITY.medium
                return (
                  <motion.div key={i}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="rounded-lg border-l-2 border-y border-r border-border/60 bg-card/60 p-4"
                    style={{ borderLeftColor: sev.leftColor }}
                  >
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold text-foreground">{loc.dependency}</span>
                      <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/65">
                        {CATEGORY_LABEL[loc.category] ?? loc.category}
                      </span>
                      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${sev.chip}`}>
                        {loc.severity}
                      </span>
                    </div>
                    <div className="space-y-2">
                      <div>
                        <div className="mb-0.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Exit pain</div>
                        <p className="text-[13px] leading-relaxed text-foreground/85">{loc.exitPain}</p>
                      </div>
                      <div>
                        <div className="mb-0.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Escape hatch</div>
                        <p className="text-[13px] leading-relaxed text-foreground/80">{loc.escapeHatch}</p>
                      </div>
                      {loc.hatchTiming && (
                        <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {loc.hatchTiming}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )
              })}
          </div>
        </div>
      )}

      {/* Early investments + safe to defer */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {early.length > 0 && (
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] p-4">
            <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700">
              <Shield className="h-3.5 w-3.5" />
              Invest early
            </div>
            <ul className="space-y-2">
              {early.map((e, i) => (
                <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/85">
                  <ChevronRight className="mt-1 h-3.5 w-3.5 flex-shrink-0 text-emerald-600/70" />
                  {e}
                </li>
              ))}
            </ul>
          </div>
        )}
        {safe.length > 0 && (
          <div className="rounded-lg border border-sky-500/25 bg-sky-500/[0.04] p-4">
            <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-sky-700">
              <Unlock className="h-3.5 w-3.5" />
              Safe to defer
            </div>
            <ul className="space-y-2">
              {safe.map((s, i) => (
                <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/85">
                  <ChevronRight className="mt-1 h-3.5 w-3.5 flex-shrink-0 text-sky-600/70" />
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
