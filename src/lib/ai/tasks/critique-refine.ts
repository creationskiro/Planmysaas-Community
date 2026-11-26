/**
 * critique-refine.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * DELIBERATION PASS for blueprint generation.
 *
 * Single-shot generation (draft → done) is what a raw ChatGPT prompt does. A
 * human principal reviewer instead drafts, then RE-READS the draft against a
 * hard bar and sharpens it — cutting generic filler, grounding every call in
 * the real validation findings, fixing priority/sequencing. That deliberation
 * is exactly what the idea-validation v3 pipeline does (draft → critique →
 * refine) and it's the single biggest quality lever the blueprint generators
 * were missing.
 *
 * This helper adds that pass generically to any artifact:
 *   1. CRITIQUE — a ruthless reviewer scores the draft and lists specific,
 *      located issues. If the draft is already strong, it says so and we skip
 *      the refine (keeps the cost increase proportional to real gaps).
 *   2. REFINE — rewrites the artifact fixing every issue, same JSON schema.
 *
 * Fully fail-safe: any error, empty critique, or unparseable refine returns
 * the ORIGINAL artifact unchanged — deliberation can only improve, never break.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { generate, safeParseJSON } from "../router"
import { inByoScript, rethrowByoSignal } from "../byo-script"
import { MODELS } from "@/lib/ai/models"
import type { AIProvider } from "../router"

export interface CritiqueIssue {
  location: string   // which field / item the problem is in
  problem: string    // what's wrong, specifically
  fix: string        // concrete instruction to fix it
}

interface CritiqueResult {
  verdict: "strong" | "needs_work"
  issues: CritiqueIssue[]
}

export interface CritiqueRefineArgs<T> {
  /** Human label, e.g. "Feature Specifications", "System Architecture". */
  artifactName: string
  /** The freshly generated artifact (draft). */
  artifact: T
  /** The SAME project-context block the generator used — so the critique is
   *  grounded in the product + validation findings, not judged in a vacuum. */
  contextBlock: string
  /** Artifact-specific things a great reviewer checks, in addition to the
   *  universal generic/ungrounded/shallow/priority checks. */
  critiqueFocus: string
  /** One-line reminder of the exact JSON shape refine must return. */
  schemaHint: string
  /** Max tokens for the refine call — should match the generator's own limit
   *  (refine re-emits the full artifact). Critique uses a small fixed budget. */
  refineMaxTokens: number
  provider?: AIProvider
  model?: string
  /** Reasoning effort for the refine call (reasoning models). Unset = the
   *  provider default, which on a long structured artifact can spend the
   *  token budget thinking and truncate the JSON. */
  refineReasoningEffort?: "minimal" | "low" | "medium" | "high"
  /**
   * Deterministic must-fix issues for an artifact — the cross-stage
   * consistency checks (src/lib/blueprint/consistency.ts). Run on the draft
   * and on every refined version. Unlike the critic's issues these are not
   * opinions: a draft with any of them is never "strong", even if the critic
   * says so or the critique call fails, and the refined version is checked
   * again with one more targeted pass if anything is still wrong.
   */
  mustFix?: (artifact: T) => CritiqueIssue[]
}

/**
 * Runs a critique → refine deliberation pass over a generated artifact.
 * Returns the refined artifact, or the original if the draft is already strong
 * or anything goes wrong.
 */
