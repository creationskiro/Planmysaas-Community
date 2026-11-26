// ────────────────────────────────────────────────────────────────────────────
// The metered credit rule — decided by the owner on 2026-10-04.
//
//   1 credit = $0.01 of the founder's money.
//   Every piece of AI work costs what its model calls cost us × 2.5.
//
//     credits = ⌈ cost of the run's calls (USD, lib/ai/pricing.ts) × 2.5 ÷ $0.01 ⌉
//
// One rule everywhere: Idea Validation, every project stage, Nova, Sabha's
// agents, Growth, the Developer and Ops. A "run" is one user-visible piece of
// work; its calls share AiUsageEvent.runId (lib/ai/usage-context.ts).
//
// Plans: Free 100, Starter 2,500, Pro 5,000, Team 15,000 a month (owner,
// 2026-10-14; ALLOWANCE in plans.ts). Estimates are priced in money, not in
// plan size, so they do not move when the allowances do.
//
// Which system charges is lib/credits/mode.ts. In "fixed" mode this file is
// what the shadow report compares today's charges with; in "metered" mode it
// is what charges. Only calls paid with OUR key count — a user's own key is
// never billed as model cost.
// ────────────────────────────────────────────────────────────────────────────

import { ALLOWANCE, CREDIT_COSTS, type CreditAction, type PlanId } from "./plans"
import { IS_METERED } from "./mode"

export const CREDIT_USD = 0.01
export const MARKUP = 2.5

/** Credits for a run that cost us `costUsd`, rounded up; any spend ≥ 1. */
export function meteredCredits(costUsd: number): number {
  if (!(costUsd > 0)) return 0
  return Math.max(1, Math.ceil((costUsd * MARKUP) / CREDIT_USD - 1e-9))
}

/** Monthly credits per plan under the metered rule: the price in cents. */
export const METERED_ALLOWANCE: Record<PlanId, number> = ALLOWANCE.metered

/** How many metered credits one fixed credit is worth on a plan — what the
 *  switch multiplies a balance by so it keeps its value. Always the FIXED
 *  allowance underneath: PLANS already shows the metered numbers once the
 *  mode is flipped, and dividing by them would convert nothing. */
export function balanceConversion(plan: PlanId | string | null | undefined): number {
  const p = (plan && plan in ALLOWANCE.fixed ? plan : "free") as PlanId
  return ALLOWANCE.metered[p] / ALLOWANCE.fixed[p]
}

/**
 * Estimates recalibrated to the typical (p75) metered cost measured in the
 * shadow data (`npm run metered:readiness`, 2026-10-14, 9 days, 112 charged
 * runs). Only actions with 5+ runs are listed; the rest keep the fixed-price
 * fallback below until they have enough runs to price from.
 */
export const CALIBRATED_ESTIMATES: Partial<Record<CreditAction, number>> = {
  "idea-validation.section-pro-standard": 164,  // 30 runs (was 114)
  "idea-validation.section-pro-premium":   75,  //  6 runs (was 261)
  "idea.suggest-tags":                      1,  // 22 runs (was 3)
  "documentation.basic":                    5,  //  8 runs (was 26)
  // Not measured: a flat fee for a section the founder's own AI wrote
  // (the owner's "small per-step fee", 2026-10-14). No model cost of ours.
  "idea-validation.byo-step":               2,
}

/**
 * What an action typically costs in metered credits — shown before the work
 * starts ("~N credits") and required as balance to start it. A metered charge
 * is only known when the work is done, so this is a forecast, not the price.
 *
 * Until the shadow data recalibrates it (Admin → AI Spend shows each action's
 * typical metered cost), it is today's fixed price at Starter's worth per
 * credit — what the founder pays for the action today, in the new unit.
 */
/** What one fixed credit cost a Starter founder, in cents (= metered credits):
 *  $49 / 1,500. Prices the fallback estimates in money, whatever plans give. */
const FIXED_CREDIT_CENTS = 4900 / ALLOWANCE.fixed.starter

export function estimateCredits(action: CreditAction | string): number {
  const calibrated = CALIBRATED_ESTIMATES[action as CreditAction]
  if (calibrated !== undefined) return calibrated
  const fixed = CREDIT_COSTS[action as CreditAction]
  if (fixed === undefined) return 1
  return Math.max(1, Math.round(fixed * FIXED_CREDIT_CENTS))
}

/** An action's price as shown before it runs: exact on fixed credits, its
 *  typical cost on metered credits (the charge there is the work's usage). */
export function priceOf(action: CreditAction): number {
  return IS_METERED ? estimateCredits(action) : CREDIT_COSTS[action]
}

/** "20 credits" on fixed credits; "~65 credits" on metered. */
export function priceLabel(action: CreditAction, unit = "credits"): string {
  return `${IS_METERED ? "~" : ""}${priceOf(action).toLocaleString("en-US")} ${unit}`
}

/** A fixed-credit amount in the unit in force — for figures written against
 *  the fixed catalogue (a document pack), worth the same at Starter's price. */
export function inCreditUnit(fixedCredits: number): number {
  return IS_METERED ? Math.round(fixedCredits * FIXED_CREDIT_CENTS) : fixedCredits
}
