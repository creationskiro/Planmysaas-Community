"use client"

import { motion } from "motion/react"
import { DollarSign, Sparkles, Tag, TrendingUp, Users, Zap } from "lucide-react"
import type { WillingnessToPayContent } from "@/lib/idea-validation/sections/willingness-to-pay"
import { renderMd } from "../md"

/**
 * Willingness to Pay — premium magazine view.
 *
 * Visual hierarchy:
 *  1. Optimal price hero — big number + currency, with range
 *     min↔max bar underneath.
 *  2. Recommended tier cards (up to N): name, price, target, rationale.
 *  3. Per-persona Van Westendorp horizontal price band — four
 *     plotted prices (Too cheap / Bargain / Expensive / Too expensive)
 *     so the founder sees the "acceptable corridor" per persona at a
 *     glance.
 *  4. Confidence pill + disclaimer.
 */

interface Props { content: unknown }

const PERIOD: Record<string, string> = {
  month:     "/mo",
  year:      "/yr",
  "one-time": " one-time",
}

const CONFIDENCE: Record<string, { text: string; tone: string }> = {
  high:   { text: "High confidence",   tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30" },
  medium: { text: "Medium confidence", tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30" },
  low:    { text: "Low confidence",    tone: "text-red-600 bg-red-500/[0.08] border-red-500/30" },
}

export function WillingnessToPayV2({ content }: Props) {
  const c = content as WillingnessToPayContent | null
  if (!c) return null

  const sym = currencySymbol(c.currency)
  const periodTxt = PERIOD[c.period] ?? ""
  const conf = CONFIDENCE[c.confidence] ?? CONFIDENCE.medium

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Optimal price hero */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-primary">
              Optimal price · most willing to pay
            </div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="text-[36px] font-bold leading-none tabular-nums tracking-tight text-foreground">
                {sym}{Math.round(c.optimalPrice).toLocaleString()}
              </span>
              <span className="text-[14px] text-muted-foreground">{periodTxt}</span>
            </div>
          </div>
          <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.08em] ${conf.tone}`}>
            {conf.text}
          </span>
        </div>
        {/* range bar */}
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between text-[10.5px] text-muted-foreground">
            <span>{sym}{Math.round(c.range.lower).toLocaleString()}</span>
            <span>Acceptable range</span>
            <span>{sym}{Math.round(c.range.upper).toLocaleString()}</span>
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted/60">
            <div className="absolute inset-y-0 left-0 right-0 bg-gradient-to-r from-primary/30 via-primary/70 to-primary/30" />
            <div
              className="absolute top-1/2 -translate-y-1/2"
              style={{
                left: `${rangePct(c.optimalPrice, c.range.lower, c.range.upper)}%`,
              }}
            >
              <div className="h-3 w-3 -translate-x-1/2 rounded-full border-2 border-background bg-primary shadow" />
            </div>
          </div>
        </div>
      </motion.div>

      {/* 2 · Recommended tiers */}
      {c.recommendedTiers.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Tag className="h-3 w-3" />
            Recommended tiers
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {c.recommendedTiers.map((t, i) => (
              <motion.div
                key={t.name + i}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: i * 0.06 }}
                className="rounded-lg border border-border/70 bg-card/60 p-4"
              >
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <h4 className="text-[14px] font-semibold leading-tight text-foreground">
                    {t.name}
                  </h4>
                  <span className="text-[15px] font-bold tabular-nums text-primary">
                    {sym}{Math.round(t.price).toLocaleString()}
                    <span className="text-[10px] text-muted-foreground">{periodTxt}</span>
                  </span>
                </div>
                <div className="mb-1.5 inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10.5px] text-foreground/70">
                  <Users className="h-2.5 w-2.5" />
                  {t.target}
                </div>
                <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                  {renderMd(t.rationale)}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* 3 · Per-persona price bands */}
      {c.byPersona.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Zap className="h-3 w-3" />
            Per-persona acceptable price corridor
          </div>
          <div className="space-y-3">
            {c.byPersona.map((p, i) => {
              const psym = currencySymbol(p.currency)
              const psum = p.prices
              const max = Math.max(psum.tooCheap, psum.bargain, psum.expensive, psum.tooExpensive, 1)
              // anchor bargain → expensive as the green optimal corridor
              return (
                <div key={p.persona + i} className="rounded-lg border border-border/70 bg-card/40 p-4">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="text-[12.5px] font-semibold text-foreground">
                      {p.persona}
                    </div>
                    <div className="text-[10.5px] text-muted-foreground">
                      {PERIOD[p.period]?.replace("/", "per ").trim() ?? p.period}
                    </div>
                  </div>
                  {/* horizontal price band */}
                  <div className="relative mb-2 h-7 rounded-md border border-border/60 bg-muted/30">
                    {/* optimal corridor */}
                    <div
                      className="absolute inset-y-0 rounded-md bg-emerald-500/15"
                      style={{
                        left:  `${(psum.bargain    / max) * 100}%`,
                        right: `${100 - (psum.expensive / max) * 100}%`,
                      }}
                    />
                    {/* markers */}
                    <PriceMarker label="too cheap"    pct={(psum.tooCheap     / max) * 100} sym={psym} value={psum.tooCheap}     tone="text-red-500" />
                    <PriceMarker label="bargain"      pct={(psum.bargain      / max) * 100} sym={psym} value={psum.bargain}      tone="text-emerald-600" />
                    <PriceMarker label="expensive"    pct={(psum.expensive    / max) * 100} sym={psym} value={psum.expensive}    tone="text-amber-600" />
                    <PriceMarker label="too expensive" pct={(psum.tooExpensive / max) * 100} sym={psym} value={psum.tooExpensive} tone="text-red-600" />
                  </div>
                  {p.reasoning && (
                    <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                      {renderMd(p.reasoning)}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* 4 · Disclaimer */}
      {c.disclaimer && (
        <p className="rounded-md border border-border/50 bg-muted/30 px-3 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
          <span className="font-semibold">Note: </span>
          {c.disclaimer}
        </p>
      )}
    </div>
  )
}

// ─── helpers ──────────────────────────────────────────────────────────

function PriceMarker({
  label, pct, sym, value, tone,
}: {
  label: string
  pct: number
  sym: string
  value: number
  tone: string
}) {
  return (
    <div
      className="group absolute top-0 bottom-0 flex flex-col items-center"
      style={{ left: `${Math.max(0, Math.min(98, pct))}%` }}
      title={`${label}: ${sym}${value.toLocaleString()}`}
    >
      <span className={`mt-0.5 h-full w-px ${tone.includes("emerald") ? "bg-emerald-500/70" : tone.includes("amber") ? "bg-amber-500/70" : "bg-red-500/70"}`} />
      <span className={`absolute -bottom-4 -translate-x-1/2 whitespace-nowrap text-[9px] font-bold tabular-nums opacity-0 group-hover:opacity-100 ${tone}`}>
        {sym}{value}
      </span>
    </div>
  )
}

function rangePct(value: number, lo: number, hi: number) {
  if (hi <= lo) return 50
  return Math.max(0, Math.min(100, ((value - lo) / (hi - lo)) * 100))
}

function currencySymbol(ccy: string): string {
  return ccy === "USD" ? "$"
       : ccy === "EUR" ? "€"
       : ccy === "INR" ? "₹"
       : ccy === "GBP" ? "£"
       : ccy + " "
}
