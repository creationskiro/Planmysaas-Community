/**
 * Precompute for `brand-naming-check` section.
 *
 * V2 already had a strong implementation via section.enrich (post-parse
 * RDAP + USPTO trademark check). V3's precompute hooks into the same tools
 * BEFORE the LLM draft so the model sees real domain availability + live
 * trademark data while generating the section, not after.
 *
 * If the LLM has not yet proposed names (the section is being run blind),
 * we skip the precompute and let V2's existing enrich step handle it
 * post-parse. The precompute returns an empty evidence pack — research stage
 * then does the LLM call with web_search to propose names.
 */

import type { PrecomputeContext, PrecomputeResult } from "./types"

export const brandPrecompute = async (ctx: PrecomputeContext): Promise<PrecomputeResult> => {
  // Day 3 scope: the existing enrich() step handles brand-naming post-parse
  // (validates RDAP for proposed names + USPTO trademark lookup). Pre-parse
  // there's nothing to look up because the LLM has not yet PROPOSED names.
  //
  // Future enhancement (Day 4+): if intake captures a tentative brand name,
  // pre-compute its availability so the LLM can address it directly in the
  // draft. For now, return empty evidence + let the existing enrich path
  // handle decoration.
  const intentName = (ctx.intake as Record<string, unknown>)?.brandName
  if (typeof intentName === "string" && intentName.length >= 2) {
    return {
      items: [],
      stillNeeded: [
        `Check domain availability for "${intentName}" via RDAP.`,
        `Check USPTO live trademarks containing "${intentName}".`,
        `Propose 5-8 alternative names if the intent name is taken.`,
      ],
      errors: [],
    }
  }
  return {
    items: [],
    stillNeeded: [
      `Propose 5-8 brand-name candidates that fit the idea, then validate each via RDAP + USPTO.`,
    ],
    errors: [],
  }
}
