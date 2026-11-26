/**
 * What a validation run actually cost, priced per model.
 *
 * This file used to hold two constants — $3 and $15 per MTok — and apply them
 * to every run regardless of which model produced it. Those are Sonnet's
 * prices. Any run that used Opus was therefore recorded at a fifth of its real
 * cost, and the `totalUsd` stamped on the report said so.
 *
 * That is how a five-fold overspend stayed invisible for weeks: 64 idea
 * sections ran on claude-opus-5 (see the ANTHROPIC_CHAT_MODEL fix in
 * src/lib/ai/models.ts), costing about $179, and every surface in the app
 * reported them as $36. A meter that cannot be wrong about the cheap case and
 * badly wrong about the expensive one is worse than no meter: it is a meter
 * that only misleads when it matters.
 *
 * Prices are per 1M tokens, from the public price cards. Keep them current;
 * an unknown model falls back to the most expensive tier so a new model that
 * nobody priced shows up as too expensive rather than as free.
 */

// This file now delegates to the one price book in src/lib/ai/pricing.ts.
// Two price tables for the same models is how the first one drifted: it held
// Sonnet's rates and applied them to Opus runs.

import { priceFor, costOf as costOfTokens, PRICE_VERSION } from "@/lib/ai/pricing"

export { PRICE_VERSION }

/** USD spend for a single run or section given its token counts. */
export function estimateUsd(inputTokens: number, outputTokens: number, model?: string | null): number {
  return costOfTokens(model, { input: inputTokens, output: outputTokens }).costUsd
}

/** Cost of a set of sections, each priced by the model it actually used. A run
 *  mixes verdict sections with body sections, so one blended rate is wrong for
 *  both. */
export function estimateUsdByModel(
  rows: { inputTokens?: number | null; outputTokens?: number | null; modelUsed?: string | null }[],
): number {
  return rows.reduce(
    (sum, r) => sum + estimateUsd(r.inputTokens ?? 0, r.outputTokens ?? 0, r.modelUsed),
    0,
  )
}

export { priceFor }
