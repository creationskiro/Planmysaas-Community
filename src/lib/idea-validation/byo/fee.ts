/**
 * The own-AI step fee — what one section costs when the founder's AI writes it
 * (over MCP, byo/steps.ts) or the run goes on the founder's own key
 * (orchestrator-v3 with ownAnthropicKey). A flat fee, never a model cost.
 */

import { estimateCredits } from "@/lib/credits/metered"
import { CREDIT_COSTS } from "@/lib/credits/plans"
import { IS_METERED } from "@/lib/credits/mode"

export const BYO_STEP_ACTION = "idea-validation.byo-step" as const

/** What one saved section costs, in the unit the account is billed in. */
export function byoStepFee(): number {
  return IS_METERED ? estimateCredits(BYO_STEP_ACTION) : CREDIT_COSTS[BYO_STEP_ACTION]
}
