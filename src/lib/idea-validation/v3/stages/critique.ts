/**
 * Stage 4: CRITIQUE
 * ───────────────────────────────────────────────────────────────────────────
 * After the draft lands, a Sonnet critic scores it on 6 axes:
 *   - specificity (real entities, numbers, dates vs vague generalities)
 *   - evidence (sources cited vs unsourced claims)
 *   - honesty (calls out gaps + weaknesses vs flattery)
 *   - actionability (concrete actions / decisions vs "iterate, learn, grow")
 *   - completeness (schema fields meaningfully filled vs sparse)
 *   - clarity (plain easy English vs consultant jargon — V3 addition)
 *
 * Output: per-axis scores 0-1 + a composite + a list of specific gaps with
 * suggested fixes. The orchestrator decides whether to run Refine based on
 * composite vs threshold (0.75 default — V3 is stricter than V2's 0.6).
 *
 * Why a critic at all: real consultants have a partner review their work
 * before it ships. The critic catches drift, flattery, vague claims, and
 * jargon that the founder would otherwise have to suffer through.
 */

import { callLLM, MODELS } from "../llm"
import { VOICE_RULES_BLOCK } from "../style-guide"
import { targetMarketBlock } from "../../market"
import type {
  CritiqueGap,
  CritiqueOutput,
  DraftOutput,
  StageMetrics,
} from "../types"
import type { SectionDef } from "../../sections/types"

/** Refine threshold — drafts scoring below this trigger one Refine pass. */
export const REFINE_THRESHOLD = 0.75

/**
 * 2-layer critic thresholds.
 *
 * The fast Haiku pass produces a quick verdict. We only spend the more
 * expensive Sonnet pass on BORDERLINE cases — where the fast pass is not
 * confident enough to make the ship/refine call.
 *
 * Strategy:
 *   - Haiku >= HIGH_CONFIDENCE_SHIP (0.85) → ship, skip Sonnet (high-confidence ship)
 *   - Haiku <= HIGH_CONFIDENCE_REFINE (0.55) → refine, skip Sonnet (clear weakness)
 *   - Otherwise (0.55 < score < 0.85) → escalate to Sonnet for a careful call
 *
 * Effect: saves ~40% of critic cost on the average run, while keeping the
 * deep critic on the cases where it matters most.
 */
export const HIGH_CONFIDENCE_SHIP = 0.85
export const HIGH_CONFIDENCE_REFINE = 0.55

const CRITIQUE_SYSTEM_PROMPT = `You are a senior partner reviewing an analyst's draft before it ships to a founder. Be harsh — founders bet months of their life on this report, and flattery wastes their time.

You will be given:
- The original founder idea
- The section being reviewed
- The draft content (as JSON)

Score the draft on 6 axes (each 0.0-1.0):

1. specificity — Does it name real companies, real numbers, real dates? Or vague generalities?
2. evidence — Are claims sourced (URLs, named studies, founder-supplied data)? Or unsourced?
3. honesty — Does it call out weaknesses, missing data, edge cases? Or pure flattery?
4. actionability — Concrete actions, decision rules, next steps? Or "iterate, learn, grow"?
5. completeness — Every required field meaningfully filled? Or shallow/sparse?
6. clarity — Plain easy English, short sentences, common words? Or consultant jargon?

Composite = 0.18*specificity + 0.18*evidence + 0.16*honesty + 0.16*actionability + 0.16*completeness + 0.16*clarity.

For each axis that scores below 0.7, add a specific "gap" entry:
{
  "axis": "specificity" | "evidence" | "honesty" | "actionability" | "completeness" | "clarity",
  "issue": "1-2 sentences naming the EXACT problem — quote the offending text if possible",
  "suggestedFix": "concrete fix the refine pass should apply",
  "severity": 0.0-1.0 (1.0 = critical fix)
}

Decide if the draft should ship or refine:
- composite >= 0.75 → "ship"
- composite < 0.75 → "refine"

Return ONLY a JSON object in this exact shape:

{
  "qualityScore": <composite 0-1>,
  "axes": {
    "specificity": <0-1>, "evidence": <0-1>, "honesty": <0-1>,
    "actionability": <0-1>, "completeness": <0-1>, "clarity": <0-1>
  },
  "gaps": [{"axis": ..., "issue": ..., "suggestedFix": ..., "severity": ...}, ...],
  "decision": "ship" | "refine",
  "notes": "1-3 sentences in plain English naming the single biggest issue"
}

Voice rules you ENFORCE when scoring clarity:

${VOICE_RULES_BLOCK}

Return ONLY the JSON. No prose, no fences.`

