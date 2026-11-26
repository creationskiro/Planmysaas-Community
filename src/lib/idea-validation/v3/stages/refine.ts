/**
 * Stage 5: REFINE
 * ───────────────────────────────────────────────────────────────────────────
 * Runs only when Stage 4's critique returns decision="refine" (qualityScore
 * below REFINE_THRESHOLD). Applies the critic's specific gap fixes and
 * produces an improved draft.
 *
 * Inputs:
 *   - The draft that failed critique
 *   - The critique (gaps + suggested fixes)
 *   - The evidence pack (in case the refine needs to re-cite)
 *   - All upstream complete sections (degraded if needed)
 *
 * Output: refined draft with the same Zod schema as the original draft.
 *
 * Hard rule: only ONE refine pass per section. If refine still scores below
 * threshold, the section ships at its post-refine quality with a flag for
 * the founder ("Needs your input on X").
 */

import { callLLM, MODELS, costForCall } from "../llm"
import { buildUpstreamBlock, NO_UPSTREAM } from "./upstream"
import { VOICE_RULES_BLOCK, TLDR_RULE, THIS_WEEK_RULE } from "../style-guide"
import { targetMarketBlock } from "../../market"
import { thinkingConfigFor } from "../../section-config"
import { safeParseJSON } from "@/lib/ai/router"
import { adaptToSectionContext, type DraftInput, type RefineInput, type StageMetrics, type DraftOutput } from "../types"

const V3_PREMIUM_OPUS_SECTIONS: ReadonlySet<string> = new Set([
  "quick-verdict",
  "upgrade-verdict",
  "risk-register",
  "jtbd-analysis",
  "validation-experiments",
  "swot",
  "porters-five-forces",
  "business-model-canvas",
  "pmf-score",
])

function pickRefineModel(sectionKey: string): string {
  // Refine uses the same model as draft did — keeps voice consistent.
  if (V3_PREMIUM_OPUS_SECTIONS.has(sectionKey)) return MODELS.opus
  return MODELS.sonnet
}

const REFINE_SYSTEM_PROMPT_HEAD = `You are refining a draft of a SaaS validation section. A senior partner reviewed it and listed specific gaps. Your job is to apply each fix while keeping the parts of the draft that were already good.

You will be given:
- The section's original prompt + schema (the draft must still match the schema)
- The current draft (JSON)
- A list of specific gaps with suggested fixes
- The evidence pack
- The upstream context

RULES:
1. Address EVERY gap with severity >= 0.5. Lower-severity gaps are optional if you don't have evidence.
2. Keep the parts of the draft that the critique didn't flag. Don't regenerate from scratch.
3. The output MUST validate against the same schema as the original draft.
4. Use the evidence pack to back new claims. If you can't source a claim, prefer to remove it over making it up.
5. Follow the voice rules below — these are stricter for refine than draft, because the critic just flagged this draft for clarity issues.

Return ONLY the refined draft as JSON. No prose, no fences.

`

