"use client"

import { motion } from "motion/react"
import {
  ArrowUpRight, Building2, Crosshair, ExternalLink, Lightbulb, Sparkles, TrendingUp,
  Users,
} from "lucide-react"
import type { CompetitiveLandscapeContent } from "@/lib/idea-validation/sections/competitive-landscape"
import { renderMd } from "../md"
import { SvgScatter } from "./_svg-scatter"

/**
 * Competitive Landscape — premium magazine view.
 *
 * Visual hierarchy:
 *  1. Headline insight (highlighted brand strip) + competitive
 *     intensity pill.
 *  2. Positioning scatter chart — competitors plotted by traffic
 *     (X, log-ish bucketed via Recharts) vs opportunity score (Y).
 *     Bubble size = entry price band. Tier (direct/adjacent/substitute)
 *     drives bubble colour. Custom tooltip shows competitor name +
 *     metrics.
 *  3. Top 3 competitors deep-dive — name, tier, one-liner, pricing
 *     entry, strengths (green bullets) + weaknesses (red bullets).
 *  4. Whitespace gaps cards — what's unclaimed and why.
 *  5. Market patterns list — emerging dynamics with implications.
 */

interface Props { content: unknown }

const TIER_META: Record<string, { label: string; color: string; chip: string }> = {
  direct:     { label: "Direct",     color: "#dc2626", chip: "text-red-600 bg-red-500/[0.08] border-red-500/30" },
  adjacent:   { label: "Adjacent",   color: "#f59e0b", chip: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30" },
  substitute: { label: "Substitute", color: "#0ea5e9", chip: "text-sky-600 bg-sky-500/[0.08] border-sky-500/30" },
  manual:     { label: "Manual",     color: "#64748b", chip: "text-slate-600 bg-slate-500/[0.08] border-slate-500/30" },
}

const INTENSITY: Record<string, { text: string; tone: string }> = {
  "low":       { text: "Low intensity · 1-2 weak players",      tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30" },
  "medium":    { text: "Medium intensity · 3-5 players",         tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30" },
  "high":      { text: "High intensity · 6+ funded competitors", tone: "text-orange-600 bg-orange-500/[0.08] border-orange-500/30" },
  "red-ocean": { text: "Red ocean · saturated",                  tone: "text-red-600 bg-red-500/[0.08] border-red-500/30" },
}

export function CompetitiveLandscapeV2({ content }: Props) {
  const c = content as CompetitiveLandscapeContent | null
  if (!c) return null

  const intensity = INTENSITY[c.competitiveIntensity] ?? INTENSITY.medium
  const headline = c.headlineInsight

  // Scatter data — opportunity (Y) vs traffic (X, log-bucketed).
  // Traffic null → 1 so log doesn't NaN; renders near the X origin.
  // pricing + estimatedTraffic are nullable on the schema so we
  // defensively short-circuit at every access.
  const scatterData = c.competitors.map((comp) => ({
    name:       comp.name,
    tier:       comp.tier,
    color:      TIER_META[comp.tier]?.color ?? "#64748b",
    x:          comp.estimatedTraffic?.monthly ?? 1,
    y:          comp.opportunityScore,
    z:          (comp.pricing?.entryPrice ?? 0) + 1, // bubble size, +1 so 0-price still renders
    pricing:    comp.pricing?.entryPrice ?? null,
    pricingModel: comp.pricing?.model ?? "",
    currency:   comp.pricing?.currency ?? "USD",
    oneLiner:   comp.oneLiner,
  }))

  // Sort by opportunity score desc, then traffic asc — surface the
  // "weak but visible" competitors first (your best attack lanes).
  const topThree = [...c.competitors]
    .sort((a, b) =>
      (b.opportunityScore - a.opportunityScore) ||
      ((a.estimatedTraffic?.monthly ?? 0) - (b.estimatedTraffic?.monthly ?? 0))
    )
    .slice(0, 3)

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Headline + intensity */}
      {headline && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
        >
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary" />
            <p className="text-[13.5px] font-medium leading-relaxed text-foreground">
              {renderMd(headline)}
            </p>
          </div>
        </motion.div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.08em] ${intensity.tone}`}>
          {intensity.text}
        </span>
        <span className="text-[11px] text-muted-foreground">
          {c.competitors.length} competitor{c.competitors.length !== 1 ? "s" : ""} mapped
        </span>
      </div>

      {/* 2 · Positioning scatter */}
      {scatterData.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border/60 bg-background/40 p-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
              Positioning · opportunity score vs monthly traffic
            </span>
          </div>
          {(() => {
            const xMax = Math.max(...scatterData.map((d) => d.x), 1)
            const zMax = Math.max(...scatterData.map((d) => d.z), 1)
            const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
              const v = Math.round(xMax * f)
              return { value: v, label: fmtTraffic(v) }
            })
            return (
              <SvgScatter
                points={scatterData.map((d) => ({
                  x: d.x, y: d.y, color: d.color,
                  r: 5 + (d.z / zMax) * 5,
                  label: `${d.name} · ${TIER_META[d.tier]?.label ?? d.tier} · Opp ${d.y}/10 · ${fmtTraffic(d.x)}/mo`,
                }))}
                xDomain={[0, xMax]}
                yDomain={[0, 10]}
                xTicks={xTicks}
                yTicks={[0, 2.5, 5, 7.5, 10].map((v) => ({ value: v, label: String(v) }))}
                xLabel="Traffic / mo →"
                yLabel="Opportunity ↑"
                height={220}
              />
            )
          })()}
          {/* legend */}
          <div className="mt-1 flex flex-wrap items-center gap-2 px-1">
            {Object.entries(TIER_META).map(([k, m]) => (
              <span key={k} className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
                <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: m.color }} />
                {m.label}
              </span>
            ))}
            <span className="ml-auto text-[10px] text-muted-foreground opacity-70">
              Bubble size · entry price
            </span>
          </div>
        </div>
      )}

      {/* 3 · Top 3 competitors deep-dive */}
      {topThree.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Crosshair className="h-3 w-3" />
            Top targets · highest opportunity
          </div>
          <div className="space-y-2.5">
            {topThree.map((comp, i) => {
              const tier = TIER_META[comp.tier] ?? TIER_META.adjacent
              const Wrapper = comp.url ? "a" : "div"
              return (
                <motion.div
                  key={comp.name + i}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, delay: i * 0.06 }}
                >
                  <Wrapper
                    {...(comp.url ? { href: comp.url, target: "_blank", rel: "noreferrer noopener" } : {})}
                    className="group block rounded-lg border border-border/70 bg-card/60 p-4 transition hover:border-primary/35"
                  >
                    <div className="mb-1.5 flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-[14px] font-semibold leading-tight text-foreground">
                            {comp.name}
                          </h4>
                          {comp.url && (
                            <ExternalLink className="h-3 w-3 text-muted-foreground opacity-60 transition group-hover:text-primary group-hover:opacity-100" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[13.5px] leading-relaxed text-muted-foreground line-clamp-2">
                          {renderMd(comp.oneLiner)}
                        </p>
                      </div>
                      <span className={`inline-flex flex-shrink-0 items-center rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em] ${tier.chip}`}>
                        {tier.label}
                      </span>
                    </div>

                    {/* Stat sub-row */}
                    <div className="mt-2 flex flex-wrap gap-1.5 text-[10.5px]">
                      <Stat label="Opp" value={`${comp.opportunityScore}/10`} accent />
                      {comp.estimatedTraffic?.monthly != null && (
                        <Stat label="Traffic" value={`${fmtTraffic(comp.estimatedTraffic.monthly)}/mo`} icon={TrendingUp} />
                      )}
                      {comp.pricing?.entryPrice != null && (
                        <Stat label="Entry" value={`${fmtPrice(comp.pricing.entryPrice, comp.pricing.currency)} ${comp.pricing.model}`.trim()} />
                      )}
                      {comp.fundingStage && <Stat label="Funding" value={comp.fundingStage} />}
                      {comp.estimatedEmployees && <Stat label="Team" value={comp.estimatedEmployees} icon={Users} />}
                      {comp.foundedYear && <Stat label="Founded" value={String(comp.foundedYear)} icon={Building2} />}
                    </div>

                    {/* Strengths + Weaknesses */}
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {comp.strengths.length > 0 && (
                        <div>
                          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.1em] text-emerald-600/80">
                            Strengths
                          </div>
                          <ul className="space-y-2">
                            {comp.strengths.slice(0, 3).map((s, k) => (
                              <li key={k} className="flex items-start gap-1.5 text-[13.5px] leading-relaxed text-foreground/80">
                                <span className="mt-1 inline-block h-1 w-1 flex-shrink-0 rounded-full bg-emerald-500" />
                                {s}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {comp.weaknesses.length > 0 && (
                        <div>
                          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.1em] text-red-600/80">
                            Weaknesses · your attack lane
                          </div>
                          <ul className="space-y-2">
                            {comp.weaknesses.slice(0, 3).map((w, k) => (
                              <li key={k} className="flex items-start gap-1.5 text-[13.5px] leading-relaxed text-foreground/80">
                                <span className="mt-1 inline-block h-1 w-1 flex-shrink-0 rounded-full bg-red-500" />
                                {w}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </Wrapper>
                </motion.div>
              )
            })}
          </div>
        </div>
      )}

      {/* 4 · Whitespace gaps */}
      {c.whitespace.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <Lightbulb className="h-3 w-3" />
            Whitespace · what no-one owns
          </div>
          <div className="space-y-2">
            {c.whitespace.map((w, i) => (
              <div key={i} className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] p-4">
                <p className="text-[13.5px] font-semibold leading-relaxed text-emerald-900">
                  {w.gap}
                </p>
                <p className="mt-1 text-[13.5px] leading-relaxed text-foreground/75">
                  <span className="font-semibold text-emerald-700/80">Why unclaimed: </span>
                  {renderMd(w.whyUnclaimed)}
                </p>
                {w.sizeEstimate && (
                  <p className="mt-1 text-[11px] italic text-muted-foreground">
                    Estimated size · {w.sizeEstimate}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5 · Market patterns */}
      {c.marketPatterns.length > 0 && (
        <div>
          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Market patterns
          </div>
          <ul className="space-y-2">
            {c.marketPatterns.map((p, i) => (
              <li key={i} className="flex items-start gap-2 rounded-md border border-border/60 bg-card/40 p-2.5">
                <ArrowUpRight className="mt-0.5 h-3 w-3 flex-shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold leading-relaxed text-foreground">
                    {p.pattern}
                  </p>
                  <p className="mt-0.5 text-[13.5px] leading-relaxed text-muted-foreground">
                    {renderMd(p.implication)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Intensity reasoning footer */}
      {c.competitiveIntensityReasoning && (
        <p className="text-[13.5px] leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground/80">Why this intensity: </span>
          {renderMd(c.competitiveIntensityReasoning)}
        </p>
      )}
    </div>
  )
}

// ─── helpers ──────────────────────────────────────────────────────────

function Stat({
  label, value, icon: Icon, accent,
}: {
  label: string
  value: string
  icon?: React.ElementType
  accent?: boolean
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${
        accent
          ? "border-primary/35 bg-primary/[0.08] text-primary"
          : "border-border bg-muted/40 text-foreground/80"
      }`}
    >
      <span className="text-[9px] font-bold uppercase tracking-[0.08em] opacity-70">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
      {Icon && <Icon className="h-2.5 w-2.5 opacity-70" />}
    </span>
  )
}

function fmtTraffic(v: number): string {
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`
  return v.toFixed(0)
}

function fmtPrice(v: number, ccy = "USD"): string {
  const sym = ccy === "USD" ? "$" : ccy === "EUR" ? "€" : ccy === "INR" ? "₹" : ""
  if (v === 0) return "Free"
  if (v >= 1e3) return `${sym}${(v / 1e3).toFixed(1)}K`
  return `${sym}${v.toFixed(0)}`
}
