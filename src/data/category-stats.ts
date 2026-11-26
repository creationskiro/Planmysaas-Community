// ────────────────────────────────────────────────────────────────
// Compute rich stats for a directory (slug) from the matching
// idea-details array. All computations are deterministic and
// derived from source data — safe to call during render.
// ────────────────────────────────────────────────────────────────

import type { ListItem } from "@/types/content"

import { millionDollarSaasDetails } from "./idea-details/million-dollar-saas-details"
import { b2bSaasDetails } from "./idea-details/b2b-saas-details"
import { microSaasDetails } from "./idea-details/micro-saas-details"
import { aiSaasDetails } from "./idea-details/ai-saas-details"
import { realEstateSaasDetails } from "./idea-details/real-estate-saas-details"
import { ecommerceSaasDetails } from "./idea-details/ecommerce-saas-details"
import { legaltechSaasDetails } from "./idea-details/legaltech-saas-details"
import { hrtechSaasDetails } from "./idea-details/hrtech-saas-details"
import { travelSaasDetails } from "./idea-details/travel-saas-details"
import { logisticsSaasDetails } from "./idea-details/logistics-saas-details"
import { nocodeSaasDetails } from "./idea-details/nocode-saas-details"
import { fintechSaasDetails } from "./idea-details/fintech-saas-details"
import { healthtechSaasDetails } from "./idea-details/healthtech-saas-details"
import { edtechSaasDetails } from "./idea-details/edtech-saas-details"
import { devtoolsSaasDetails } from "./idea-details/devtools-saas-details"
import { marketingSaasDetails } from "./idea-details/marketing-saas-details"
import { weekendSaasDetails } from "./idea-details/weekend-saas-details"

export const DETAILS_BY_SLUG: Record<string, ListItem[]> = {
  "million-dollar-saas-ideas": millionDollarSaasDetails,
  "b2b-saas-ideas": b2bSaasDetails,
  "micro-saas-ideas": microSaasDetails,
  "ai-saas-ideas": aiSaasDetails,
  "real-estate-saas-ideas": realEstateSaasDetails,
  "ecommerce-saas-ideas": ecommerceSaasDetails,
  "legaltech-saas-ideas": legaltechSaasDetails,
  "hrtech-saas-ideas": hrtechSaasDetails,
  "travel-saas-ideas": travelSaasDetails,
  "logistics-saas-ideas": logisticsSaasDetails,
  "no-code-saas-ideas": nocodeSaasDetails,
  "fintech-saas-ideas": fintechSaasDetails,
  "healthtech-saas-ideas": healthtechSaasDetails,
  "edtech-saas-ideas": edtechSaasDetails,
  "developer-tools-saas-ideas": devtoolsSaasDetails,
  "marketing-saas-ideas": marketingSaasDetails,
  "weekend-project-saas-ideas": weekendSaasDetails,
}

export interface CategoryStats {
  detailsCount: number
  difficultyDistribution: { easy: number; medium: number; hard: number }
  avgTimeToMvpWeeks: number | null
  timeToMvpMin: number | null
  timeToMvpMax: number | null
  mrrMin: number | null // USD
  mrrMax: number | null
  mrrAvg: number | null
  topTechStack: { tech: string; count: number }[]
  topTags: { tag: string; count: number }[]
  topPicks: ListItem[] // top 5 by mrr ceiling
}

function parseMrr(value?: string): { min: number; max: number } | null {
  if (!value) return null
  // "$10K–$50K" or "$10K-$50K" or "$5K–$30K"
  const m = value.replace(/,/g, "").match(/\$?\s*(\d+(?:\.\d+)?)(K|M)?[^\d]+\$?\s*(\d+(?:\.\d+)?)(K|M)?/i)
  if (!m) {
    // single value like "$50K+"
    const single = value.match(/\$?\s*(\d+(?:\.\d+)?)(K|M)?/)
    if (single) {
      const mult = single[2]?.toUpperCase() === "M" ? 1_000_000 : single[2]?.toUpperCase() === "K" ? 1_000 : 1
      const n = parseFloat(single[1]) * mult
      return { min: n, max: n }
    }
    return null
  }
  const mult1 = m[2]?.toUpperCase() === "M" ? 1_000_000 : m[2]?.toUpperCase() === "K" ? 1_000 : 1
  const mult2 = m[4]?.toUpperCase() === "M" ? 1_000_000 : m[4]?.toUpperCase() === "K" ? 1_000 : 1
  return { min: parseFloat(m[1]) * mult1, max: parseFloat(m[3]) * mult2 }
}

