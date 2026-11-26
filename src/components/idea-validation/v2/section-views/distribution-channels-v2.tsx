"use client"

import { motion } from "motion/react"
import {
  Activity, ArrowRight, ChevronRight, Clock, Coins, MinusCircle, Sparkles, Target,
  Zap,
} from "lucide-react"
import type { DistributionChannelsContent } from "@/lib/idea-validation/sections/distribution-channels"
import { renderMd } from "../md"

/**
 * Distribution Channels — premium magazine view.
 *
 * Layout:
 *  1. Primary channel hero strip — single named channel + rationale.
 *  2. Channel cards (up to N): viability pill, CAC + acquisition rate +
 *     time-to-first-result + founder effort metadata, rationale, top
 *     "first actions" bullets.
 *  3. Sequencing timeline — which channels stack on after which.
 *  4. Defer list — channels NOT to chase yet.
 */

interface Props { content: unknown }

const VIABILITY: Record<string, { text: string; tone: string }> = {
  high:    { text: "High viability",    tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30" },
  medium:  { text: "Medium viability",  tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30" },
  low:     { text: "Low viability",     tone: "text-orange-600 bg-orange-500/[0.08] border-orange-500/30" },
  blocker: { text: "Blocker",           tone: "text-red-600 bg-red-500/[0.08] border-red-500/30" },
}

const EFFORT: Record<string, { text: string; pct: number; tone: string }> = {
  light:  { text: "Light effort",  pct: 25, tone: "text-emerald-600" },
  medium: { text: "Medium effort", pct: 60, tone: "text-amber-600" },
  heavy:  { text: "Heavy effort",  pct: 95, tone: "text-red-600" },
}

export function DistributionChannelsV2({ content }: Props) {
  const c = content as DistributionChannelsContent | null
  if (!c) return null

  // The cast above is a promise, not a guarantee: `content` is whatever the
  // generator wrote, and an optional array it chose to omit used to take the
  // whole page down with "Cannot read properties of undefined". Normalise once,
  // then render from these.
  const channels   = Array.isArray(c.channels)   ? c.channels   : []
  const sequencing = Array.isArray(c.sequencing) ? c.sequencing : []
  const defer      = Array.isArray(c.defer)      ? c.defer      : []

  // Rank channels by viability priority for visual sort.
  const order = { high: 0, medium: 1, low: 2, blocker: 3 } as const
  const sorted = [...channels].sort(
    (a, b) => (order[a.viability] ?? 1) - (order[b.viability] ?? 1)
  )

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Primary channel */}
      {c.primaryChannel && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
        >
          <div className="flex items-start gap-2">
            <Target className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-primary">
                Primary channel · ship first
              </div>
              <p className="mt-0.5 text-[14px] font-semibold leading-tight text-foreground">
                {c.primaryChannel}
              </p>
              {c.primaryRationale && (
                <p className="mt-1 text-[12px] leading-relaxed text-foreground/85">
                  {renderMd(c.primaryRationale)}
                </p>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* 2 · Channel cards */}
      {sorted.length > 0 && (
        <div>
          <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            All viable channels · {sorted.length}
          </div>
          <div className="space-y-2.5">
            {sorted.map((ch, i) => {
              const v = VIABILITY[ch.viability] ?? VIABILITY.medium
              const ef = EFFORT[ch.founderEffort] ?? EFFORT.medium
              return (
                <motion.div
                  key={ch.channel + i}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: i * 0.05 }}
                  className="rounded-lg border border-border/70 bg-card/60 p-4"
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <h4 className="text-[13.5px] font-semibold leading-tight text-foreground">
                      {ch.channel}
                    </h4>
                    <span className={`inline-flex flex-shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${v.tone}`}>
                      {v.text}
                    </span>
                  </div>

                  {/* Stat row */}
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    <ChannelStat icon={Coins} label="CAC"            value={ch.cacEstimate} />
                    <ChannelStat icon={Activity} label="Rate"        value={ch.acquisitionRate} />
                    <ChannelStat icon={Clock} label="Time to result" value={ch.timeToFirstResult} />
                    <div className="rounded-md border border-border/60 bg-muted/30 px-2 py-1.5">
                      <div className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.08em] opacity-70">
                        <Zap className="h-2.5 w-2.5" />
                        Effort
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted/60">
                          <div
                            className={`h-full ${
                              ef.tone.includes("emerald") ? "bg-emerald-500"
                              : ef.tone.includes("amber") ? "bg-amber-500"
                              : "bg-red-500"
                            }`}
                            style={{ width: `${ef.pct}%` }}
                          />
                        </div>
                        <span className={`text-[10px] font-semibold ${ef.tone}`}>
                          {ch.founderEffort}
                        </span>
                      </div>
                    </div>
                  </div>

                  {ch.rationale && (
                    <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
                      {renderMd(ch.rationale)}
                    </p>
                  )}

                  {ch.firstActions.length > 0 && (
                    <div className="mt-2.5">
                      <div className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                        First actions · Monday morning
                      </div>
                      <ul className="space-y-0.5">
                        {ch.firstActions.slice(0, 4).map((a, k) => (
                          <li key={k} className="flex items-start gap-1.5 text-[11.5px] leading-relaxed text-foreground/85">
                            <ChevronRight className="mt-0.5 h-3 w-3 flex-shrink-0 text-primary/70" />
                            {a}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </motion.div>
              )
            })}
          </div>
        </div>
      )}

      {/* 3 · Sequencing */}
      {sequencing.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Sparkles className="h-3 w-3" />
            Stacking order
          </div>
          <div className="rounded-lg border border-border/60 bg-card/40 p-4">
            <ul className="space-y-2">
              {sequencing.map((s, i) => (
                <li key={i} className="flex items-start gap-2">
                  <div className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/[0.08] text-[9px] font-bold tabular-nums text-primary">
                    {i + 2}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[12.5px] font-semibold text-foreground">
                      {s.channel}
                    </span>
                    {s.addAfter && (
                      <p className="mt-0.5 flex items-start gap-1 text-[11.5px] leading-relaxed text-muted-foreground">
                        <ArrowRight className="mt-0.5 h-2.5 w-2.5 flex-shrink-0" />
                        Add after · {s.addAfter}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* 4 · Defer */}
      {defer.length > 0 && (
        <div className="rounded-md border border-red-500/25 bg-red-500/[0.04] p-3">
          <div className="mb-1 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-red-600/80">
            <MinusCircle className="h-2.5 w-2.5" />
            Defer · don&apos;t chase yet
          </div>
          <div className="flex flex-wrap gap-1.5">
            {defer.map((d, i) => (
              <span
                key={i}
                className="rounded-full border border-red-500/25 bg-background/40 px-2 py-0.5 text-[11px] text-red-700/85"
              >
                {d}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ChannelStat({
  icon: Icon, label, value,
}: {
  icon: React.ElementType
  label: string
  value: string
}) {
  return (
    <div className="rounded-md border border-border/60 bg-muted/30 px-2 py-1.5">
      <div className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.08em] opacity-70">
        <Icon className="h-2.5 w-2.5" />
        {label}
      </div>
      <div className="mt-0.5 text-[11px] font-semibold leading-tight text-foreground/90 line-clamp-2">
        {value}
      </div>
    </div>
  )
}
