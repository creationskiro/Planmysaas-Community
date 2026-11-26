/**
 * Section critic — quality scoring + auto-retry hook
 * ───────────────────────────────────────────────────────────────────────────
 * After a section completes, this runs a Haiku-based critic that scores
 * the structured output on five axes (specificity, evidence, honesty,
 * actionability, completeness) and produces a 0.0-1.0 composite score.
 *
 * Scores < 0.6 trigger ONE retry of the section (cap enforced via
 * IdeaSection.retries column — already part of the schema).
 *
 * Why Haiku not Sonnet for the critic:
 *   · The critic reads the output + a rubric and emits a score. That's
 *     classification-shaped work — Haiku handles it well at 5x lower cost.
 *   · Critic cost is amortised across 22 sections in a Full Report, so
 *     even at $0.001 each it's $0.022 per report. Sonnet would be $0.10+.
 *
 * Why critic ONLY runs on Full tier:
 *   · Quick Check uses Haiku for the section itself; running another Haiku
 *     critic on Haiku output would add cost without enough quality lift.
 *   · Full Report uses Sonnet for the section, so the critic on a Haiku
 *     adds a useful different-model perspective.
 *
 * Where this fires:
 *   · Generator's runSection() invokes scoreSection() AFTER successful parse.
 *   · Persists qualityScore + criticNotes via updateSection.
 *   · Returns the score so the orchestrator can decide retry.
 *
 * Where retries fire:
 *   · Orchestrator's group-execution loop checks the result. If quality < 0.6
 *     AND retries < 1 AND the section is in the FULL tier, it queues a re-run.
 *   · After re-run, no further retry — best effort only.
 */

import { generate } from "@/lib/ai/router"
import { parseAiJson } from "./sections/parse-json"
import type { SectionDef } from "./sections/types"
import type { ReportTier } from "./types"

const CRITIC_MODEL = process.env.ANTHROPIC_HAIKU_MODEL ?? "claude-haiku-4-5-20251001"

/** Auto-retry threshold. Below this score, one retry is queued. */
export const CRITIC_RETRY_THRESHOLD = 0.6

/** The critic's structured output. */
export interface CriticVerdict {
  /** 0.0 - 1.0 composite score. */
  qualityScore: number
  /** 1-3 sentences naming the BIGGEST quality gap (for the admin / log). */
  notes: string
  /** Per-axis breakdown — useful for admin drift analysis. */
  axes: {
    specificity:   number
    evidence:      number
    honesty:       number
    actionability: number
    completeness:  number
  }
}

/**
 * Score a completed section. Best-effort — failures are non-fatal.
 * Caller passes the section def + the parsed content; we don't re-fetch.
 *
 * Returns null on critic failure so the caller can fall back to "score
 * unknown" rather than fail the whole section.
 */
