/**
 * Precompute for `tech-stack-lockin` section.
 *
 * Reads STACK_CATALOG, picks 1-3 use-cases from idea keywords, returns the
 * matched components as EvidenceItems. The LLM then synthesises which lockins
 * matter most for THIS founder + when to invest in escape hatches.
 */

import type { PrecomputeContext, PrecomputeResult } from "./types"
import { STACK_CATALOG, detectUseCases, type StackComponent } from "./tech-stack-catalog"
import { validationMarket } from "../../market"

function formatStackEvidence(stack: StackComponent, india: boolean): { quote: string; relevance: string } {
  return {
    quote: [
      `${stack.vendor} (${stack.category}) — ${stack.whatItDoes}`,
      india && stack.indianPricing ? `Pricing (India): ${stack.indianPricing}` : "",
      `Lock-in: ${stack.lockInSeverity}.`,
    ].filter(Boolean).join(" ").slice(0, 500),
    relevance: [
      `Exit pain: ${stack.exitPain}`,
      `Escape hatch: ${stack.escapeHatch}`,
      `When to invest: ${stack.hatchTiming}`,
    ].join(" ").slice(0, 400),
  }
}

export const techStackPrecompute = async (ctx: PrecomputeContext): Promise<PrecomputeResult> => {
  // India when the founder said so, or the idea plainly is (UPI, GST, rupees).
  const india = validationMarket(ctx.intake).isIndia || /\b(india|indian|upi|gst|rupee)\b/i.test(ctx.rawIdea)
  const useCases = detectUseCases(ctx.rawIdea, { india })
  const seen = new Set<string>()
  const items: PrecomputeResult["items"] = []
  const now = new Date().toISOString()

  for (const useCase of useCases) {
    const components = STACK_CATALOG[useCase]
    if (!components) continue
    for (const stack of components) {
      // De-dupe across use-cases (e.g., universal email appears once even if
      // multiple use-cases overlap).
      const key = `${stack.vendor}|${stack.category}`
      if (seen.has(key)) continue
      seen.add(key)
      const { quote, relevance } = formatStackEvidence(stack, india)
      items.push({
        source: stack.sourceUrl,
        sourceType: "internal",
        quote,
        relevance,
        confidence: "high",
        fetchedAt: now,
      })
    }
  }

  return {
    items,
    stillNeeded: items.length === 0
      ? [`Find common tech stack components for this idea type.`]
      : [`Apply these stack components to this founder's specific idea — pick top 5-8 most relevant for their MVP.`],
    errors: [],
  }
}