function clamp01(n: unknown): number {
  if (typeof n !== "number" || !Number.isFinite(n)) return 0
  return Math.max(0, Math.min(1, n))
}

function parseCritiqueJson(raw: string): CritiqueOutput | null {
  let text = raw.trim()
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "").trim()
  }
  const first = text.indexOf("{")
  const last = text.lastIndexOf("}")
  if (first >= 0 && last > first) text = text.slice(first, last + 1)

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>
    const axesRaw = (parsed.axes ?? {}) as Record<string, unknown>
    const axes = {
      specificity: clamp01(axesRaw.specificity),
      evidence: clamp01(axesRaw.evidence),
      honesty: clamp01(axesRaw.honesty),
      actionability: clamp01(axesRaw.actionability),
      completeness: clamp01(axesRaw.completeness),
      clarity: clamp01(axesRaw.clarity),
    }
    const composite =
      0.18 * axes.specificity +
      0.18 * axes.evidence +
      0.16 * axes.honesty +
      0.16 * axes.actionability +
      0.16 * axes.completeness +
      0.16 * axes.clarity

    // Trust per-axis math over the model's composite if they diverge.
    const reported = clamp01(parsed.qualityScore)
    const qualityScore = Math.abs(reported - composite) > 0.15 ? composite : reported

    const gapsArr = Array.isArray(parsed.gaps) ? parsed.gaps : []
    const gaps: CritiqueGap[] = []
    for (const g of gapsArr) {
      if (typeof g !== "object" || g === null) continue
      const gap = g as Record<string, unknown>
      const axis = gap.axis
      if (
        axis !== "specificity" && axis !== "evidence" && axis !== "honesty" &&
        axis !== "actionability" && axis !== "completeness" && axis !== "clarity"
      ) continue
      const issue = typeof gap.issue === "string" ? gap.issue.slice(0, 600) : ""
      const suggestedFix = typeof gap.suggestedFix === "string" ? gap.suggestedFix.slice(0, 600) : ""
      const severity = clamp01(gap.severity)
      if (issue.length === 0 || suggestedFix.length === 0) continue
      gaps.push({ axis, issue, suggestedFix, severity })
    }

    const decision = parsed.decision === "ship" || parsed.decision === "refine"
      ? parsed.decision
      : (qualityScore >= REFINE_THRESHOLD ? "ship" : "refine")
    const notes = typeof parsed.notes === "string" ? parsed.notes.slice(0, 600) : ""

    return {
      qualityScore,
      axes,
      gaps,
      decision,
      notes,
    }
  } catch {
    return null
  }
}

interface CritiqueInput {
  /** The founder's intake — its target market is scored (lib/idea-validation/market.ts). */
  intake?: unknown
  section: SectionDef
  draft: DraftOutput
  rawIdea: string
  /**
   * Use the 2-layer critic (Haiku fast pass, Sonnet escalation on borderline).
   * Default true. Set false to force Sonnet only — useful when calling the
   * critic on a refined draft where we always want the careful score.
   */
  useTwoLayer?: boolean
}

/**
 * Internal: run ONE critic pass with the given model. Both layers of the
 * 2-layer critic share this implementation, differing only in `model`.
 */
