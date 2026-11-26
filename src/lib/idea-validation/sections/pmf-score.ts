/**
 * Phase H.4 — Product-Market Fit Score (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Composite 0-100 PMF readiness score broken into 5 dimensions:
 *   1. Problem Clarity      — is the pain real, severe, frequent?
 *   2. Market Pull          — is the market already moving (demand signals)?
 *   3. Persona Specificity  — is the buyer specific + reachable?
 *   4. Founder Fit          — is the founder uniquely positioned?
 *   5. Solution Differentiation — is there a defensible wedge vs incumbents?
 *
 * Each dimension scored 0-100. The composite is a WEIGHTED average — the AI
 * itself decides the weighting based on what the founder said matters most.
 *
 * Distinct from quick-verdict: verdict is a DECISION (build/pivot/reconsider/
 * don't). PMF Score is a DIAGNOSTIC. A founder might verdict=BUILD_NOW yet
 * have a PMF score of 65 — meaning "build but here are the dimensions that
 * need work before scaling." Useful for board updates + post-build prioritisation.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

const dimensionSchema = z.object({
  /** 0-100. */
  score:     z.number().min(0).max(100),
  /** Strong / Moderate / Weak — bucket for UI heatmap. */
  band:      z.enum(["strong", "moderate", "weak", "concerning"]).catch("moderate"),
  /** 1-2 sentence justification citing specific upstream signals. */
  reasoning: z.string().min(20).max(8000),
  /** 1-3 concrete actions to raise this dimension's score. */
  raisers:   z.array(z.string().min(0).max(8000)).min(0).max(5).default([]),
})

export const pmfScoreSchema = z.object({
  /** 0-100 composite. AI decides the weighting + must explain. */
  compositeScore:     z.number().min(0).max(100),
  /** Composite band — strong (≥75) / moderate (50-74) / weak (25-49) / concerning (<25). */
  compositeBand:      z.enum(["strong", "moderate", "weak", "concerning"]).catch("moderate"),
  /** Weighting the AI applied + WHY. Surfaces in UI tooltip so founder
   *  understands the score isn't a black box. */
  weighting:          z.string().min(20).max(8000),

  /** The 5 sub-dimensions. */
  problemClarity:        dimensionSchema,
  marketPull:            dimensionSchema,
  personaSpecificity:    dimensionSchema,
  founderFit:            dimensionSchema,
  solutionDifferentiation: dimensionSchema,

  /** The single weakest dimension — what to address FIRST. */
  weakestLink:           z.string().min(2).max(8000),
  /** The strongest dimension to lead with in pitches. */
  strongestPillar:       z.string().min(2).max(8000),

  /** 3-5 sentence overall narrative — beyond the number, what does this
   *  picture say about readiness. */
  takeaway:              z.string().min(40).max(8000),
})

export type PmfScoreContent = z.infer<typeof pmfScoreSchema>

export const pmfScoreDef: SectionDef = {
  key: "pmf-score",
  label: "Product-market fit score",
  phase: 5,
  tiers: ["full"],
  dependencies: [
    "problem-validation",
    "demand-signals",
    "customer-personas",
    "jtbd-analysis",
    "founder-market-fit",
    "competitive-landscape",
    "switching-costs",
  ],
  maxBudgetTokens: 16_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You score Product-Market Fit READINESS for a real founder's idea.",
        "Output a calibrated 0-100 score across 5 dimensions + a weighted composite.",
        "",
        "SCORING DISCIPLINE:",
        "  · Default ~60% of ideas score 40-70 on composite. If you're tempted to score >85,",
        "    re-read the weakest dimension and ask if THAT alone caps the score.",
        "  · A 90+ requires 4-of-5 dimensions in 'strong' band AND no 'weak' or 'concerning' anywhere.",
        "  · A <30 should ONLY happen when 2+ dimensions are 'concerning' — i.e., fundamental flaws.",
        "",
        "DIMENSION DEFINITIONS:",
        "  · problemClarity: pain real + severe + frequent + specific. Lift from problem-validation.",
        "    Score 80+ needs evidence-cited pain hitting 3+ personas at severity 7+.",
        "  · marketPull: demand signals already moving? Lift from demand-signals.",
        "    Score 80+ requires 'pulling' composite with 4+ cross-category signals.",
        "  · personaSpecificity: can you NAME a specific persona + reach them? Lift from customer-personas + jtbd.",
        "    Score 80+ requires 2-3 specific archetypes with concrete buying triggers.",
        "  · founderFit: founder's unique edge here. Lift from founder-market-fit.",
        "    Score 80+ requires 'strong' band + 2+ evidence-cited strengths.",
        "  · solutionDifferentiation: wedge vs competitive landscape. Lift from competitive-landscape + switching-costs.",
        "    Score 80+ requires identifiable whitespace AND meaningful switching-cost moat.",
        "",
        "RULES:",
        "  · Weighting MUST be explained (e.g., 'weighted founderFit 30% because solo bootstrap",
        "    means founder edge matters most early; problem+market each 25%; persona+diff 10% each').",
        "  · Each dimension's 'raisers' = 1-3 concrete actions to raise that score by 15-20 points.",
        "  · weakestLink = the SINGLE dimension dragging composite down most. Founder should",
        "    plan to invest there first.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · score: integer 0-100 (NOT 0-10).",
        "  · band: strong | moderate | weak | concerning.",
        "  · LENGTH LIMITS (enforced): each reasoning ≤8000, raisers items ≤8000, takeaway ≤8000.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "── Upstream sections (every dimension must cite at least one) ──",
        "",
        "Problem validation:",        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "Demand signals:",            compressUpstream("demand-signals", ctx.upstream["demand-signals"]),
        "",
        "Customer personas:",         compressUpstream("customer-personas", ctx.upstream["customer-personas"]),
        "",
        "JTBD:",                       compressUpstream("jtbd-analysis", ctx.upstream["jtbd-analysis"]),
        "",
        "Founder-market fit:",        compressUpstream("founder-market-fit", ctx.upstream["founder-market-fit"]),
        "",
        "Competitive landscape:",     compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "Switching costs:",           compressUpstream("switching-costs", ctx.upstream["switching-costs"]),
        "",
        "Return JSON:",
        "{",
        '  "compositeScore": 0-100,',
        '  "compositeBand": "strong | moderate | weak | concerning",',
        '  "weighting": "WHY you weighted these dimensions this way",',
        '  "problemClarity":          { "score": 0-100, "band": "strong", "reasoning": "...", "raisers": ["..."] },',
        '  "marketPull":              { "score": 0-100, ... },',
        '  "personaSpecificity":      { "score": 0-100, ... },',
        '  "founderFit":              { "score": 0-100, ... },',
        '  "solutionDifferentiation": { "score": 0-100, ... },',
        '  "weakestLink":             "name of weakest dimension",',
        '  "strongestPillar":         "name of strongest dimension",',
        '  "takeaway":                "3-5 sentence overall PMF readiness narrative"',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 5_500,
      temperature: 0.35,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof pmfScoreSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(pmfScoreSchema, json)
    } catch (e) {
      throw new Error(`pmf-score ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 2_500 ? str.slice(0, 2_500) + "\n…(truncated)" : str
}
