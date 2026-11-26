/**
 * Phase 4.1 — Willingness-to-Pay (Van Westendorp PSM, Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Van Westendorp Price Sensitivity Meter — 4 anchor questions per persona:
 *   1. At what price would this be SO CHEAP you'd doubt the quality?
 *   2. At what price would it be a BARGAIN?
 *   3. At what price would it START TO FEEL EXPENSIVE?
 *   4. At what price would it be SO EXPENSIVE you'd never buy?
 *
 * Intersections give you:
 *   · Optimal price (intersection of "too cheap" and "too expensive")
 *   · Indifference price
 *   · Acceptable range (lower + upper bound)
 *
 * V1 implementation note: real Van Westendorp requires N=50+ surveys.
 * Here Claude triangulates from validated personas + comparable products
 * + market data. Marked as ESTIMATE — founder runs the real survey
 * before committing to pricing.
 *
 * The wtpOptimal here is what flows into Pricing generator via
 * validationContextJson.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-4-1
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

const personaWtpSchema = z.object({
  persona: z.string().min(2).max(8000),
  /** Currency code, default USD. */
  currency: z.string().min(3).max(8).default("USD"),
  /** Period — month / year / one-time. */
  period: z.enum(["month", "year", "one-time"]).catch("month"),
  /** Van Westendorp 4 anchors. */
  prices: z.object({
    tooCheap: z.number().min(0),
    bargain: z.number().min(0),
    expensive: z.number().min(0),
    tooExpensive: z.number().min(0),
  }),
  // 2026-05-17 (Phase A.2): 800 → 1500. Reasoning includes Van Westendorp
  // derivation + comparable product price-points + persona context — 800
  // chars consistently overflowed.
  /** Reasoning trail — what comparable products + signals informed these. */
  reasoning: z.string().min(20).max(8000),
})

export const willingnessToPaySchema = z.object({
  /** Per-persona price ranges. */
  byPersona: z.array(personaWtpSchema).min(0).max(4),

  /** Synthesised optimal price (best wedge across personas). */
  optimalPrice: z.number().min(0),
  /** Acceptable range — bracket pricing tiers around this. */
  range: z.object({
    lower: z.number().min(0),
    upper: z.number().min(0),
  }),
  /** Period the optimal applies to (most common across personas). */
  period: z.enum(["month", "year", "one-time"]).catch("month"),
  /** Currency for the optimal — defaults USD. */
  currency: z.string().min(3).max(8).default("USD"),

  // 2026-05-17 (Phase A.2): per-tier rationale 400 → 800. Tier rationale
  // needs to justify price-point + name target persona + explain why this
  // tier exists (gating).
  /** 3-tier pricing recommendation: starter at lower, pro at optimal, enterprise above upper. */
  recommendedTiers: z.array(z.object({
    name: z.string().min(0).max(80),
    price: z.number().min(0),
    target: z.string().min(2).max(8000),
    rationale: z.string().min(8).max(8000),
  })).min(2).max(4),

  /** Honest data-quality note. */
  confidence: z.enum(["low", "medium", "high"]).catch("low"),
  /** "Estimate from triangulation" disclaimer + recommendation to run the real survey. */
  disclaimer: z.string().min(20).max(8000).default(
    "These prices are TRIANGULATED from comparable products and validated personas — they are NOT a real Van Westendorp survey (which requires N≥50 responses). Use as a starting hypothesis; run the actual PSM survey before committing to pricing.",
  ),
})

export type WillingnessToPayContent = z.infer<typeof willingnessToPaySchema>

export const willingnessToPayDef: SectionDef = {
  key: "willingness-to-pay",
  label: "Willingness to pay",
  phase: 4,
  tiers: ["full"],
  dependencies: ["customer-personas", "competitive-landscape"],
  maxBudgetTokens: 14_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You triangulate WILLINGNESS-TO-PAY using the Van Westendorp Price Sensitivity Meter.",
        "Be HONEST — these are ESTIMATES from comparable pricing + validated persona signals,",
        "not a real PSM survey. Mark confidence appropriately.",
        "",
        "RULES:",
        "  · For each persona, give 4 anchor prices: tooCheap < bargain < expensive < tooExpensive.",
        "  · Anchor against COMPARABLE PRODUCTS in competitive-landscape (cite them in reasoning).",
        "  · Optimal price = the wedge that maximises addressable revenue across personas.",
        "  · Recommended tiers: starter (at lower), pro (at optimal), enterprise (above upper).",
        "  · confidence: low if you have <2 comparable competitors with public pricing; high if 4+.",
        "  · Currency = the founder's market (TARGET MARKET, from the intake geography): INR for India, PLN for Poland, EUR for the euro area, GBP for the UK and so on. USD only when the market is global or not stated.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · period: month | year | one-time.",
        "  · confidence: low | medium | high.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): each byPersona.reasoning ≤1500; each recommendedTier.rationale ≤800; disclaimer ≤400.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake (geography matters for currency + price levels):",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "Validated personas:",
        compressUpstream("customer-personas", ctx.upstream["customer-personas"]),
        "",
        "Validated competitors (anchor pricing here — cite them):",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "Return JSON:",
        "{",
        '  "byPersona": [',
        '    { "persona": "name", "currency": "USD", "period": "month",',
        '      "prices": { "tooCheap": 9, "bargain": 29, "expensive": 79, "tooExpensive": 149 },',
        '      "reasoning": "comparable products + persona signals" }',
        '  ],',
        '  "optimalPrice": 49,',
        '  "range": { "lower": 19, "upper": 99 },',
        '  "period": "month",',
        '  "currency": "USD",',
        '  "recommendedTiers": [',
        '    { "name": "Starter", "price": 19, "target": "solo", "rationale": "..." },',
        '    { "name": "Pro", "price": 49, "target": "team", "rationale": "..." },',
        '    { "name": "Enterprise", "price": 199, "target": "co.", "rationale": "..." }',
        '  ],',
        '  "confidence": "medium",',
        '  "disclaimer": "(use default)"',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 4,
      maxTokens: 5_000,
      temperature: 0.4,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof willingnessToPaySchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(willingnessToPaySchema, json)
    } catch (e) {
      throw new Error(`willingness-to-pay ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}
