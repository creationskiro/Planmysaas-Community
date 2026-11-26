"use client"

import { motion } from "motion/react"
import { ArrowDown, ArrowUp, ChevronRight, Lock, Shield, Unlock } from "lucide-react"
import type { SwitchingCostsContent } from "@/lib/idea-validation/sections/switching-costs"

interface Props { content: unknown }

const MAGNITUDE: Record<string, { chip: string; bar: number }> = {
  trivial:     { chip: "border-slate-400/30 text-slate-600 bg-slate-400/[0.08]",   bar: 25 },
  moderate:    { chip: "border-amber-500/30 text-amber-600 bg-amber-500/[0.08]",   bar: 50 },
  significant: { chip: "border-orange-500/30 text-orange-600 bg-orange-500/[0.08]", bar: 75 },
  blocker:     { chip: "border-red-600/30 text-red-600 bg-red-600/[0.08]",         bar: 100 },
}

const CATEGORY_LABEL: Record<string, string> = {
  monetary:       "Monetary",
  time:           "Time",
  behavioural:    "Behavioural",
  organisational: "Organisational",
  data:           "Data",
  "switching-tax":"Switching tax",
}

const MOAT: Record<string, { text: string; tone: string; hex: string }> = {
  weak:     { text: "Weak moat",     tone: "border-red-500/30 text-red-700",     hex: "#dc2626" },
  moderate: { text: "Moderate moat", tone: "border-amber-500/30 text-amber-700", hex: "#f59e0b" },
  strong:   { text: "Strong moat",   tone: "border-emerald-500/30 text-emerald-700", hex: "#16a34a" },
}

const FRICTION: Record<string, { text: string; tone: string }> = {
  low:    { text: "Low inbound friction",    tone: "text-emerald-700 bg-emerald-500/[0.08] border-emerald-500/30" },
  medium: { text: "Medium inbound friction", tone: "text-amber-700 bg-amber-500/[0.08] border-amber-500/30" },
  high:   { text: "High inbound friction",   tone: "text-red-700 bg-red-500/[0.08] border-red-500/30" },
}

function CostCard({ cost, idx }: { cost: SwitchingCostsContent["fromIncumbents"][number]; idx: number }) {
  const mag = MAGNITUDE[cost.magnitude] ?? MAGNITUDE.moderate
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: idx * 0.04 }}
      className="rounded-lg border border-border/70 bg-card/60 p-4"
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/65">
          {CATEGORY_LABEL[cost.category] ?? cost.category}
        </span>
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${mag.chip}`}>
          {cost.magnitude}
        </span>
      </div>
      <p className="mb-2 text-[13.5px] leading-relaxed text-foreground/85">{cost.description}</p>
      {cost.reductionLever && (
        <div className="flex items-start gap-2 rounded-md border border-border/40 bg-muted/20 px-3 py-2 text-[12.5px] leading-relaxed text-foreground/75">
          <ChevronRight className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary/50" />
          {cost.reductionLever}
        </div>
      )}
    </motion.div>
  )
}

export function SwitchingCostsV2({ content }: Props) {
  const c = content as SwitchingCostsContent | null
  if (!c) return null

  const moat     = MOAT[c.outboundMoat]     ?? MOAT.moderate
  const friction = FRICTION[c.inboundFriction] ?? FRICTION.medium
  const fromIncumbents = c.fromIncumbents ?? []
  const fromUsToNext   = c.fromUsToNext   ?? []
  const reductionPlan  = c.reductionPlan  ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* Summary stats */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className={`rounded-xl border px-5 py-4 ${moat.tone} border-opacity-30`}>
          <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] opacity-70">
            <Lock className="h-3.5 w-3.5" />
            Outbound moat (lock-in you build)
          </div>
          <div className="text-[17px] font-bold">{moat.text}</div>
        </div>
        <div className={`rounded-xl border px-5 py-4 ${friction.tone} border-opacity-30`}>
          <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] opacity-70">
            <Unlock className="h-3.5 w-3.5" />
            Inbound friction (cost to switch from competitors)
          </div>
          <div className="text-[17px] font-bold">{friction.text}</div>
        </div>
      </div>

      {/* Takeaway */}
      {c.takeaway && (
        <div className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4">
          <p className="text-[13.5px] leading-relaxed text-foreground/85">{c.takeaway}</p>
        </div>
      )}

      {/* From incumbents */}
      {fromIncumbents.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <ArrowDown className="h-3.5 w-3.5 text-emerald-600" />
            Costs customers face switching FROM competitors to you · {fromIncumbents.length}
          </div>
          <div className="space-y-3">
            {fromIncumbents.map((cost, i) => <CostCard key={i} cost={cost} idx={i} />)}
          </div>
        </div>
      )}

      {/* From us to next */}
      {fromUsToNext.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <ArrowUp className="h-3.5 w-3.5 text-red-600" />
            Costs customers face leaving you · {fromUsToNext.length}
          </div>
          <div className="space-y-3">
            {fromUsToNext.map((cost, i) => <CostCard key={i} cost={cost} idx={i} />)}
          </div>
        </div>
      )}

      {/* Reduction plan */}
      {reductionPlan.length > 0 && (
        <div className="rounded-lg border border-sky-500/25 bg-sky-500/[0.04] p-4">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-sky-700">
            <Shield className="h-3.5 w-3.5" />
            Plan to reduce inbound friction
          </div>
          <ul className="space-y-2.5">
            {reductionPlan.map((r, i) => (
              <li key={i} className="flex items-start gap-2 text-[13.5px] leading-relaxed text-foreground/85">
                <ChevronRight className="mt-1 h-3.5 w-3.5 flex-shrink-0 text-sky-600/70" />
                {r}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
