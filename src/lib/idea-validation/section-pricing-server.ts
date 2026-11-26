/**
 * Per-section charge / refund helpers — SERVER ONLY.
 * ───────────────────────────────────────────────────────────────────────────
 * Split out of `section-pricing.ts` on 2026-05-24 because that file is
 * imported by both client components (which need the pure pricing lookups)
 * and server callers (which need these ledger-mutating helpers). Pulling
 * the `@/lib/credits/ledger` import into a separate module keeps the
 * pricing-lookup file fully client-safe — the ledger transitively imports
 * nodemailer, which uses Node's `child_process` and blows up Turbopack's
 * browser bundle.
 *
 * Rule: anything that wants to MUTATE credits lives here. Anything that
 * just wants to read prices / map sections to tiers / compute totals stays
 * in `section-pricing.ts` (client-safe).
 */

import {
  charge as ledgerCharge,
  refund as ledgerRefund,
  preflight,
  CreditError,
} from "@/lib/credits/ledger"
import { IS_METERED } from "@/lib/credits/mode"
import {
  getSectionCreditAction,
  getSectionCreditCost,
  getSectionPricingTier,
  type SectionPricingTier,
  type PipelinePricingTier,
} from "./section-pricing"

export interface SectionChargeArgs {
  workspaceId: string
  userId:      string
  sectionKey:  string
  ideaId:      string  // surfaced in the ledger note for forensics
  /**
   * Pipeline tier — defaults to "standard" (V2 prices). Pass "pro" from
   * V3 orchestrator to charge the Pro variant (35/80 cr vs 20/50 cr).
   */
  pipelineTier?: PipelinePricingTier
}

/**
 * Charge a workspace for one section. Returns the cost on success. Throws
 * `CreditError` on insufficient credits / plan-gate — caller (orchestrator)
 * decides whether to skip the section or fail the whole run.
 *
 * The reason-string written to CreditLedger is the action name (e.g.
 * "idea-validation.section-premium" or ".section-pro-premium"), so a future
 * audit can grep ledger by tier + pipeline with no joins.
 */
export async function chargeSection(args: SectionChargeArgs): Promise<{
  charged: number
  tier:    SectionPricingTier
}> {
  const pipelineTier = args.pipelineTier ?? "standard"
  const action = getSectionCreditAction(args.sectionKey, pipelineTier)
  const tier   = getSectionPricingTier(args.sectionKey)
  // Metered: a charge never refuses (the price is known only once the section
  // is written), so the balance is checked against the section's estimate
  // before it starts — out of credits pauses the pipeline, as it always has.
  if (IS_METERED) await preflight(args.workspaceId, action)
  await ledgerCharge({
    workspaceId: args.workspaceId,
    userId:      args.userId,
    action,
    note: `Idea ${args.ideaId} · section ${args.sectionKey}${pipelineTier === "pro" ? " · pro" : ""}`,
  })
  return { charged: getSectionCreditCost(args.sectionKey, pipelineTier), tier }
}

export interface SectionRefundArgs {
  workspaceId: string
  userId:      string
  sectionKey:  string
  ideaId:      string
  reason?:     "failed" | "skipped" | "regen-failure" | "interrupted"
  pipelineTier?: PipelinePricingTier
}

/**
 * Refund a single section's charge — call on section failure so the user
 * never pays for content we didn't deliver.
 *
 * Returns the refunded amount. Idempotent on its own — if you call it
 * twice for the same section the user gets refunded twice, so callers
 * MUST gate by section status (only refund on failure).
 */
export async function refundSection(args: SectionRefundArgs): Promise<number> {
  const pipelineTier = args.pipelineTier ?? "standard"
  const amount = getSectionCreditCost(args.sectionKey, pipelineTier)
  const reason = `refund:${getSectionCreditAction(args.sectionKey, pipelineTier)}:${args.reason ?? "failed"}`
  await ledgerRefund({
    workspaceId: args.workspaceId,
    userId:      args.userId,
    amount,
    reason,
    note: `Idea ${args.ideaId} · section ${args.sectionKey} ${args.reason ?? "failed"} — refunded ${amount} credits`,
  })
  return amount
}

/** Re-export so callers can `catch (e instanceof CreditError)` without an
 *  extra import path. */
export { CreditError }