export async function runRefineStage(input: RefineInput & {
  /** Same upstream digest the draft saw — refine uses the same context. */
  upstreamDigest?: string
  /** intake answers passed through from the draft input. */
  intake: DraftInput["intake"]
}): Promise<{
  refined: DraftOutput | null
  metrics: StageMetrics
}> {
  const t0 = Date.now()
  const model = pickRefineModel(input.section.key)

  // Build a minimal draft-context for the section's buildPrompt — this gives us
  // the section's own user prompt template + schema instructions.
  const sectionCtx = adaptToSectionContext({
    draftInput: {
      section: input.section,
      ideaId: "",  // not used by buildPrompt
      rawIdea: input.rawIdea,
      intake: input.intake,
      tier: input.tier,
      plan: { researchQuestions: [], frameworksToApply: [], evidenceNeeded: [], successCriteria: "" },
      evidence: input.evidence,
      upstreamFull: input.upstreamFull,
      upstreamDigest: input.upstreamDigest,
    },
  })
  const sectionPrompt = input.section.buildPrompt(sectionCtx)

  const systemPrompt = [
    REFINE_SYSTEM_PROMPT_HEAD,
    ``,
    `# Section's original system prompt (schema + structure rules)`,
    sectionPrompt.systemPrompt,
    ``,
    `─── V3 META-RULES (apply to every line of the refined draft) ───`,
    VOICE_RULES_BLOCK,
    TLDR_RULE,
    THIS_WEEK_RULE,
    ``,
    targetMarketBlock(input.intake),
  ].join("\n")

  const gapsBlock = input.critique.gaps
    .filter((g) => g.severity >= 0.3)
    .sort((a, b) => b.severity - a.severity)
    .map((g, i) => [
      `Gap ${i + 1} [${g.axis}, severity ${g.severity.toFixed(2)}]`,
      `Issue: ${g.issue}`,
      `Fix: ${g.suggestedFix}`,
    ].join("\n"))
    .join("\n\n")

  const evidenceBlock = input.evidence.items.length === 0
    ? `(no evidence items — use upstream context and be honest about gaps)`
    : input.evidence.items.slice(0, 10).map((e, i) =>
      `[${i + 1}] ${e.source}\n  "${e.quote}"\n  Why: ${e.relevance}`,
    ).join("\n\n")

  // Same builder draft uses, so this is the same bytes draft already cached.
  const upstream = buildUpstreamBlock(input)
  const upstreamBlock = upstream.text || NO_UPSTREAM

  // The upstream block is identical on every call for this section, so it goes
  // in its own cache-eligible block rather than inside the prompt that changes
  // each pass. Everything below it — the critique, the gaps, the draft being
  // refined — is different every time and cannot be cached.
  const cacheableContext = upstream.cacheable ? upstream.text : undefined

  const userPrompt = [
    `# Critique notes from the senior partner`,
    input.critique.notes,
    ``,
    `# Gaps to fix`,
    gapsBlock || `(no high-severity gaps — apply voice rules and tighten clarity)`,
    ``,
    `# Current draft (the thing you are refining)`,
    JSON.stringify(input.draft.content, null, 2).slice(0, 12_000),
    ``,
    `# Evidence pack (use to back new claims)`,
    evidenceBlock,
    ``,
    // Only inline when it was too small to be worth a cache block.
    ...(cacheableContext ? [] : [upstreamBlock, ``]),
    `# Original user prompt for this section (for reference)`,
    sectionPrompt.userPrompt.slice(0, 4_000),
    ``,
    `Now produce the refined draft as JSON.`,
  ].join("\n\n")

  // Thinking on refine for premium sections — gives the model headroom to
  // restructure if multiple gaps were flagged. Smaller budget than draft (8k
  // vs 12k) since the heavy lifting was in the draft pass.
  const thinkingDraft = thinkingConfigFor(input.section.key)
  const thinking = thinkingDraft ? { type: "adaptive" as const } : null

  try {
    const res = await callLLM({
      systemPrompt,
      userPrompt,
      model,
      maxTokens: sectionPrompt.maxTokens ?? 8_000,
      temperature: 0.4,
      thinking,
      cacheableContext,
      label: "refine",
      timeoutMs: sectionPrompt.timeoutMs,
    })

    let parsed: ReturnType<typeof input.section.parse>
    try {
      parsed = input.section.parse(res.text)
    } catch (firstErr) {
      const repaired = await safeParseJSON(res.text, "anthropic").catch(() => null)
      if (!repaired) throw firstErr
      parsed = input.section.parse(JSON.stringify(repaired))
    }

    return {
      refined: {
        content: parsed.content,
        rawText: parsed.rawText ?? res.text,
        warnings: parsed.warnings ?? [],
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        modelUsed: res.modelUsed,
      },
      metrics: {
        stage: "refine",
        durationMs: Date.now() - t0,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        modelUsed: res.modelUsed,
        ok: true,
      },
    }
  } catch (e) {
    return {
      refined: null,
      metrics: {
        stage: "refine",
        durationMs: Date.now() - t0,
        ok: false,
        errorMsg: (e as Error)?.message ?? "Unknown refine stage error",
      },
    }
  }
}

export function refineStageCost(refined: DraftOutput | null, metrics: StageMetrics): number {
  if (!refined && (!metrics.modelUsed || !metrics.inputTokens || !metrics.outputTokens)) return 0
  return costForCall({
    modelUsed: refined?.modelUsed ?? metrics.modelUsed ?? "",
    inputTokens: refined?.inputTokens ?? metrics.inputTokens ?? 0,
    outputTokens: refined?.outputTokens ?? metrics.outputTokens ?? 0,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
  })
}
