/**
 * Stage 3: DRAFT
 * ───────────────────────────────────────────────────────────────────────────
 * The main generation stage. Produces the structured section content.
 *
 * Inputs:
 *   - Section definition (gives us buildPrompt + parse + Zod schema)
 *   - Plan (research questions + frameworks + success criteria)
 *   - Evidence pack (real sources to cite)
 *   - ALL upstream complete sections' full content
 *
 * The draft stage calls the section's own `buildPrompt(ctx)` so we don't
 * rewrite 30 sections — V3's value comes from richer context + critic + refine,
 * not from rewriting every section's prompt.
 *
 * The section's prompt is APPENDED with:
 *   - The plan block (questions to answer, frameworks to apply)
 *   - The evidence pack (sources to cite)
 *   - The full voice rules from style-guide.ts
 *
 * Model: Opus for premium sections, Sonnet+thinking for standard, Haiku for
 * narration. Decided by SECTION_MODEL_OVERRIDES + new V3_PREMIUM_SECTIONS.
 */

import { callLLM, MODELS, costForCall, type ModelTag } from "../llm"
import { buildUpstreamBlock } from "./upstream"
import { VOICE_RULES_BLOCK, TLDR_RULE, THIS_WEEK_RULE } from "../style-guide"
import { targetMarketBlock } from "../../market"
import {
  resolveSectionModel,
  thinkingConfigFor,
  shouldDisableWebSearch,
} from "../../section-config"
import { adaptToSectionContext, type DraftInput, type DraftOutput, type StageMetrics } from "../types"
import { safeParseJSON } from "@/lib/ai/router"

interface DraftStageResult {
  draft: DraftOutput | null
  metrics: StageMetrics
}

/**
 * V3-only model bias: bump premium sections from Sonnet to Opus on the draft
 * pass. Keeps the V2 SECTION_MODEL_OVERRIDES untouched so V2 behaviour stays
 * stable while V3 is being burned in.
 */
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

function pickDraftModel(sectionKey: string, tier: DraftInput["tier"]): string {
  if (V3_PREMIUM_OPUS_SECTIONS.has(sectionKey)) return MODELS.opus
  // Fall back to existing per-section + tier defaults.
  const tierDefault = tier === "full" ? MODELS.sonnet : MODELS.haiku
  return resolveSectionModel(sectionKey, tierDefault)
}

function buildPlanBlock(input: DraftInput): string {
  return [
    `# Research plan for this section`,
    ``,
    `## Questions you must answer`,
    ...input.plan.researchQuestions.map((q, i) => `${i + 1}. ${q}`),
    ``,
    `## Frameworks to apply`,
    ...input.plan.frameworksToApply.map((f) => `- ${f}`),
    ``,
    `## Evidence the founder needs`,
    ...input.plan.evidenceNeeded.map((e) => `- ${e}`),
    ``,
    `## What good looks like`,
    input.plan.successCriteria,
  ].join("\n")
}

function buildEvidenceBlock(input: DraftInput): string {
  if (input.evidence.items.length === 0) {
    return [
      `# Evidence pack`,
      `(No fresh evidence gathered for this section. Use upstream sections + your own knowledge. When you don't have a real number, say so honestly — see writing rule 8.)`,
    ].join("\n")
  }
  return [
    `# Evidence pack — quote and cite these sources`,
    ``,
    ...input.evidence.items.map((e, i) =>
      [
        `## Source ${i + 1} (${e.sourceType}, confidence: ${e.confidence})`,
        `URL/ID: ${e.source}`,
        `Quote: "${e.quote}"`,
        `Why it matters: ${e.relevance}`,
      ].join("\n"),
    ),
    ``,
    ...(input.evidence.unansweredQuestions.length > 0
      ? [
        `## Unanswered research questions (be honest about these gaps in your output)`,
        ...input.evidence.unansweredQuestions.map((q) => `- ${q}`),
      ]
      : []),
  ].join("\n")
}

