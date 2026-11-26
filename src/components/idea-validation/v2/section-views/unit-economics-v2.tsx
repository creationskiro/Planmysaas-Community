"use client"

import { motion } from "motion/react"
import { AlertTriangle, CheckCircle2, ChevronRight, DollarSign, TrendingUp, Zap } from "lucide-react"
import type { UnitEconomicsContent } from "@/lib/idea-validation/sections/unit-economics"

interface Props { content: unknown }

const VERDICT: Record<string, { text: string; tone: string; hex: string }> = {
  healthy:  { text: "Healthy",  tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700", hex: "#16a34a" },
  marginal: { text: "Marginal", tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700",     hex: "#f59e0b" },
  broken:   { text: "Broken",   tone: "border-red-500/30 bg-red-500/[0.06] text-red-700",           hex: "#dc2626" },
}

const CONFIDENCE: Record<string, string> = {
  high:   "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30",
  medium: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30",
  low:    "text-red-600 bg-red-500/[0.08] border-red-500/30",
}

function Metric({ label, value, note, hex }: { label: string; value: string; note?: string; hex?: string }) {
  return (
    <div className="rounded-lg border border-border/70 bg-card/60 p-4">
      <div className="mb-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{label}</div>
      <div className="text-[24px] font-bold tabular-nums leading-none" style={{ color: hex ?? "var(--fg)" }}>{value}</div>
      {note && <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground line-clamp-2">{note}</p>}
    </div>
  )
}

function fmt(n: number, currency: string) {
  if (n >= 1000) return `${currency}${(n / 1000).toFixed(1)}k`
  return `${currency}${n.toFixed(0)}`
}

export function UnitEconomicsV2({ content }: Props) {
  const c = content as UnitEconomicsContent | null
  if (!c) return null

  const verdict = VERDICT[c.verdict] ?? VERDICT.marginal
  const conf    = CONFIDENCE[c.confidence] ?? CONFIDENCE.medium
  const cur     = c.currency ?? "USD"
  const symbol  = cur === "INR" ? "₹" : cur === "EUR" ? "€" : "$"

  const channelMix = c.cacChannelMix ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* Verdict hero */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-xl border px-5 py-4 ${verdict.tone}`}
      >
        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] opacity-70">
          Unit economics verdict · {verdict.text}
        </div>
        <p className="text-[14px] leading-relaxed">{c.topLever}</p>
      </motion.div>

      {/* Key metrics grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Metric label="ARPU / month"     value={fmt(c.arpu, symbol)}            note={c.arpuRationale} />
        <Metric label="CAC"              value={fmt(c.cac, symbol)}             note={c.cacRationale} />
        <Metric label="LTV"              value={fmt(c.ltv, symbol)}             hex={verdict.hex} />
        <Metric label="LTV : CAC"        value={`${c.ltvOverCac.toFixed(1)}×`}  hex={c.ltvOverCac >= 3 ? "#16a34a" : c.ltvOverCac >= 1 ? "#f59e0b" : "#dc2626"} />
        <Metric label="Payback"          value={`${c.paybackMonths.toFixed(0)} mo`} />
        <Metric label="Monthly churn"    value={`${c.monthlyChurnPct.toFixed(1)}%`} note={`Lifetime: ${c.lifetimeMonths.toFixed(0)} mo`} />
      </div>

      {/* Gross margin */}
      <div className="rounded-lg border border-border/70 bg-card/60 p-4">
        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Gross margin</div>
        <div className="flex items-baseline gap-2">
          <span className="text-[28px] font-bold tabular-nums" style={{ color: c.grossMarginPct >= 70 ? "#16a34a" : c.grossMarginPct >= 40 ? "#f59e0b" : "#dc2626" }}>
            {c.grossMarginPct.toFixed(0)}%
          </span>
        </div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{c.grossMarginRationale}</p>
      </div>

      {/* CAC channel mix */}
      {channelMix.length > 0 && (
        <div>
          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">CAC channel mix</div>
          <div className="space-y-2">
            {channelMix.map((ch, i) => (
              <div key={i} className="flex items-center gap-3 rounded-md border border-border/60 bg-card/40 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-medium text-foreground">{ch.channel}</div>
                  <div className="text-[12px] text-muted-foreground">{ch.sharePct}% of acquisition</div>
                </div>
                <div className="text-[14px] font-semibold tabular-nums text-foreground">{fmt(ch.blendedCac, symbol)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confidence + disclaimer */}
      <div className="space-y-3">
        <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em] ${conf}`}>
          {c.confidence} confidence
        </span>
        {c.disclaimer && (
          <p className="text-[12px] italic leading-relaxed text-muted-foreground">{c.disclaimer}</p>
        )}
      </div>
    </div>
  )
}
