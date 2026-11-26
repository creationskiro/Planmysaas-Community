/**
 * Phase H.1 — SWOT Analysis (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * The classic 4-quadrant strategic matrix. Distinct from a SWOT-from-a-template:
 *   • Strengths/Weaknesses are INTERNAL to the founder + their idea — evidence-cited.
 *   • Opportunities/Threats are EXTERNAL — market, competitive, regulatory shifts.
 *   • Every quadrant item references the upstream section that justifies it
 *     (so the founder can verify the reasoning chain).
 *
 * Why this section exists separately from founder-market-fit / competitive-landscape:
 * SWOT is the SYNTHESIS layer — it lifts insights from those individual
 * analyses into a single strategic worldview the founder can act on. The
 * project-level Analysis page renders SWOT as a 4-quadrant card grid.
 *
 * Spec: post-promotion Analysis page consumes `analysis.swot`. See audit at
 * project memory `project_idea_validation_v2_rebuild.md` Phase H rationale.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

const swotItemSchema = z.object({
  /** One-line headline (e.g. "4-year background in tax compliance at Zerodha"). */
  headline:   z.string().min(8).max(8000),
  /** 1-2 sentence elaboration with specific evidence/reasoning. */
  detail:     z.string().min(20).max(8000),
  /** Which upstream section(s) this lifts from — for traceability. */
  source:     z.string().min(0).max(8000).default(""),
  /** Strategic weight — minor / moderate / major. */
  weight:     z.enum(["minor", "moderate", "major"]).catch("moderate"),
})

export const swotSchema = z.object({
  /** INTERNAL — what the founder + idea has going for them. */
  strengths:     z.array(swotItemSchema).min(0).max(6).default([]),
  /** INTERNAL — gaps / weaknesses the founder must address. */
  weaknesses:    z.array(swotItemSchema).min(0).max(6).default([]),
  /** EXTERNAL — market shifts / unclaimed wedges. */
  opportunities: z.array(swotItemSchema).min(0).max(6).default([]),
  /** EXTERNAL — competitive, regulatory, technology threats. */
  threats:       z.array(swotItemSchema).min(0).max(6).default([]),

  /** Composite strategic narrative — 3-5 sentences synthesising the 4 quadrants
   *  into a single read on the founder's position. */
  strategicNarrative: z.string().min(40).max(8000),

  /** TOWS strategy crosses — Strength × Opportunity = leverage; Weakness × Threat = mitigate first.
   *  Each is 1-2 sentences of concrete action. */
  leverageMove:  z.string().min(20).max(8000),    // S × O — what to bet on
  mitigateFirst: z.string().min(20).max(8000),    // W × T — what to defuse before scaling

  /** Honest composite. */
  swotPosition:  z.enum(["strong", "balanced", "stretched", "fragile"]).catch("balanced"),
})

export type SwotContent = z.infer<typeof swotSchema>

export const swotDef: SectionDef = {
  key: "swot",
  label: "SWOT analysis",
  phase: 5,
  tiers: ["full"],
  // Pulls from foundation + market + competitive + founder-fit. Lands in the
  // late layer alongside risk-register / verdict because it synthesises broadly.
  dependencies: [
    "problem-validation",
    "tam-sam-som",
    "competitive-landscape",
    "founder-market-fit",
  ],
  maxBudgetTokens: 16_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You are a Senior Strategy Consultant doing a SWOT for a real founder's idea.",
        "Your job: lift the strongest signals from prior sections into 4 strategic buckets,",
        "then synthesise the cross-quadrant leverage moves (TOWS).",
        "",
        "RULES:",
        "  · Strengths/Weaknesses are INTERNAL (founder + idea + early stack).",
        "    Opportunities/Threats are EXTERNAL (market, competitors, regulation, tech).",
        "    A common mistake: putting 'big TAM' in Strengths. TAM is external — it's an Opportunity.",
        "  · Every item must have a SPECIFIC headline + 1-2 sentence detail that the founder",
        "    could quote in a deck. Generic items like 'market is growing' are banned.",
        "  · Source each item to the upstream section it lifts from (problem-validation,",
        "    competitive-landscape, etc.) — that's how the founder verifies the chain.",
        "  · 3-5 items per quadrant. Don't pad with weak items just to fill a slot.",
        "  · 'leverageMove' = the ONE Strength × Opportunity combination that's the biggest",
        "    bet (e.g. 'Founder's accountant network + the local creator economy's 10x growth' = wedge).",
        "  · 'mitigateFirst' = the Weakness × Threat combination that could kill the company",
        "    fastest (e.g. 'Solo founder + ICAI lobby preventing AI tax-prep' = lawyer up first).",
        "  · 'swotPosition': strong = clear leverage + manageable threats; balanced = real",
        "    options + real risks; stretched = significant gaps to close; fragile = severe",
        "    threats or major founder-market mismatch.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · weight: minor | moderate | major.",
        "  · swotPosition: strong | balanced | stretched | fragile.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): each headline/detail/source ≤8000; strategicNarrative ≤8000; leverageMove/mitigateFirst ≤8000.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "── Upstream sections (lift insights from these into the right quadrants) ──",
        "",
        "Problem validation:",
        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "Market sizing (TAM/SAM/SOM):",
        compressUpstream("tam-sam-som", ctx.upstream["tam-sam-som"]),
        "",
        "Competitive landscape:",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "Founder-market fit:",
        compressUpstream("founder-market-fit", ctx.upstream["founder-market-fit"]),
        "",
        "Return JSON:",
        "{",
        '  "strengths":     [{ "headline": "specific strength", "detail": "1-2 sentences with evidence", "source": "founder-market-fit", "weight": "major" }],',
        '  "weaknesses":    [{ "headline": "specific gap", "detail": "...", "source": "founder-market-fit", "weight": "moderate" }],',
        '  "opportunities": [{ "headline": "external opening", "detail": "...", "source": "tam-sam-som", "weight": "major" }],',
        '  "threats":       [{ "headline": "external risk", "detail": "...", "source": "competitive-landscape", "weight": "moderate" }],',
        '  "strategicNarrative": "3-5 sentence read on the founder\'s overall strategic position",',
        '  "leverageMove":  "concrete S × O bet to make first",',
        '  "mitigateFirst": "concrete W × T risk to defuse before scaling",',
        '  "swotPosition":  "strong | balanced | stretched | fragile"',
        "}",
      ].join("\n"),

      // No web search — pure synthesis from upstream sections.
      webSearch: false,
      maxTokens: 5_000,
      temperature: 0.5,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof swotSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(swotSchema, json)
    } catch (e) {
      throw new Error(`swot ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 4_000 ? str.slice(0, 4_000) + "\n…(truncated)" : str
}