export async function runDraftStage(input: DraftInput): Promise<DraftStageResult> {
  const t0 = Date.now()
  const model = pickDraftModel(input.section.key, input.tier)

  // Use the section's own buildPrompt to keep section-specific output schema
  // and parse logic intact.
  const sectionCtx = adaptToSectionContext({ draftInput: input })
  const sectionPrompt = input.section.buildPrompt(sectionCtx)

  // Compose the V3 user prompt — section prompt first, then plan, evidence,
  // upstream context. Voice rules + TL;DR + This week rules are appended to
  // the system prompt.
  const planBlock = buildPlanBlock(input)
  const evidenceBlock = buildEvidenceBlock(input)
  const upstreamBlock = buildUpstreamBlock(input)

  const systemPrompt = [
    sectionPrompt.systemPrompt,
    ``,
    `─── V3 META-RULES (apply to every line of your output) ───`,
    VOICE_RULES_BLOCK,
    TLDR_RULE,
    THIS_WEEK_RULE,
    ``,
    targetMarketBlock(input.intake),
  ].join("\n")

  // User prompt structure:
  //   [cacheable upstream block first, if large enough]
  //   [section's userPrompt next]
  //   [plan block]
  //   [evidence block]
  const userParts: string[] = []
  // Founder refinement instruction — section-level "discuss & improve". Placed
  // first so the model treats it as a directive, but framed to keep the output
  // accurate + evidence-based rather than blindly agreeing.
  if (input.userFeedback && input.userFeedback.trim().length > 0) {
    userParts.push(
      [
        `─── FOUNDER REFINEMENT INSTRUCTION (highest priority) ───`,
        `The founder reviewed the previous version of this section and asked for this specific change. Apply it faithfully and make it clearly reflected in your output — while keeping every claim accurate and grounded in the evidence (do not invent facts to satisfy the request; if the request conflicts with the evidence, apply what you can and note the tension honestly).`,
        ``,
        `Instruction: "${input.userFeedback.trim()}"`,
      ].join("\n"),
    )
  }
  if (!upstreamBlock.cacheable && upstreamBlock.text.length > 0) {
    userParts.push(upstreamBlock.text)
  }
  userParts.push(sectionPrompt.userPrompt)
  userParts.push(planBlock)
  userParts.push(evidenceBlock)
  const userPrompt = userParts.join("\n\n")

  const cacheableContext = upstreamBlock.cacheable ? upstreamBlock.text : undefined

  // Thinking eligibility: same set as V2 + V3_PREMIUM_OPUS_SECTIONS.
  // Web search is INCOMPATIBLE with thinking — the research stage already
  // gathered evidence, so we disable web_search on the draft pass entirely.
  const thinking = thinkingConfigFor(input.section.key)
  const webSearch = thinking ? false : (sectionPrompt.webSearch && !shouldDisableWebSearch(input.section.key))

  // Token totals across both attempts — surfaced to the orchestrator so
  // the section row reflects the real spend even when the first try fails.
  let cumulativeInput = 0
  let cumulativeOutput = 0
  let lastModelUsed = ""

  /**
   * Single LLM call → parse attempt. Returns a parsed draft on success or
   * an error tuple {kind: "parse"|"llm", err, raw} on failure so the caller
   * can decide whether to retry.
   *
   * Tries section.parse() first (the canonical Zod path). On parse failure,
   * runs one text-level repair via safeParseJSON. If that still fails, the
   * caller has the option to issue a corrective LLM retry.
   */
  type Attempt =
    | { ok: true; parsed: ReturnType<typeof input.section.parse>; res: Awaited<ReturnType<typeof callLLM>> }
    | { ok: false; kind: "llm"; err: Error }
    | { ok: false; kind: "parse"; err: Error; raw: string; res: Awaited<ReturnType<typeof callLLM>> }
  async function attempt(opts: {
    systemPrompt: string
    userPrompt:   string
    /** Suppress thinking on retry — when the first try produced bad JSON,
     *  thinking-block scaffolding can re-create the same failure. */
    suppressThinking?: boolean
  }): Promise<Attempt> {
    let res: Awaited<ReturnType<typeof callLLM>>
    try {
      res = await callLLM({
        systemPrompt:    opts.systemPrompt,
        userPrompt:      opts.userPrompt,
        cacheableContext,
        attachments:     input.attachments,
        label: "draft",
        model,
        maxTokens:        sectionPrompt.maxTokens ?? 8_000,
        temperature:      sectionPrompt.temperature,
        webSearch:        opts.suppressThinking ? false : webSearch,
        webSearchMaxUses: sectionPrompt.webSearchMaxUses,
        thinking:         opts.suppressThinking ? null : thinking,
        timeoutMs:        sectionPrompt.timeoutMs,
      })
    } catch (e) {
      return { ok: false, kind: "llm", err: e as Error }
    }
    cumulativeInput  += res.inputTokens  ?? 0
    cumulativeOutput += res.outputTokens ?? 0
    lastModelUsed     = res.modelUsed
    try {
      const parsed = input.section.parse(res.text)
      return { ok: true, parsed, res }
    } catch (parseErr) {
      // One text-level repair pass (strips markdown fences, fixes trailing
      // commas, etc.). If it succeeds we're done; otherwise we surface the
      // raw response so the corrective retry can quote it back.
      const repaired = await safeParseJSON(res.text, "anthropic").catch(() => null)
      if (repaired) {
        try {
          const parsed = input.section.parse(JSON.stringify(repaired))
          return { ok: true, parsed, res }
        } catch (e2) {
          return { ok: false, kind: "parse", err: e2 as Error, raw: res.text, res }
        }
      }
      return { ok: false, kind: "parse", err: parseErr as Error, raw: res.text, res }
    }
  }

  // ── Attempt 1: the section's normal prompt ───────────────────────────
  let result = await attempt({ systemPrompt, userPrompt })

  // ── Attempt 2 (self-correct): only when attempt 1 failed at the parse
  //     step. Skips when the LLM call itself failed (timeout, rate-limit) —
  //     a corrective prompt won't fix a network error and would waste tokens.
  //
  // The retry quotes back the raw output and the Zod parse error so the
  // model knows exactly what to fix. Thinking + web_search disabled for
  // determinism. Single-shot — if THIS still doesn't parse, the section
  // legitimately fails and gets refunded by the orchestrator.
  if (!result.ok && result.kind === "parse") {
    const offendingPreview = result.raw.slice(0, 4_000)
    const errPreview = (result.err.message || "Unknown parse error").slice(0, 800)
    const correctiveSystem = [
      sectionPrompt.systemPrompt,
      ``,
      `─── SELF-CORRECT (your previous output failed to parse) ───`,
      `You ALREADY produced output for this section. It FAILED schema validation.`,
      `Read the parser error, look at your previous output below, and emit a CORRECTED`,
      `version that satisfies the schema EXACTLY.`,
      ``,
      `HARD RULES THIS TIME:`,
      `1. Return ONLY a single raw JSON object. No markdown fences. No prose before or after.`,
      `2. Match the schema EXACTLY — every required field present, every enum value spelled correctly.`,
      `3. Keep the same content/conclusions; only fix structural issues.`,
      `4. If a required field is genuinely unknown, use an empty string "" or [] — do NOT omit it.`,
    ].join("\n")
    const correctiveUser = [
      sectionPrompt.userPrompt,
      ``,
      `─── PARSER ERROR ───`,
      errPreview,
      ``,
      `─── YOUR PREVIOUS OUTPUT (fix this) ───`,
      offendingPreview,
      ``,
      `Now return the CORRECTED JSON only:`,
    ].join("\n")
    const retry = await attempt({
      systemPrompt:     correctiveSystem,
      userPrompt:       correctiveUser,
      suppressThinking: true,
    })
    if (retry.ok) {
      result = retry
    }
  }

  if (result.ok) {
    return {
      draft: {
        content:      result.parsed.content,
        rawText:      result.parsed.rawText ?? result.res.text,
        warnings:     result.parsed.warnings ?? [],
        inputTokens:  cumulativeInput,
        outputTokens: cumulativeOutput,
        modelUsed:    result.res.modelUsed,
      },
      metrics: {
        stage:        "draft",
        durationMs:   Date.now() - t0,
        inputTokens:  cumulativeInput,
        outputTokens: cumulativeOutput,
        modelUsed:    result.res.modelUsed,
        ok:           true,
      },
    }
  }

  // Both attempts failed (or LLM call itself errored) — return null draft so
  // the orchestrator refunds the section and marks it failed.
  const errMsg = result.kind === "llm"
    ? `LLM call failed: ${result.err.message ?? "unknown"}`
    : `Schema validation failed after self-correct: ${result.err.message ?? "unknown"}`
  return {
    draft: null,
    metrics: {
      stage:        "draft",
      durationMs:   Date.now() - t0,
      inputTokens:  cumulativeInput || undefined,
      outputTokens: cumulativeOutput || undefined,
      modelUsed:    lastModelUsed || undefined,
      ok:           false,
      errorMsg:     errMsg,
    },
  }
}

export function draftStageCost(draft: DraftOutput | null, metrics: StageMetrics): number {
  const tokens = draft ?? (metrics.inputTokens && metrics.outputTokens ? {
    modelUsed: metrics.modelUsed ?? "",
    inputTokens: metrics.inputTokens,
    outputTokens: metrics.outputTokens,
  } : null)
  if (!tokens || !tokens.modelUsed) return 0
  return costForCall({
    modelUsed: tokens.modelUsed,
    inputTokens: tokens.inputTokens,
    outputTokens: tokens.outputTokens,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
  })
}

/** Re-export so orchestrator can decide model tag for cost dashboards. */
export type { ModelTag }
