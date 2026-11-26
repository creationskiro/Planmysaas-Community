"use client"

import { motion } from "motion/react"
import {
  AlertCircle, CalendarDays, DollarSign, ExternalLink, MessageSquare,
  Newspaper, Quote, Sparkles, TrendingDown, TrendingUp, Minus, Users,
} from "lucide-react"
import type { ProblemValidationContent } from "@/lib/idea-validation/sections/problem-validation"
import { renderMd } from "../md"

/**
 * Problem Validation — premium magazine view.
 *
 * Visual hierarchy:
 *  1. Problem statement (highlighted brand strip — the thesis).
 *  2. Pain severity meter (animated 1-10 bar, tone-coded) + reasoning.
 *  3. Stat grid: frequency · cost per sufferer · growth trend.
 *  4. "Who suffers today" narrative card.
 *  5. Evidence trail — typed cards with quote + source link, icon
 *     differentiates Reddit / forum / news / study / reviews / social.
 *  6. Data confidence badge + reasoning at the foot.
 */

interface Props { content: unknown }

const FREQ_LABEL: Record<string, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  annual: "Annually",
}

const TREND: Record<string, { Icon: React.ElementType; tone: string; label: string }> = {
  growing:   { Icon: TrendingUp,   tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30", label: "Growing" },
  stable:    { Icon: Minus,        tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30",      label: "Stable" },
  shrinking: { Icon: TrendingDown, tone: "text-red-600 bg-red-500/[0.08] border-red-500/30",            label: "Shrinking" },
}

const EVIDENCE_ICON: Record<string, React.ElementType> = {
  "forum-thread": MessageSquare,
  "reddit":       MessageSquare,
  "reviews":      Quote,
  "news":         Newspaper,
  "study":        Newspaper,
  "social":       MessageSquare,
}

const EVIDENCE_LABEL: Record<string, string> = {
  "forum-thread": "Forum",
  "reddit":       "Reddit",
  "reviews":      "Reviews",
  "news":         "News",
  "study":        "Study",
  "social":       "Social",
}

const CONFIDENCE: Record<string, { text: string; tone: string }> = {
  high:   { text: "High confidence",   tone: "text-emerald-600 bg-emerald-500/[0.08] border-emerald-500/30" },
  medium: { text: "Medium confidence", tone: "text-amber-600 bg-amber-500/[0.08] border-amber-500/30" },
  low:    { text: "Low confidence",    tone: "text-red-600 bg-red-500/[0.08] border-red-500/30" },
}

export function ProblemValidationV2({ content }: Props) {
  const c = content as ProblemValidationContent | null
  if (!c) return null

  const severityPct = Math.round((c.painSeverity / 10) * 100)
  const severityTone = c.painSeverity >= 8 ? "#dc2626"
                     : c.painSeverity >= 6 ? "#ea580c"
                     : c.painSeverity >= 4 ? "#f59e0b"
                     : "#16a34a"
  const trend = TREND[c.isProblemGrowing.trend] ?? TREND.stable
  const TrendIcon = trend.Icon
  const conf = CONFIDENCE[c.dataConfidence] ?? CONFIDENCE.medium
  const cost = c.currentCostPerSufferer

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Thesis */}
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-lg border border-primary/25 bg-primary/[0.05] px-5 py-4"
      >
        <div className="flex items-start gap-2">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary" />
          <p className="text-[13.5px] font-medium leading-relaxed text-foreground">
            {renderMd(c.problemStatement)}
          </p>
        </div>
      </motion.div>

      {/* 2 · Pain severity meter */}
      <div className="rounded-lg border border-border/60 bg-background/40 p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Pain severity
          </span>
          <span
            className="text-[18px] font-bold tabular-nums tracking-tight"
            style={{ color: severityTone }}
          >
            {c.painSeverity}<span className="text-[11px] opacity-60">/10</span>
          </span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted/60">
          <motion.div
            className="h-full"
            style={{ backgroundColor: severityTone }}
            initial={{ width: 0 }}
            animate={{ width: `${severityPct}%` }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>
        <p className="mt-2.5 text-[13.5px] leading-relaxed text-muted-foreground">
          {renderMd(c.painSeverityReasoning)}
        </p>
      </div>

      {/* 3 · Stat grid */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <StatBlock
          icon={CalendarDays}
          label="Frequency"
          value={FREQ_LABEL[c.problemFrequency] ?? c.problemFrequency}
          toneCls="text-foreground/80 bg-muted/40 border-border"
        />
        <StatBlock
          icon={DollarSign}
          label={
            cost.unit === "money"
              ? "Cost / sufferer"
              : cost.unit === "hours"
                ? "Hours wasted"
                : "Cost (mixed)"
          }
          value={
            cost.unit === "money"
              ? fmtMoney(cost.amount, cost.currency)
              : cost.unit === "hours"
                ? `${cost.amount} hrs`
                : `${cost.amount} ${cost.currency || ""}`.trim()
          }
          toneCls="text-foreground/80 bg-muted/40 border-border"
        />
        <StatBlock
          icon={TrendIcon}
          label="Problem trend"
          value={trend.label}
          toneCls={trend.tone}
        />
      </div>

      {/* 4 · Who suffers today */}
      <div className="rounded-lg border border-border/60 bg-card/60 p-4">
        <div className="mb-3 flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Who suffers today
          </span>
        </div>
        <p className="text-[13.5px] leading-relaxed text-foreground/85">
          {renderMd(c.whoSuffersToday)}
        </p>
      </div>

      {/* 5 · Evidence trail */}
      {c.evidenceTrail.length > 0 && (
        <div>
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
              Evidence trail · {c.evidenceTrail.length} citation{c.evidenceTrail.length !== 1 ? "s" : ""}
            </span>
          </div>
          <div className="space-y-2.5">
            {c.evidenceTrail.map((ev, i) => {
              const Icon = EVIDENCE_ICON[ev.type] ?? Quote
              const label = EVIDENCE_LABEL[ev.type] ?? ev.type
              const Wrapper: "a" | "div" = ev.url ? "a" : "div"
              return (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.3, delay: i * 0.05 }}
                >
                  <Wrapper
                    {...(ev.url ? { href: ev.url, target: "_blank", rel: "noreferrer noopener" } : {})}
                    className="group block rounded-lg border border-border/70 bg-card/40 p-4 transition hover:border-primary/35 hover:bg-primary/[0.04]"
                  >
                    <div className="mb-3 flex items-center gap-1.5">
                      <Icon className="h-3 w-3 text-muted-foreground" />
                      <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                        {label}
                      </span>
                      {ev.url && (
                        <ExternalLink className="ml-auto h-2.5 w-2.5 text-muted-foreground opacity-60 transition group-hover:text-primary group-hover:opacity-100" />
                      )}
                    </div>
                    <p className="text-[13.5px] italic leading-relaxed text-foreground/85 line-clamp-3">
                      "{ev.quote}"
                    </p>
                    {ev.summary && ev.summary !== ev.quote && (
                      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground line-clamp-2">
                        {ev.summary}
                      </p>
                    )}
                  </Wrapper>
                </motion.div>
              )
            })}
          </div>
        </div>
      )}

      {/* 6 · Growth reasoning + confidence */}
      <div className="space-y-2">
        {c.isProblemGrowing.reasoning && (
          <p className="text-[13.5px] leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground/80">Trend basis: </span>
            {c.isProblemGrowing.reasoning}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${conf.tone}`}>
            {conf.text}
          </span>
          {c.dataConfidenceReasoning && (
            <span className="text-[11.5px] text-muted-foreground">
              {c.dataConfidenceReasoning}
            </span>
          )}
        </div>
        {c.evidenceTrail.length === 0 && (
          <div className="flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/[0.05] px-3 py-2 text-[12px] text-amber-700">
            <AlertCircle className="h-3.5 w-3.5" />
            No public evidence surfaced — interview real prospects before building.
          </div>
        )}
      </div>
    </div>
  )
}

// ─── helpers ──────────────────────────────────────────────────────────

function StatBlock({
  label, value, icon: Icon, toneCls,
}: {
  label: string
  value: string
  icon: React.ElementType
  toneCls: string
}) {
  return (
    <div className={`rounded-lg border px-3 py-2.5 ${toneCls}`}>
      <div className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.12em] opacity-70">
        <Icon className="h-3 w-3" />
        {label}
      </div>
      <div className="mt-1 text-[15px] font-bold leading-none">
        {value}
      </div>
    </div>
  )
}

function fmtMoney(amount: number, currency = "USD"): string {
  const sym = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "INR" ? "₹" : ""
  if (amount >= 1e6) return `${sym}${(amount / 1e6).toFixed(1)}M`
  if (amount >= 1e3) return `${sym}${(amount / 1e3).toFixed(1)}K`
  return `${sym}${amount.toFixed(0)}`
}
