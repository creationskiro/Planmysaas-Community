"use client"

import { motion } from "motion/react"
import { AlertTriangle, ArrowUp, ChevronRight, Shield, TrendingUp, Zap } from "lucide-react"
import type { FounderMarketFitContent } from "@/lib/idea-validation/sections/founder-market-fit"

interface Props { content: unknown }

const BAND: Record<string, { text: string; hex: string; tone: string }> = {
  strong:   { text: "Strong fit",   hex: "#16a34a", tone: "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700" },
  moderate: { text: "Moderate fit", hex: "#f59e0b", tone: "border-amber-500/30 bg-amber-500/[0.06] text-amber-700" },
  weak:     { text: "Weak fit",     hex: "#ea580c", tone: "border-orange-500/30 bg-orange-500/[0.06] text-orange-700" },
  mismatch: { text: "Mismatch",     hex: "#dc2626", tone: "border-red-500/30 bg-red-500/[0.06] text-red-700" },
}

const GAP_IMPACT: Record<string, string> = {
  minor:    "border-slate-400/30 text-slate-600 bg-slate-400/[0.08]",
  moderate: "border-amber-500/30 text-amber-600 bg-amber-500/[0.08]",
  major:    "border-red-500/30 text-red-600 bg-red-500/[0.08]",
}

export function FounderMarketFitV2({ content }: Props) {
  const c = content as FounderMarketFitContent | null
  if (!c) return null

  const band = BAND[c.band] ?? BAND.moderate

  return (
    <div className="flex flex-col gap-6">
      {/* Score hero */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`rounded-xl border px-5 py-4 ${band.tone}`}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[110px_1fr] sm:items-center">
          <div className="relative inline-flex h-[110px] w-[110px] flex-shrink-0 items-center justify-center">
            <svg width={110} height={110} viewBox="0 0 110 110" className="-rotate-90">
              <circle cx="55" cy="55" r="44" fill="none" stroke="currentColor" strokeOpacity={0.12} strokeWidth={9} />
              <motion.circle
                cx="55" cy="55" r="44" fill="none"
                stroke={band.hex} strokeWidth={9} strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 44}
                initial={{ strokeDashoffset: 2 * Math.PI * 44 }}
                animate={{ strokeDashoffset: 2 * Math.PI * 44 - (c.score / 100) * 2 * Math.PI * 44 }}
                transition={{ duration: 1.0, ease: [0.16, 1, 0.3, 1] }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[28px] font-bold tabular-nums leading-none" style={{ color: band.hex }}>{c.score}</span>
              <span className="text-[10px] font-medium opacity-70">/ 100</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] opacity-70">Founder–Market Fit · {band.text}</div>
            <p className="mt-2 text-[14px] leading-relaxed text-foreground">{c.verdict}</p>
            {c.vsAlternatives && (
              <p className="mt-2 text-[13px] leading-relaxed opacity-80">{c.vsAlternatives}</p>
            )}
          </div>
        </div>
      </motion.div>

      {/* Strengths */}
      {c.strengths.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <Shield className="h-3.5 w-3.5 text-emerald-600" />
            Strengths · {c.strengths.length}
          </div>
          <div className="space-y-3">
            {c.strengths.map((s, i) => (
              <motion.div key={i}
                initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] p-4"
              >
                <div className="mb-1.5 text-[13.5px] font-semibold text-foreground">{s.area}</div>
                {s.evidence && <p className="mb-2 text-[12px] italic text-muted-foreground">{s.evidence}</p>}
                <div className="flex items-start gap-1.5 text-[13px] leading-relaxed text-emerald-700/90">
                  <TrendingUp className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                  {s.leverage}
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Gaps */}
      {c.gaps.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
            Gaps to close · {c.gaps.length}
          </div>
          <div className="space-y-3">
            {c.gaps.map((g, i) => (
              <div key={i} className="rounded-lg border border-border/70 bg-card/60 p-4">
                <div className="mb-1.5 flex items-center gap-2">
                  <span className="text-[13.5px] font-semibold text-foreground">{g.area}</span>
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${GAP_IMPACT[g.impact] ?? GAP_IMPACT.moderate}`}>
                    {g.impact}
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed text-foreground/80">{g.fix}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Red flags */}
      {c.redFlags.length > 0 && (
        <div className="rounded-lg border border-red-500/25 bg-red-500/[0.04] p-4">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-red-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            Red flags
          </div>
          <ul className="space-y-2">
            {c.redFlags.map((f, i) => (
              <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-red-800/85">
                <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-red-500" />
                {f}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* What would raise score */}
      {c.whatWouldRaiseScore.length > 0 && (
        <div className="rounded-lg border border-primary/25 bg-primary/[0.05] p-4">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-primary">
            <ArrowUp className="h-3.5 w-3.5" />
            What would raise this score
          </div>
          <ul className="space-y-2.5">
            {c.whatWouldRaiseScore.map((w, i) => (
              <li key={i} className="flex items-start gap-2 text-[13.5px] leading-relaxed text-foreground/85">
                <ChevronRight className="mt-1 h-3.5 w-3.5 flex-shrink-0 text-primary/60" />
                {w}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
