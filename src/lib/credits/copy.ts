// ────────────────────────────────────────────────────────────────────────────
// Credit figures for words — marketing pages, docs, FAQs, terms, comparison
// data. Read from the plan and price catalogue, never typed, so the switch to
// metered credits (lib/credits/mode.ts) changes every page with it.
//
// Fixed credits render exactly what these pages said before. Metered credits
// render the new numbers; a claim about what the free credits cover — which
// depends on real costs not known until the switch — reads as the claim that
// stays true in any case: trying the product on a real idea before paying.
// ────────────────────────────────────────────────────────────────────────────

import { PLANS, type CreditAction, type PlanId } from "./plans"
import { IS_METERED } from "./mode"
import { inCreditUnit, priceOf } from "./metered"

const fmt = (n: number) => n.toLocaleString("en-US")

/** "100" / "1,500" / "2,500" / "10,000" — a plan's credits, formatted. */
export const FREE_CREDITS = fmt(PLANS.free.creditsPerCycle)
export const STARTER_CREDITS = fmt(PLANS.starter.creditsPerCycle)
export const PRO_CREDITS = fmt(PLANS.pro.creditsPerCycle)
export const TEAM_CREDITS = fmt(PLANS.team.creditsPerCycle)

/** "~" when prices are estimates (metered), "" when they are fixed. */
export const APPROX = IS_METERED ? "~" : ""

/** An action's price, formatted: "60" fixed, "~196" metered. */
export function priceText(action: CreditAction): string {
  return `${APPROX}${fmt(priceOf(action))}`
}

/** A figure written against the fixed catalogue (a blueprint ≈ 500), in the
 *  unit in force: "500" fixed, "1,634" metered. */
export function amountText(fixedCredits: number): string {
  return fmt(inCreditUnit(fixedCredits))
}

/** How many of something costing `fixedCredits` a plan's month covers. */
export function perMonth(plan: PlanId, fixedCredits: number): number {
  return Math.max(1, Math.round(PLANS[plan].creditsPerCycle / inCreditUnit(fixedCredits)))
}

/** The annual-refund threshold: 10% of a plan's first cycle, formatted. */
export function tenthOfCycle(plan: PlanId): string {
  return fmt(Math.round(PLANS[plan].creditsPerCycle * 0.1))
}

/** A figure written against the fixed catalogue, unformatted ("1200"). */
export function amountRaw(fixedCredits: number): string {
  return String(inCreditUnit(fixedCredits))
}

/** Words that hold on one system and not the other: as written on fixed
 *  credits, the metered sentence once switched. */
export function byMode(fixed: string, metered: string): string {
  return IS_METERED ? metered : fixed
}

/** A claim about what the free credits cover: as written on fixed credits;
 *  on metered credits, the claim that holds whatever the real costs are. */
export function freeCovers(fixedClaim: string, meteredClaim = "lets you try it on a real idea before paying"): string {
  return IS_METERED ? meteredClaim : fixedClaim
}