export async function critiqueAndRefine<T>(args: CritiqueRefineArgs<T>): Promise<T> {
  const provider: AIProvider = args.provider ?? "openai"
  const model = args.model ?? MODELS.openai.chat
  const artifactJson = JSON.stringify(args.artifact, null, 2)
  const mustFix = (a: T): CritiqueIssue[] => {
    if (!args.mustFix) return []
    try { return args.mustFix(a) } catch { return [] }
  }
  const forced = mustFix(args.artifact)

  // ── 1. CRITIQUE ─────────────────────────────────────────────────────────
  // On the founder's own AI (lib/ai/byo-script.ts) the optional critic is
  // skipped — its brief already asks for a self-reviewed answer, and every
  // critique would be one more step for it to write. The must-fix checks
  // below still run, and their refines are prompts it answers.
  if (inByoScript() && !forced.length) return args.artifact
  let critique: CritiqueResult
  if (inByoScript()) critique = { verdict: "needs_work", issues: [] }
  else try {
    const critiqueSystem = `You are a ruthless Principal Reviewer at a top-tier product studio. You review generated planning artifacts before they reach a founder building a real commercial SaaS. Your only job is to catch everything that separates a billion-dollar-grade artifact from a generic AI answer. You are specific, located, and unsparing — but you never rewrite; you only diagnose. Return ONLY valid JSON.`

    const critiqueUser = `${args.contextBlock}

Below is a generated ${args.artifactName} for this product. Judge it hard.

${args.artifactName} (draft):
${artifactJson}

Flag every instance of these problems:

UNIVERSAL:
- GENERIC filler — any entry that could be copy-pasted into a different product. Name the entry.
- UNGROUNDED — any claim, number, priority, or scope decision NOT tied to the validation findings (personas, problem, TAM/SAM/SOM, competitors, risks, willingness-to-pay, primary channel) when those findings are present in the context above.
- SHALLOW — vague descriptions, fragments instead of full reasoning, lists shorter than the product warrants.
- WRONG PRIORITY / SEQUENCING — items ordered or scoped without justification from the validated evidence.
- NO SHARP CALLS — a great artifact makes decisions ("build this first because X", "do NOT build Y yet", "this risk kills the product"). Flag where it hedges instead of deciding.

${args.critiqueFocus}

Return JSON exactly:
{
  "verdict": "strong" | "needs_work",
  "issues": [
    { "location": "which field or item", "problem": "the specific weakness", "fix": "a concrete instruction to fix it" }
  ]
}
"strong" = genuinely implementation-grade and grounded; issues may be empty.
"needs_work" = at least the listed issues must be fixed. Be honest — most first drafts are "needs_work".`

    const res = await generate({
      provider,
      model,
      temperature: 0.2,
      // 2500 truncated on every stage of a live run (reasoning tokens count
      // against it), and each truncation cost a full retry at 4500.
      maxTokens: 6000,
      systemPrompt: critiqueSystem,
      userPrompt: critiqueUser,
    })
    critique = await safeParseJSON<CritiqueResult>(res.content, provider)
  } catch (err) {
    rethrowByoSignal(err)
    console.warn(`[critique-refine] critique failed for ${args.artifactName}:`, (err as Error)?.message)
    // The critic is optional; the consistency checks are not.
    if (!forced.length) return args.artifact
    critique = { verdict: "needs_work", issues: [] }
  }

  // Draft already strong (or no concrete issues) → skip refine, save the call.
  if (!forced.length && (!critique || critique.verdict === "strong" || !critique.issues?.length)) {
    return args.artifact
  }

  // ── 2. REFINE ───────────────────────────────────────────────────────────
  const first = await refineOnce(args, provider, model, artifactJson, [...forced, ...(critique?.issues ?? [])])
  if (first == null) return args.artifact

  // ── 3. CONVERGE ─────────────────────────────────────────────────────────
  // A rewrite that fixes the reviewer's points can still break a hard
  // constraint, or miss one. One more pass, on only what is still wrong, and
  // kept only if it actually leaves fewer violations.
  const remaining = mustFix(first)
  if (!remaining.length) return first
  const second = await refineOnce(args, provider, model, JSON.stringify(first, null, 2), remaining)
  if (second != null && mustFix(second).length < remaining.length) return second
  return first
}

async function refineOnce<T>(
  args: CritiqueRefineArgs<T>,
  provider: AIProvider,
  model: string,
  artifactJson: string,
  issues: CritiqueIssue[],
): Promise<T | null> {
  try {
    const issuesBlock = issues
      .map((i, n) => `${n + 1}. [${i.location}] ${i.problem}\n   → Fix: ${i.fix}`)
      .join("\n")

    const refineSystem = `You are the Senior Architect who wrote the artifact. A Principal Reviewer returned a critique. Rewrite the ENTIRE artifact fixing every issue — sharper, more specific, fully grounded in the validation findings. Keep the exact same JSON schema. Return ONLY valid JSON, no commentary.`

    const refineUser = `${args.contextBlock}

Here is the current ${args.artifactName} and the reviewer's critique. Produce the improved version.

CURRENT ${args.artifactName}:
${artifactJson}

REVIEWER CRITIQUE — fix ALL of these:
${issuesBlock}

Rules for the rewrite:
- Fix every issue above. Do not just re-word — genuinely deepen and ground each weak entry.
- Every entry must be specific to THIS product and, where the context provides validation findings, tie back to them (persona names, the primary problem, real competitors, top risks, TAM/SAM/SOM, willingness-to-pay, primary channel).
- Preserve anything the critique did NOT flag — do not regress strong parts.
- Issues marked [consistency] are hard constraints set by earlier stages of this plan (the BLUEPRINT SPINE in the context). Apply their fix exactly: use the names they list verbatim, and do not trade one violation for another.
- Return the FULL artifact (not a diff) in this exact shape: ${args.schemaHint}
- Return ONLY the JSON.`

    const res = await generate({
      provider,
      model,
      temperature: 0.25,
      maxTokens: args.refineMaxTokens,
      ...(args.refineReasoningEffort ? { reasoningEffort: args.refineReasoningEffort } : {}),
      systemPrompt: refineSystem,
      userPrompt: refineUser,
    })
    const refined = await safeParseJSON<T>(res.content, provider)
    // Guard: parse can return null/garbage on a bad response — keep the draft.
    if (refined == null || (Array.isArray(args.artifact) && !Array.isArray(refined))) {
      return null
    }
    return refined
  } catch (err) {
    rethrowByoSignal(err)
    console.warn(`[critique-refine] refine failed for ${args.artifactName} — keeping draft:`, (err as Error)?.message)
    return null
  }
}
