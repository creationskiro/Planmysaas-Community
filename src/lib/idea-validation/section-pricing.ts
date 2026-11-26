/**
 * Per-section credit pricing — single source of truth.
 * ───────────────────────────────────────────────────────────────────────────
 * Phase B of the v2 rebuild (2026-05-18). Replaces the old tier-flat actions
 * (idea-validation.quick / .full / .upgrade) with one of two per-section
 * actions:
 *
 *   • idea-validation.section-standard  → 20 credits  → most sections
 *   • idea-validation.section-premium   → 50 credits  → reasoning-heavy
 *
 * Adding a new section:
 *   1. Default is `standard` (20 cr). No code change needed.
 *   2. If the section needs Opus 4.7 / extended thinking / heavy multi-step
 *      reasoning, add its key to PREMIUM_SECTION_KEYS below.
 *
 * Anything that wants "what does this section cost?" MUST import from this
 * file. Don't hardcode credit numbers elsewhere — the value will drift the
 * moment we adjust pricing.
 *
 * Spec: docs/idea-validation/05-COST-MODEL.md is being superseded by this
 * file and the v2 rebuild plan (project_idea_validation_v2_rebuild.md memory).
 */

import type { CreditAction } from "@/lib/credits/plans"
import { CREDIT_COSTS } from "@/lib/credits/plans"
import { IS_METERED } from "@/lib/credits/mode"
import { estimateCredits } from "@/lib/credits/metered"

/**
 * Sections classified as "Premium reasoning" — they run on Opus 4.7 or
 * Sonnet 4.6 + extended thinking and represent the most consequential
 * outputs in the report.
 *
 * Locked 2026-05-17 by user: these 5 are premium, EVERYTHING ELSE is
 * standard. Use a frozen set so callers can `has()` lookup safely.
 */
export const PREMIUM_SECTION_KEYS: ReadonlySet<string> = new Set([
  // Greenfield (kind="new") — the verdict is the single highest-stakes output
  "quick-verdict",
  // Upgrade (kind="upgrade") — same role as quick-verdict
  "upgrade-verdict",
  // Risk register — 8-12 risks scored with mitigations; pure reasoning chain
  "risk-register",
  // JTBD analysis — the Ulwick 4-force / switch-interview framework is one
  // of the hardest sections to get right without dedicated thinking budget
  "jtbd-analysis",
  // Validation experiments — hypothesis design + success-criteria chains
  "validation-experiments",
  // Phase H additions (2026-05-18) — strategic synthesis sections that need
  // deep reasoning. Each one bridges multiple upstream sections into a
  // strategic artifact (SWOT, Porter's, BMC, PMF). These are the sections
  // that justify "we beat raw Claude output" — they require the full
  // dependency context + extended-thinking reasoning to do well.
  "swot",
  "porters-five-forces",
  "business-model-canvas",
  "pmf-score",
])

export type SectionPricingTier = "standard" | "premium"

/**
 * Pipeline pricing tier (2026-05-27) — V3 Pro adds the 6-stage runner with
 * Plan/Research/Critique/Polish on top of Draft. Pro-tier charges run ~50%
 * higher per section. Default "standard" (V2 pipeline) so existing callers
 * keep their current cost.
 */
export type PipelinePricingTier = "standard" | "pro"

/** Returns "premium" for the 5 premium sections, "standard" otherwise. */
export function getSectionPricingTier(sectionKey: string): SectionPricingTier {
  return PREMIUM_SECTION_KEYS.has(sectionKey) ? "premium" : "standard"
}

/**
 * Returns the CreditAction string to charge for a given section. Use this
 * with `charge({ action: getSectionCreditAction(key), ... })` so the ledger
 * reason-string is stable + grep-able.
 *
 * V3 Pro tier (pipelineTier="pro") routes to the pro-standard / pro-premium
 * action variants registered in plans.ts at 35 / 80 credits respectively.
 */
export function getSectionCreditAction(
  sectionKey: string,
  pipelineTier: PipelinePricingTier = "standard",
): CreditAction {
  const isPremium = getSectionPricingTier(sectionKey) === "premium"
  if (pipelineTier === "pro") {
    return isPremium
      ? "idea-validation.section-pro-premium"
      : "idea-validation.section-pro-standard"
  }
  return isPremium
    ? "idea-validation.section-premium"
    : "idea-validation.section-standard"
}

/**
 * Returns the integer credit cost for a section. Pulls from CREDIT_COSTS
 * so a future repricing only needs to touch plans.ts.
 */
export function getSectionCreditCost(
  sectionKey: string,
  pipelineTier: PipelinePricingTier = "standard",
): number {
  const action = getSectionCreditAction(sectionKey, pipelineTier)
  // Metered: what the section typically costs — the real charge is its usage.
  return IS_METERED ? estimateCredits(action) : CREDIT_COSTS[action]
}

/**
 * Sums credit cost across a list of section keys — used by intake UI to
 * show "Validating this idea will cost X credits" before the user commits.
 *
 * Skips unknown keys silently (returns partial total). Caller can detect
 * by comparing `sectionKeys.length` to the input length if strictness
 * matters.
 *
 * pipelineTier defaults to "standard". Pass "pro" for V3 Pro Validation
 * cost previews (~75% higher total).
 */
export function totalCreditsForSections(
  sectionKeys: readonly string[],
  pipelineTier: PipelinePricingTier = "standard",
): number {
  let total = 0
  for (const key of sectionKeys) total += getSectionCreditCost(key, pipelineTier)
  return total
}

/** A whole report at "pro" pricing, for screens that quote it before a run
 *  (the section registry is too heavy to load in the browser). Kept equal to
 *  the registry's sum by __tests__/run-reliability.test.ts. */
export const FULL_REPORT_CREDITS = 1410
export const UPGRADE_REPORT_CREDITS = 220

// Server-only charge/refund helpers live in `section-pricing-server.ts` —
// they need the ledger which transitively imports nodemailer (Node-only).
// Keeping them out of this file lets client components import the pure
// pricing lookups above without dragging `child_process` into the browser
// bundle. Split was made 2026-05-24 after a Turbopack build error.
