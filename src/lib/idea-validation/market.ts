/**
 * The founder's target market, as every validation section must read it.
 *
 * Owner report (2026-10-03): international founders got Indian reports —
 * rupee figures, Indian competitors, Indian law — because the shared style
 * guide said "Indian context first" and its examples were all in crore, the
 * legal check defaulted to India, and any payments idea got Razorpay. The
 * intake already asks where the founder sells (geography is a must-ask); this
 * turns that answer into a binding instruction and replaces every default with
 * "use the founder's market — and if it is not stated, assume none".
 *
 * Pure.
 */

import { marketFacts, marketFromIntake } from "@/lib/project-brief/brief"

export interface ValidationMarket {
  /** False when the founder has not said where they sell. */
  stated:   boolean
  global:   boolean
  name:     string
  /** ISO code when known ("PLN"), null when the market's currency is not one we know. */
  currency: string | null
  isIndia:  boolean
}

export function validationMarket(intake: unknown): ValidationMarket {
  const i = (intake && typeof intake === "object" ? intake : {}) as { geography?: unknown; geographyCustom?: unknown }
  const geography = typeof i.geography === "string" ? i.geography : null
  const custom = typeof i.geographyCustom === "string" ? i.geographyCustom : null
  const name = marketFromIntake(geography, custom)
  if (!name) return { stated: false, global: false, name: "", currency: null, isIndia: false }
  const facts = marketFacts(name)
  const global = geography === "global"
  return {
    stated:   true,
    global,
    name,
    currency: global ? "USD" : facts?.currency ?? null,
    isIndia:  facts?.name === "India",
  }
}

/** The binding instruction every section's prompt carries. */
export function targetMarketBlock(intake: unknown): string {
  const m = validationMarket(intake)
  if (!m.stated) {
    return [
      "TARGET MARKET: NOT STATED by the founder.",
      "- Do not assume any country — not India, not the US. Use the markets the idea itself names; otherwise reason about the largest relevant markets and say which you used.",
      "- Write money in USD and say the founder has not chosen a first market yet; list \"choose the first market\" among the open questions.",
    ].join("\n")
  }
  if (m.global) {
    return [
      "TARGET MARKET: Global (the founder's answer — binding).",
      "- Write money in USD. Use competitors, prices, channels and regulations from the markets that matter most for this idea, and name them. Never default to a single country's context.",
    ].join("\n")
  }
  const money = m.currency
    ? `Write every money figure in ${m.currency}; when a source uses another currency, convert it and say so.`
    : `Write money in the local currency of ${m.name} (name it); when a source uses another currency, convert it and say so.`
  return [
    `TARGET MARKET: ${m.name} (the founder's answer — binding).`,
    `- ${money}`,
    `- Use companies, competitors, prices, salaries, channels, buyer behaviour and regulations from ${m.name}. Do not bring in another country's context (no Indian or US defaults) unless the idea itself crosses borders.`,
  ].join("\n")
}