async function runOneCritiquePass(args: {
  systemPrompt: string
  userPrompt: string
  model: string
  maxTokens: number
}): Promise<{ critique: CritiqueOutput | null; metrics: StageMetrics }> {
  const t0 = Date.now()
  try {
    const res = await callLLM({
      systemPrompt: args.systemPrompt,
      userPrompt: args.userPrompt,
      model: args.model,
      maxTokens: args.maxTokens,
      temperature: 0.2,
    })
    const critique = parseCritiqueJson(res.text)
    return {
      critique,
      metrics: {
        stage: "critique",
        durationMs: Date.now() - t0,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        modelUsed: res.modelUsed,
        ok: critique !== null,
        errorMsg: critique === null ? "Critique JSON unparseable" : undefined,
      },
    }
  } catch (e) {
    return {
      critique: null,
      metrics: {
        stage: "critique",
        durationMs: Date.now() - t0,
        ok: false,
        errorMsg: (e as Error)?.message ?? "Unknown critique stage error",
      },
    }
  }
}

export async function runCritiqueStage(input: CritiqueInput): Promise<{
  critique: CritiqueOutput | null
  metrics: StageMetrics
}> {
  const userPrompt = [
    `# Founder idea`,
    input.rawIdea.slice(0, 1_500),
    ``,
    `# Section under review`,
    `${input.section.key} — ${input.section.label}`,
    ``,
    targetMarketBlock(input.intake),
    `A draft that writes money in another currency, or uses another country's companies, prices or laws without the idea crossing borders, has a gap: say so.`,
    ``,
    `# Draft content (JSON)`,
    JSON.stringify(input.draft.content, null, 2).slice(0, 12_000),
    ``,
    `Score the draft and return the JSON now.`,
  ].join("\n")

  // ── Single-layer mode: just Sonnet ───────────────────────────────────
  if (input.useTwoLayer === false) {
    return runOneCritiquePass({
      systemPrompt: CRITIQUE_SYSTEM_PROMPT,
      userPrompt,
      model: MODELS.sonnet,
      maxTokens: 2_000,
    })
  }

  // ── 2-layer mode (default): Haiku first, Sonnet on borderline ────────
  const fast = await runOneCritiquePass({
    systemPrompt: CRITIQUE_SYSTEM_PROMPT,
    userPrompt,
    model: MODELS.haiku,
    maxTokens: 1_500,
  })

  // If the fast critic failed entirely, fall back to Sonnet — we always
  // want SOMETHING usable from the critique pass.
  if (!fast.critique) {
    return runOneCritiquePass({
      systemPrompt: CRITIQUE_SYSTEM_PROMPT,
      userPrompt,
      model: MODELS.sonnet,
      maxTokens: 2_000,
    })
  }

  const score = fast.critique.qualityScore

  // High-confidence ship → skip Sonnet entirely.
  if (score >= HIGH_CONFIDENCE_SHIP) {
    return fast
  }
  // High-confidence refine → skip Sonnet entirely.
  if (score <= HIGH_CONFIDENCE_REFINE) {
    return fast
  }

  // Borderline (0.55 < score < 0.85) → escalate to Sonnet for the careful call.
  const slow = await runOneCritiquePass({
    systemPrompt: CRITIQUE_SYSTEM_PROMPT,
    userPrompt,
    model: MODELS.sonnet,
    maxTokens: 2_000,
  })
  if (!slow.critique) return fast  // Sonnet bumped? fall back to Haiku's call.

  // Aggregate timing — return the careful (Sonnet) verdict but accumulate
  // duration + tokens from both passes so admin metrics are accurate.
  return {
    critique: slow.critique,
    metrics: {
      stage: "critique",
      durationMs: fast.metrics.durationMs + slow.metrics.durationMs,
      inputTokens: (fast.metrics.inputTokens ?? 0) + (slow.metrics.inputTokens ?? 0),
      outputTokens: (fast.metrics.outputTokens ?? 0) + (slow.metrics.outputTokens ?? 0),
      modelUsed: slow.metrics.modelUsed,
      ok: true,
    },
  }
}
