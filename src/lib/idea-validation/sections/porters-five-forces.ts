/**
 * Phase H.2 — Porter's Five Forces (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Michael Porter's classic competitive forces analysis. Each force is scored
 * 1-10 (1 = very favourable for the new entrant, 10 = very hostile) with
 * reasoning that cites SPECIFIC competitor / market signals from upstream.
 *
 * The 5 forces:
 *   1. Rivalry among existing competitors
 *   2. Bargaining power of suppliers (incl. AI providers, infra, talent)
 *   3. Bargaining power of buyers (your customers — concentrated? price-sensitive?)
 *   4. Threat of substitutes (workarounds, adjacent categories, "do nothing")
 *   5. Threat of new entrants (low barriers? defensible moats?)
 *
 * Why we score 1-10 not 1-5: gives space to differentiate "manageable rivalry
 * with 3 well-funded players" (7) from "war-zone with 12 venture-backed
 * incumbents" (10). 5-point scale loses this nuance.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

const forceSchema = z.object({
  /** 1 = very favourable to new entrant, 10 = very hostile. */
  score:        z.number().min(1).max(10),
  /** 2-3 sentence reasoning citing specific signals from upstream sections. */
  reasoning:    z.string().min(20).max(8000),
  /** 1-3 specific signals that justify the score (competitor names, switching
   *  cost magnitudes, supplier dependencies). */
  signals:      z.array(z.string().min(0).max(8000)).min(0).max(8).default([]),
  /** What the founder can DO to push this force in their favour (lower the
   *  score for buyer-power, raise the moat against new-entrants, etc.). */
  founderLever: z.string().min(0).max(8000).default(""),
})

export const portersFiveForcesSchema = z.object({
  rivalry:           forceSchema,
  supplierPower:     forceSchema,
  buyerPower:        forceSchema,
  substituteThreat:  forceSchema,
  newEntrantThreat:  forceSchema,

  /** Average of the 5 scores — overall industry attractiveness. Computed by
   *  the AI itself for explainability (not derived client-side so the AI
   *  must DEFEND the average against the 5 sub-scores). */
  compositeScore:    z.number().min(1).max(10),

  /** Industry-level read: "Attractive" (composite ≤4), "Mixed" (5-6),
   *  "Hostile" (≥7). Defaults to mixed on partial data. */
  industryRead:      z.enum(["attractive", "mixed", "hostile"]).catch("mixed"),

  /** The single biggest strategic implication for THIS founder + THIS idea —
   *  not a generic Porter takeaway. */
  takeaway:          z.string().min(40).max(8000),
})

export type PortersFiveForcesContent = z.infer<typeof portersFiveForcesSchema>

export const portersFiveForcesDef: SectionDef = {
  key: "porters-five-forces",
  label: "Porter's 5 Forces",
  phase: 5,
  tiers: ["full"],
  dependencies: [
    "competitive-landscape",
    "switching-costs",
    "willingness-to-pay",
    "tech-stack-lockin",
  ],
  maxBudgetTokens: 18_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You apply Porter's Five Forces to a real founder's idea. STRICT, NOT GENERIC.",
        "",
        "RULES:",
        "  · Score each force 1-10. 1 = the force is favourable to a new entrant. 10 = hostile.",
        "    Bad: rivalry=5 with no reasoning. Good: rivalry=8, 'Notion + 3 well-funded copycats",
        "    own the obvious angle; founder needs a smaller wedge'.",
        "  · CITE specific signals — competitor names from competitive-landscape, switching",
        "    cost magnitudes from switching-costs, supplier dependencies from tech-stack-lockin,",
        "    pricing power from willingness-to-pay.",
        "  · Don't write generic Porter — write THIS founder's Porter.",
        "  · founderLever = what the founder can do TO SHIFT this force in their favour.",
        "    e.g. for buyer-power: 'lock in annual contracts with 3 design-partners to escape",
        "    monthly churn dynamics'.",
        "  · compositeScore should be your honest average of the 5. If it's ≤4 → industryRead='attractive';",
        "    5-6 → 'mixed'; ≥7 → 'hostile'.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · industryRead: attractive | mixed | hostile.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): each force's reasoning ≤8000;",
        "    signals items ≤8000; founderLever ≤8000; takeaway ≤8000.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "── Upstream sections (cite specific signals from these) ──",
        "",
        "Competitive landscape (for rivalry + new entrants):",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "Switching costs (for buyer power + substitute threat):",
        compressUpstream("switching-costs", ctx.upstream["switching-costs"]),
        "",
        "Willingness to pay (for buyer power):",
        compressUpstream("willingness-to-pay", ctx.upstream["willingness-to-pay"]),
        "",
        "Tech-stack lock-in (for supplier power):",
        compressUpstream("tech-stack-lockin", ctx.upstream["tech-stack-lockin"]),
        "",
        "Return JSON:",
        "{",
        '  "rivalry":          { "score": 1-10, "reasoning": "specific 2-3 sentences", "signals": ["competitor names + facts"], "founderLever": "what to do" },',
        '  "supplierPower":    { "score": 1-10, ... },',
        '  "buyerPower":       { "score": 1-10, ... },',
        '  "substituteThreat": { "score": 1-10, ... },',
        '  "newEntrantThreat": { "score": 1-10, ... },',
        '  "compositeScore":   1-10,',
        '  "industryRead":     "attractive | mixed | hostile",',
        '  "takeaway":         "ONE strategic implication for THIS founder"',
        "}",
      ].join("\n"),

      // Pure synthesis from prior sections.
      webSearch: false,
      maxTokens: 5_500,
      temperature: 0.4,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof portersFiveForcesSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(portersFiveForcesSchema, json)
    } catch (e) {
      throw new Error(`porters-five-forces ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_500 ? str.slice(0, 3_500) + "\n…(truncated)" : str
}
