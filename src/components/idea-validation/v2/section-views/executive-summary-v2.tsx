"use client"

import { motion } from "motion/react"
import {
  AlertTriangle, ArrowRight, Calendar, Coins, Compass, MapPin, Megaphone,
  PiggyBank, Sparkles, Target, TrendingUp, Users,
} from "lucide-react"
import type { ExecutiveSummaryContent } from "@/lib/idea-validation/sections/executive-summary"
import { renderMd } from "../md"

/**
 * Executive Summary — premium magazine view (pitch-ready).
 *
 * Layout:
 *  1. Elevator pitch (highlighted strip, big text).
 *  2. Key-metrics grid (TAM · SAM · SOM · Price · Channel · Timeline).
 *     Each metric a tone-coded stat block.
 *  3. The four narrative quadrants (Problem & Market · Product & Edge ·
 *     Economics & GTM · Risks & Next) as a 2×2 grid.
 *  4. Flags for diligence (amber callout).
 *  5. Ask line (if present, brand-orange CTA strip).
 */

interface Props { content: unknown }

export function ExecutiveSummaryV2({ content }: Props) {
  const c = content as ExecutiveSummaryContent | null
  if (!c) return null

  const metrics = c.keyMetrics
  const definedMetrics = [
    metrics.tam,
    metrics.sam,
    metrics.som,
    metrics.targetPrice,
    metrics.primaryChannel,
    metrics.timeline,
  ].filter(Boolean).length

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Elevator pitch */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
      >
        <div className="flex items-start gap-2">
          <Sparkles className="mt-1 h-4 w-4 flex-shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-primary">
              Elevator pitch
            </div>
            <p className="mt-1 text-[15px] font-medium leading-relaxed text-foreground">
              {renderMd(c.elevatorPitch)}
            </p>
          </div>
        </div>
      </motion.div>

      {/* 2 · Key metrics */}
      {definedMetrics > 0 && (
        <div>
          <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Key metrics at a glance
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {metrics.tam        && <MetricBlock icon={TrendingUp} label="TAM" value={metrics.tam} />}
            {metrics.sam        && <MetricBlock icon={Target}     label="SAM" value={metrics.sam} />}
            {metrics.som        && <MetricBlock icon={MapPin}     label="SOM" value={metrics.som} />}
            {metrics.targetPrice && <MetricBlock icon={Coins}     label="Target price" value={metrics.targetPrice} />}
            {metrics.primaryChannel && <MetricBlock icon={Megaphone} label="Channel" value={metrics.primaryChannel} />}
            {metrics.timeline   && <MetricBlock icon={Calendar}   label="Timeline" value={metrics.timeline} />}
          </div>
        </div>
      )}

      {/* 3 · Four narrative quadrants */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        <NarrativeCard icon={Users}     title="Problem & Market" body={c.narrative.problemAndMarket}    tone="sky" />
        <NarrativeCard icon={Sparkles}  title="Product & Edge"    body={c.narrative.productAndEdge}      tone="violet" />
        <NarrativeCard icon={PiggyBank} title="Economics & GTM"   body={c.narrative.economicsAndGoToMarket} tone="emerald" />
        <NarrativeCard icon={AlertTriangle} title="Risks & Next"  body={c.narrative.risksAndNext}        tone="amber" />
      </div>

      {/* 4 · Diligence flags */}
      {c.flagsForDiligence.length > 0 && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/[0.05] p-4">
          <div className="mb-1 flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-amber-700">
            <AlertTriangle className="h-3 w-3" />
            Flags for diligence
          </div>
          <ul className="space-y-1">
            {c.flagsForDiligence.map((f, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[13px] leading-relaxed text-amber-900/85">
                <ArrowRight className="mt-0.5 h-3 w-3 flex-shrink-0" />
                {f}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 5 · Ask line */}
      {c.askLine && (
        <div className="rounded-lg border border-primary/30 bg-primary/[0.08] p-4">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-primary" />
            <div>
              <div className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-primary">
                The ask
              </div>
              <p className="mt-0.5 text-[14px] font-semibold leading-relaxed text-foreground">
                {renderMd(c.askLine)}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── helpers ──────────────────────────────────────────────────────────

function MetricBlock({
  icon: Icon, label, value,
}: {
  icon: React.ElementType
  label: string
  value: string
}) {
  return (
    <div className="rounded-lg border border-border/70 bg-card/60 p-2.5">
      <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
        <Icon className="h-2.5 w-2.5" />
        {label}
      </div>
      <div className="mt-0.5 text-[13px] font-bold leading-tight tabular-nums text-foreground">
        {value}
      </div>
    </div>
  )
}

const TONE_CSS: Record<string, { border: string; bg: string; chip: string }> = {
  sky:     { border: "border-sky-500/25",     bg: "bg-sky-500/[0.04]",     chip: "text-sky-700" },
  violet:  { border: "border-violet-500/25",  bg: "bg-violet-500/[0.04]",  chip: "text-violet-700" },
  emerald: { border: "border-emerald-500/25", bg: "bg-emerald-500/[0.04]", chip: "text-emerald-700" },
  amber:   { border: "border-amber-500/25",   bg: "bg-amber-500/[0.04]",   chip: "text-amber-700" },
}

function NarrativeCard({
  icon: Icon, title, body, tone,
}: {
  icon: React.ElementType
  title: string
  body: string
  tone: "sky" | "violet" | "emerald" | "amber"
}) {
  const css = TONE_CSS[tone]
  return (
    <div className={`rounded-lg border ${css.border} ${css.bg} p-4`}>
      <div className={`mb-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.1em] ${css.chip}`}>
        <Icon className="h-3 w-3" />
        {title}
      </div>
      <p className="text-[13px] leading-relaxed text-foreground/85">
        {renderMd(body)}
      </p>
    </div>
  )
}
