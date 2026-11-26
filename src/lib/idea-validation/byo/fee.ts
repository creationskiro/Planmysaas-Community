/**
 * The own-AI step fee — what one section costs when the founder's AI writes it
 * (over MCP, byo/steps.ts) or the run goes on the founder's own key
 * (orchestrator-v3 with ownAnthropicKey). A flat fee, never a model cost.
 */


export const BYO_STEP_ACTION = "idea-validation.byo-step" as const

/** What one saved section costs. Community Edition: nothing, there are no
 *  credits on a self-hosted install. */
export function byoStepFee(): number {
  return 0
}
