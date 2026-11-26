/**
 * Recovery Recipes (spec §10, P2.2).
 *
 * A recipe = a pattern matcher on a failed tool result + an automatic
 * recovery action. Consulted by `executeWithRecovery()` BEFORE the error
 * bubbles to the model, so the loop can self-heal known transient
 * failures without burning a model turn on retry logic.
 *
 * Why a static table (vs. dynamic policies):
 *   - The failure modes are well-known and finite.
 *   - The model already has its own "retry with different shape" instinct
 *     for VALIDATION errors — recipes target ALL OTHER errors that the
 *     model can't fix on its own (rate limits, timeouts, intermittent
 *     external API failures, etc.).
 *   - Static = inspectable, testable, no LLM call needed to decide.
 */

import type { ToolError } from "../tools/types"
import type { ErrCode } from "../tools/envelope"

export type RecipeAction =
  | { kind: "retry";          delayMs: number }                       // simple wait + retry same call
  | { kind: "retry-cheaper";  delayMs: number }                       // retry with cheaper model (loop hint)
  | { kind: "annotate";       hint: string }                          // pass through with extra hint to model
  | { kind: "give-up" }                                               // surface to user, stop recovery

export interface Recipe {
  /** Stable id — surfaces in events for observability. */
  id:           string
  /** Human-readable rationale shown in events / logs. */
  description:  string
  /** Maximum number of *recovery attempts* this recipe allows. */
  maxAttempts:  number
  /** Pattern: matches when ALL of code/messageRegex/retryable agree. */
  match: {
    codes?:        ErrCode[]
    messageRegex?: RegExp
    /** Only match if `error.retryable === true` (or undefined to ignore). */
    retryableOnly?: boolean
  }
  /** What to do once matched. */
  action: RecipeAction
}

/**
 * Recipe table. Order matters — the FIRST match wins. Specific patterns
 * should appear before catch-alls.
 */
export const RECIPES: Recipe[] = [
  {
    id:          "rate-limit-backoff",
    description: "Provider rate-limited us — wait + retry once.",
    maxAttempts: 1,
    match:       { codes: ["RATE_LIMITED"] },
    action:      { kind: "retry", delayMs: 30_000 },
  },
  {
    id:          "external-api-flake",
    description: "External API blipped — short delay + single retry.",
    maxAttempts: 1,
    match:       { codes: ["EXTERNAL_API"], retryableOnly: true },
    action:      { kind: "retry", delayMs: 2_000 },
  },
  {
    id:          "model-output-invalid",
    description: "Model returned unparseable JSON — annotate so it tightens its next attempt.",
    maxAttempts: 0, // pure annotation — no auto-retry; we want the model to fix it
    match:       { codes: ["MODEL_OUTPUT_INVALID"] },
    action:      {
      kind: "annotate",
      hint: "Your previous output failed JSON parsing. Re-emit STRICT JSON only — no prose, no code fences, every key quoted.",
    },
  },
  {
    id:          "validation-shape-hint",
    description: "Tool input failed Zod validation — give the model a structured retry hint.",
    maxAttempts: 0, // model handles VALIDATION on its own; just enrich the message
    match:       { codes: ["VALIDATION"] },
    action:      {
      kind: "annotate",
      hint: "Your tool call had an invalid shape. Inspect the `details[]` field for path/message pairs and re-emit ONE corrected tool call.",
    },
  },
  {
    id:          "conflict-pipeline-lock",
    description: "Pipeline lock held by another in-flight task — wait briefly, retry once.",
    maxAttempts: 1,
    match:       { codes: ["CONFLICT"], retryableOnly: true },
    action:      { kind: "retry", delayMs: 5_000 },
  },
  {
    id:          "budget-exceeded",
    description: "Hit per-call budget cap — surface immediately; no retry.",
    maxAttempts: 0,
    match:       { codes: ["BUDGET_EXCEEDED"] },
    action:      { kind: "give-up" },
  },
  {
    id:          "permission-denied",
    description: "Capability check failed — never retry; surface to user.",
    maxAttempts: 0,
    match:       { codes: ["PERMISSION_DENIED"] },
    action:      { kind: "give-up" },
  },
  {
    id:          "credits-exhausted",
    description: "Workspace out of credits — surface so the user can top up.",
    maxAttempts: 0,
    match:       { codes: ["INSUFFICIENT_CREDITS"] },
    action:      { kind: "give-up" },
  },
  {
    id:          "internal-message-timeout",
    description: "Model timeout signature in message — retry once with cheaper model.",
    maxAttempts: 1,
    match:       { messageRegex: /timeout|timed out|deadline exceeded/i },
    action:      { kind: "retry-cheaper", delayMs: 1_000 },
  },
]

/**
 * Find the first recipe that matches this error. Returns `null` if no
 * recipe applies — caller should surface the error as-is.
 *
 * `attempt` is the number of recovery attempts already made for this
 * specific tool call (0 on first failure). When attempt >= recipe.maxAttempts
 * the recipe is skipped so retries don't loop forever.
 */
export function pickRecipe(error: ToolError, attempt: number): Recipe | null {
  for (const r of RECIPES) {
    if (r.match.codes && !r.match.codes.includes(error.code as ErrCode)) continue
    if (r.match.messageRegex && !r.match.messageRegex.test(error.message)) continue
    if (r.match.retryableOnly && error.retryable !== true) continue

    // For action.kind === "annotate" we always allow (maxAttempts = 0 OK).
    // For retry-style actions, attempt must be strictly less than maxAttempts.
    if (r.action.kind === "annotate") return r
    if (r.action.kind === "give-up")  return r
    if (attempt >= r.maxAttempts)     continue

    return r
  }
  return null
}