function parseTimeToMvp(value?: string): { min: number; max: number } | null {
  if (!value) return null
  // "8–10 weeks" or "6-8 weeks" or "2-3 months"
  const m = value.match(/(\d+)\s*[–\-]\s*(\d+)\s*(week|month|day)/i)
  if (!m) {
    const single = value.match(/(\d+)\s*(week|month|day)/i)
    if (single) {
      const n = parseInt(single[1])
      const unit = single[2].toLowerCase()
      const weeks = unit === "month" ? n * 4 : unit === "day" ? Math.max(1, Math.round(n / 7)) : n
      return { min: weeks, max: weeks }
    }
    return null
  }
  const unit = m[3].toLowerCase()
  const mult = unit === "month" ? 4 : unit === "day" ? 1 / 7 : 1
  return { min: parseInt(m[1]) * mult, max: parseInt(m[2]) * mult }
}

function formatMrrRange(min: number | null, max: number | null): string {
  if (min == null || max == null) return "N/A"
  const f = (n: number) => n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M` : n >= 1_000 ? `$${Math.round(n / 1_000)}K` : `$${Math.round(n)}`
  return min === max ? f(min) : `${f(min)}–${f(max)}`
}

export function getCategoryStats(slug: string, items: ListItem[]): CategoryStats {
  const details = DETAILS_BY_SLUG[slug] || []

  // Difficulty
  const diff = { easy: 0, medium: 0, hard: 0 }
  for (const d of details) {
    if (d.difficulty === "Easy") diff.easy++
    else if (d.difficulty === "Hard") diff.hard++
    else diff.medium++ // treat unset as Medium
  }

  // Time to MVP
  const timeRanges = details.map(d => parseTimeToMvp(d.timeToMvp)).filter((x): x is { min: number; max: number } => !!x)
  const timeMin = timeRanges.length ? Math.min(...timeRanges.map(r => r.min)) : null
  const timeMax = timeRanges.length ? Math.max(...timeRanges.map(r => r.max)) : null
  const avgTime = timeRanges.length ? Math.round(timeRanges.reduce((s, r) => s + (r.min + r.max) / 2, 0) / timeRanges.length) : null

  // MRR
  const mrrRanges = details.map(d => parseMrr(d.mrrPotential)).filter((x): x is { min: number; max: number } => !!x)
  const mrrMin = mrrRanges.length ? Math.min(...mrrRanges.map(r => r.min)) : null
  const mrrMax = mrrRanges.length ? Math.max(...mrrRanges.map(r => r.max)) : null
  const mrrAvg = mrrRanges.length ? Math.round(mrrRanges.reduce((s, r) => s + (r.min + r.max) / 2, 0) / mrrRanges.length) : null

  // Top tech stack
  const techFreq = new Map<string, number>()
  for (const d of details) {
    for (const tech of d.techStack || []) {
      techFreq.set(tech, (techFreq.get(tech) || 0) + 1)
    }
  }
  const topTechStack = Array.from(techFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tech, count]) => ({ tech, count }))

  // Top tags (from list items, not details — these always exist)
  const tagFreq = new Map<string, number>()
  for (const i of items) {
    for (const t of i.tags || []) {
      tagFreq.set(t, (tagFreq.get(t) || 0) + 1)
    }
  }
  const topTags = Array.from(tagFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([tag, count]) => ({ tag, count }))

  // Top picks (top 5 by mrr max, tie-break by sourced proof)
  const topPicks = [...details]
    .filter(d => d.mrrPotential)
    .sort((a, b) => {
      const ra = parseMrr(a.mrrPotential)
      const rb = parseMrr(b.mrrPotential)
      const ma = ra?.max || 0
      const mb = rb?.max || 0
      if (mb !== ma) return mb - ma
      return (b.proof?.length || 0) - (a.proof?.length || 0)
    })
    .slice(0, 5)

  return {
    detailsCount: details.length,
    difficultyDistribution: diff,
    avgTimeToMvpWeeks: avgTime,
    timeToMvpMin: timeMin,
    timeToMvpMax: timeMax,
    mrrMin,
    mrrMax,
    mrrAvg,
    topTechStack,
    topTags,
    topPicks,
  }
}

export function formatMrrLabel(min: number | null, max: number | null): string {
  return formatMrrRange(min, max)
}

export function parseMrrPotential(value?: string): { min: number; max: number } | null {
  return parseMrr(value)
}