export async function scoreSection(args: {
  def:     SectionDef
  content: unknown
  rawIdea: string
  tier:    ReportTier
}): Promise<CriticVerdict | null> {
  // Skip critic on Quick tier + Upgrade-quick tier — both are token-light
  // 5-section runs where a second LLM pass per section blows the cost budget
  // and the retry pipeline isn't worth the latency hit. Full tier only.
  if (args.tier === "quick" || args.tier === "upgrade-quick") return null

  // Skip critic on cross-cutting outputs (verdict/roast/exec-summary) since
  // they're synthesised FROM other sections and need a different rubric.
  // The verdict's own self-check (warnings array on parse) handles drift.
  if (
    args.def.key === "quick-verdict" ||
    args.def.key === "upgrade-verdict" ||
    args.def.key === "roast" ||
    args.def.key === "executive-summary"
  ) {
    return null
  }

  const systemPrompt = [
    "You score the quality of a SaaS validation report section. Be HARSH — flattery wastes the founder's life.",
    "",
    "AXES (each 0.0-1.0):",
    "  · specificity   — names real entities, real numbers, real dates? Or vague generalities?",
    "  · evidence      — citations are URL/[founder-supplied]/[industry-knowledge]? Or unsourced claims?",
    "  · honesty       — calls out weakness, missing data, edge cases? Or pure marketing flattery?",
    "  · actionability — concrete actions / decision rules / next steps? Or 'iterate, learn, grow'?",
    "  · completeness  — every required schema field meaningfully filled? Or shallow/sparse?",
    "",
    "COMPOSITE qualityScore = 0.20*specificity + 0.20*evidence + 0.20*honesty + 0.20*actionability + 0.20*completeness.",
    "",
    "BAR — what good looks like:",
    "  · 0.85+ → consulting-grade. Specific entities, sourced numbers, honest gaps named, action plan attached.",
    "  · 0.65-0.85 → solid. Mostly specific with 1-2 hand-wavy spots.",
    "  · 0.45-0.65 → marginal. Generic in places, sparse evidence, missing edge cases.",
    "  · <0.45 → poor. Generic / templated / unsourced — refuse to ship as-is.",
    "",
    "OUTPUT FORMAT (HARD RULES):",
    "  · Return ONLY a single JSON object. No prose, no markdown fences.",
    "  · All axis scores are 0.0-1.0 floats.",
    "  · qualityScore is the weighted composite, not a separate guess.",
    "  · 'notes' is 1-3 sentences naming the SINGLE biggest gap. Concrete.",
  ].join("\n")

  const userPrompt = [
    `Section being scored: ${args.def.key} (label: ${args.def.label}, phase: ${args.def.phase})`,
    "",
    "Original idea:",
    args.rawIdea.slice(0, 800),
    "",
    "Section output (JSON):",
    JSON.stringify(args.content, null, 2).slice(0, 6_000),
    "",
    "Score it. JSON only:",
    "{",
    '  "qualityScore": 0.0-1.0,',
    '  "notes": "1-3 sentence biggest-gap diagnosis",',
    '  "axes": { "specificity": 0.0, "evidence": 0.0, "honesty": 0.0, "actionability": 0.0, "completeness": 0.0 }',
    "}",
  ].join("\n")

  try {
    const result = await generate({
      provider:    "anthropic",
      model:       CRITIC_MODEL,
      systemPrompt,
      userPrompt,
      temperature: 0.2, // tight + deterministic for scoring
      maxTokens:   600,
    })
    const json = parseAiJson(result.content)
    if (!json || typeof json !== "object") return null
    const v = json as Record<string, unknown>
    const axes = (v.axes ?? {}) as Record<string, unknown>
    const verdict: CriticVerdict = {
      qualityScore: clamp01(toNum(v.qualityScore)),
      notes:        typeof v.notes === "string" ? v.notes.slice(0, 600) : "",
      axes: {
        specificity:   clamp01(toNum(axes.specificity)),
        evidence:      clamp01(toNum(axes.evidence)),
        honesty:       clamp01(toNum(axes.honesty)),
        actionability: clamp01(toNum(axes.actionability)),
        completeness:  clamp01(toNum(axes.completeness)),
      },
    }
    // Sanity: if axes were given but composite was missing/way off, recompute.
    const recomputed = (
      verdict.axes.specificity +
      verdict.axes.evidence +
      verdict.axes.honesty +
      verdict.axes.actionability +
      verdict.axes.completeness
    ) / 5
    if (Math.abs(recomputed - verdict.qualityScore) > 0.15) {
      // Trust the per-axis math over the model's composite.
      verdict.qualityScore = recomputed
    }
    return verdict
  } catch (e) {
    console.warn(
      `[idea-validation] critic failed for ${args.def.key}:`,
      (e as Error)?.message,
    )
    return null
  }
}

function toNum(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string") {
    const n = Number(v)
    if (Number.isFinite(n)) return n
  }
  return 0
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(1, n))
}

/**
 * Decide whether to queue a retry based on the critic verdict + prior retries.
 *
 * Returns true if:
 *   · qualityScore < CRITIC_RETRY_THRESHOLD (0.6)
 *   · priorRetries < 1 (one retry budget per section)
 *
 * Caller (orchestrator) is responsible for actually re-running the section
 * within the cost budget.
 */
export function shouldRetry(verdict: CriticVerdict | null, priorRetries: number): boolean {
  if (!verdict) return false
  if (priorRetries >= 1) return false
  return verdict.qualityScore < CRITIC_RETRY_THRESHOLD
}
