"use client"

import { motion } from "motion/react"
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { ArrowUpRight, ExternalLink, Sparkles, TrendingUp } from "lucide-react"
import type { TamSamSomContent } from "@/lib/idea-validation/sections/tam-sam-som"
import { renderMd } from "../md"

/**
 * TAM / SAM / SOM — premium magazine view.
 *
 * Layout:
 *  1. Headline insight (highlighted strip) — if present.
 *  2. Three-bar Recharts visualization with USD-formatted labels.
 *  3. Market maturity + growth rate stat row.
 *  4. Methodology cards (SAM + SOM) — each shows how the number was derived.
 *  5. Citation chip row at the bottom.
 *
 * Density tuned for the 2-column grid: ~28-32rem column width. The chart
 * scales with container; everything else stays compact.
 */

interface Props { content: unknown }

const TIER_TONE = {
  tam: { fill: "var(--accent)",          label: "TAM", note: "Total Addressable" },
  sam: { fill: "rgba(255,122,0,0.55)",   label: "SAM", note: "Serviceable Available" },
  som: { fill: "rgba(255,122,0,0.30)",   label: "SOM", note: "Serviceable Obtainable" },
} as const

const MATURITY_LABEL: Record<string, { text: string; tone: string }> = {
  nascent:    { text: "Nascent",    tone: "text-sky-600 bg-sky-500/[0.08] border-sky-500/30" },
  growing:    { text: "Growing",    tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30" },
  mature:     { text: "Mature",     tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30" },
  saturated:  { text: "Saturated",  tone: "text-orange-600 bg-orange-500/[0.08] border-orange-500/30" },
  declining:  { text: "Declining",  tone: "text-red-600 bg-red-500/[0.08] border-red-500/30" },
}

const CONFIDENCE_LABEL: Record<string, { text: string; tone: string }> = {
  high:   { text: "High confidence",   tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30" },
  medium: { text: "Medium confidence", tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30" },
  low:    { text: "Low confidence",    tone: "text-red-600 bg-red-500/[0.08] border-red-500/30" },
}

export function TamSamSomV2({ content }: Props) {
  const c = content as TamSamSomContent | null
  if (!c) return null

  const chartData = [
    { name: TIER_TONE.tam.label, value: c.topDown.tam.value, note: TIER_TONE.tam.note, tone: TIER_TONE.tam.fill },
    { name: TIER_TONE.sam.label, value: c.topDown.sam.value, note: TIER_TONE.sam.note, tone: TIER_TONE.sam.fill },
    { name: TIER_TONE.som.label, value: c.topDown.som.value, note: TIER_TONE.som.note, tone: TIER_TONE.som.fill },
  ]

  const headline = (c as { headlineInsight?: string }).headlineInsight
  const maturity = MATURITY_LABEL[c.marketMaturity] ?? MATURITY_LABEL.growing
  const conf = CONFIDENCE_LABEL[c.confidence] ?? CONFIDENCE_LABEL.medium

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Headline */}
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
              {headline}
            </p>
          </div>
        </motion.div>
      )}

      {/* 2 · Bar chart */}
      <div className="overflow-hidden rounded-lg border border-border/60 bg-background/40 p-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Market size · {c.topDown.tam.currency || "USD"} {c.topDown.tam.unit ? `· ${c.topDown.tam.unit}` : ""}
          </span>
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${conf.tone}`}>
            {conf.text}
          </span>
        </div>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 8, bottom: 4, left: 0 }}
            barCategoryGap={28}
          >
            <XAxis
              dataKey="name"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fontWeight: 700, fill: "var(--muted-fg)" }}
            />
            <YAxis
              tickFormatter={(v) => fmtMoney(v as number)}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 10, fill: "var(--muted-fg)" }}
              width={50}
            />
            <Tooltip
              cursor={{ fill: "rgba(255,122,0,0.08)" }}
              contentStyle={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                fontSize: 12,
                padding: "8px 12px",
              }}
              formatter={(v, _key, p) => {
                const num = typeof v === "number" ? v : Number(v) || 0
                const note = (p?.payload as { note?: string } | undefined)?.note ?? ""
                return [fmtMoney(num), note]
              }}
            />
            <Bar dataKey="value" radius={[6, 6, 0, 0]}>
              {chartData.map((d, i) => (
                <Cell key={i} fill={d.tone} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* 3 · Stat row: maturity + growth + SOM achievable */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <StatBlock
          label="Market maturity"
          value={maturity.text}
          toneCls={maturity.tone}
        />
        <StatBlock
          label="Growth rate / yr"
          value={`${c.growthSignal.rateAnnualPct.toFixed(1)}%`}
          icon={TrendingUp}
          toneCls={c.growthSignal.rateAnnualPct >= 8
            ? "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30"
            : "text-foreground/70 bg-muted/40 border-border"}
        />
        <StatBlock
          label="SOM as % of SAM"
          value={`${c.topDown.som.achievablePercent.toFixed(1)}%`}
          toneCls="text-foreground/70 bg-muted/40 border-border"
        />
      </div>

      {/* 4 · Methodology cards */}
      <div className="space-y-2.5">
        <div className="rounded-lg border border-border/60 bg-card/60 p-4">
          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            SAM methodology
          </div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">
            {c.topDown.sam.methodology}
          </p>
        </div>
        <div className="rounded-lg border border-border/60 bg-card/60 p-4">
          <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            SOM methodology
          </div>
          <p className="text-[13.5px] leading-relaxed text-foreground/85">
            {c.topDown.som.methodology}
          </p>
        </div>
      </div>

      {/* 5 · Confidence reasoning + sources */}
      {c.confidenceReasoning && (
        <p className="text-[13.5px] leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground/80">Why this confidence: </span>
          {c.confidenceReasoning}
        </p>
      )}

      <SourceChips
        sources={[
          { label: "TAM", source: c.topDown.tam.source },
          { label: "SAM", source: c.topDown.sam.source },
          { label: "SOM", source: c.topDown.som.source },
          { label: "Growth", source: c.growthSignal.source },
        ]}
      />
    </div>
  )
}

// ─── helpers ──────────────────────────────────────────────────────────

function StatBlock({
  label, value, icon: Icon, toneCls,
}: {
  label: string
  value: string
  icon?: React.ElementType
  toneCls: string
}) {
  return (
    <div className={`rounded-lg border px-3 py-2.5 ${toneCls}`}>
      <div className="text-[9.5px] font-bold uppercase tracking-[0.12em] opacity-70">
        {label}
      </div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="text-[15px] font-bold tabular-nums leading-none">{value}</span>
        {Icon && <Icon className="h-3 w-3 opacity-70" />}
      </div>
    </div>
  )
}

function SourceChips({
  sources,
}: {
  sources: Array<{ label: string; source: { url?: string; title?: string; sourceType: string } | undefined }>
}) {
  const real = sources.filter((s) => s.source && (s.source.url || s.source.title))
  if (real.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
        Sources:
      </span>
      {real.map((s, i) => {
        const title = s.source?.title?.slice(0, 32) ?? s.label
        const url = s.source?.url
        const inner = (
          <span className="inline-flex items-center gap-1 text-[11px]">
            <span className="font-semibold opacity-70">{s.label}:</span>
            <span>{title}</span>
            {url && <ExternalLink className="h-2.5 w-2.5 opacity-70" />}
          </span>
        )
        return url ? (
          <a
            key={i}
            href={url}
            target="_blank"
            rel="noreferrer noopener"
            className="rounded-full border border-border bg-muted/40 px-2 py-0.5 transition hover:border-primary/40 hover:bg-primary/[0.06] hover:text-primary"
          >
            {inner}
          </a>
        ) : (
          <span key={i} className="rounded-full border border-border bg-muted/40 px-2 py-0.5">
            {inner}
          </span>
        )
      })}
    </div>
  )
}

function fmtMoney(v: number): string {
  if (v >= 1e12) return `$${(v / 1e12).toFixed(1)}T`
  if (v >= 1e9)  return `$${(v / 1e9).toFixed(1)}B`
  if (v >= 1e6)  return `$${(v / 1e6).toFixed(1)}M`
  if (v >= 1e3)  return `$${(v / 1e3).toFixed(1)}K`
  return `$${v.toFixed(0)}`
}
