/**
 * Stage 1: PLAN
 * ───────────────────────────────────────────────────────────────────────────
 * Given a section + its upstream context, the planner produces:
 *   - 3-6 research questions this section MUST answer
 *   - Frameworks/lenses to apply (e.g., "JTBD switch interview", "Porter 5F")
 *   - Concrete evidence the section needs (named entities, numbers)
 *   - Success criteria — what good looks like for this section
 *
 * Plain Haiku call. Cheap (~$0.005). Output drives research + draft stages.
 *
 * Why a separate plan stage instead of letting the draft model figure it out?
 * Real consultants brief themselves first. A 30-second planning pass keeps the
 * draft model focused on EVIDENCE rather than wandering.
 */

import { callLLM, MODELS, costForCall } from "../llm"
import { VOICE_RULES_BLOCK } from "../style-guide"
import { targetMarketBlock } from "../../market"
import type { PlanInput, SectionPlan, StageMetrics } from "../types"

/**
 * Lightweight JSON parser tolerant of model preambles + markdown fences. Used
 * across V3 stages instead of pulling Zod for every output — these are
 * internal hand-offs between stages, not founder-facing JSON.
 */
function parsePlanJson(raw: string): SectionPlan | null {
  // Strip markdown fences if present.
  let text = raw.trim()
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "").trim()
  }
  // Pull the first {...} block if there's extra prose.
  const first = text.indexOf("{")
  const last = text.lastIndexOf("}")
  if (first >= 0 && last > first) text = text.slice(first, last + 1)

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>
    const questions = Array.isArray(parsed.researchQuestions)
      ? parsed.researchQuestions.filter((q): q is string => typeof q === "string").slice(0, 8)
      : []
    const frameworks = Array.isArray(parsed.frameworksToApply)
      ? parsed.frameworksToApply.filter((f): f is string => typeof f === "string").slice(0, 6)
      : []
    const evidence = Array.isArray(parsed.evidenceNeeded)
      ? parsed.evidenceNeeded.filter((e): e is string => typeof e === "string").slice(0, 10)
      : []
    const successCriteria = typeof parsed.successCriteria === "string"
      ? parsed.successCriteria.slice(0, 800)
      : "Section is specific, evidence-backed, honest about gaps, and ends with 3 concrete actions for this week."

    if (questions.length === 0) return null  // a plan with no questions is unusable

    return {
      researchQuestions: questions,
      frameworksToApply: frameworks,
      evidenceNeeded: evidence,
      successCriteria,
    }
  } catch {
    return null
  }
}

const PLAN_SYSTEM_PROMPT = `You are a senior research planner for a SaaS validation report. Founders bet months of their life on this report. Your job is to set up the next section so it lands evidence-rich, specific, and useful.

You will be given:
- The original founder idea
- The intake answers
- A digest of all sections already completed in this report
- The section we are now planning for

Produce a JSON plan with EXACTLY this shape:
{
  "researchQuestions": [3-6 specific questions this section must answer],
  "frameworksToApply": [named analytical lenses, e.g., "JTBD switch interview", "Porter 5 Forces", "TAM-SAM-SOM funnel"],
  "evidenceNeeded": [concrete things to find, e.g., "Cleartax annual revenue", "3 dead competitors in this niche", "1 successful analogy from the same market"],
  "successCriteria": "1-2 sentences in plain English on what good looks like for this section"
}

RULES:
- Questions must be SPECIFIC. Bad: "What is the market?" Good: "What is Cleartax's annual revenue, and what percent of CAs do they cover?"
- Frameworks must be REAL names a consultant would recognise — not made up.
- Evidence must reference real-world entities or measurable numbers — not abstractions.
- Success criteria must be in plain English, founder-facing — no jargon.

Return ONLY the JSON object. No prose, no fences.

` + VOICE_RULES_BLOCK

export async function runPlanStage(input: PlanInput): Promise<{
  plan: SectionPlan | null
  metrics: StageMetrics
}> {
  const t0 = Date.now()
  const userPrompt = [
    `# Section to plan for`,
    `key: ${input.section.key}`,
    `label: ${input.section.label}`,
    `phase: ${input.section.phase}`,
    `dependencies (already complete): ${input.section.dependencies.join(", ") || "(none — this is an entry section)"}`,
    ``,
    `# Original founder idea`,
    input.rawIdea.slice(0, 2_000),
    ``,
    targetMarketBlock(input.intake),
    ``,
    `# Intake answers`,
    JSON.stringify(input.intake, null, 2).slice(0, 3_000),
    ...(input.upgradeIntake ? [`# Upgrade intake`, JSON.stringify(input.upgradeIntake, null, 2).slice(0, 2_000)] : []),
    ``,
    `# Digest of completed sections so far`,
    input.upstreamDigest.length > 0 ? input.upstreamDigest.slice(0, 8_000) : `(none yet — this is one of the first sections)`,
    ``,
    `Produce the plan as JSON now.`,
  ].join("\n")

  try {
    const res = await callLLM({
      systemPrompt: PLAN_SYSTEM_PROMPT,
      userPrompt,
      model: MODELS.haiku,
      maxTokens: 1_500,
      temperature: 0.3,
    })

    const plan = parsePlanJson(res.text)
    const durationMs = Date.now() - t0
    return {
      plan,
      metrics: {
        stage: "plan",
        durationMs,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        modelUsed: res.modelUsed,
        ok: plan !== null,
        errorMsg: plan === null ? "Plan JSON missing or no research questions." : undefined,
      },
    }
  } catch (e) {
    return {
      plan: null,
      metrics: {
        stage: "plan",
        durationMs: Date.now() - t0,
        ok: false,
        errorMsg: (e as Error)?.message ?? "Unknown plan stage error",
      },
    }
  }
}

/** Compute USD cost of a plan stage from its metrics — used by orchestrator. */
export function planStageCost(metrics: StageMetrics): number {
  if (!metrics.modelUsed || !metrics.inputTokens || !metrics.outputTokens) return 0
  return costForCall({
    modelUsed: metrics.modelUsed,
    inputTokens: metrics.inputTokens,
    outputTokens: metrics.outputTokens,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
  })
}
