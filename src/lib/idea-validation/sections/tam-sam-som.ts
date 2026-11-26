/**
 * Section 2.1 — TAM / SAM / SOM (Quick Check version)
 * ───────────────────────────────────────────────────────────────────────────
 * Top-down sizing for the Quick Check; full version (Sprint 3) adds
 * bottom-up math. Honest about uncertainty: ranges over false precision.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#21--tamsamsom
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"

const sourceSchema = z.object({
  url: z.string().optional(),
  title: z.string().optional(),
  quote: z.string().max(8000).optional(),
  sourceType: z.enum([
    "url", "study", "dataset", "interview", "founder",
    "calculation", "industry-knowledge",
  ]).catch("industry-knowledge"),
})

const moneyEstimateSchema = z.object({
  value: z.number(),
  currency: z.string().default("USD"),
  /** "annual-spend" | "market-size" | "revenue" — what the value represents. */
  unit: z.string(),
  year: z.number().optional(),
  /** Range gives the founder honesty signal. Both null = pin estimate. */
  rangeLow: z.number().optional(),
  rangeHigh: z.number().optional(),
  source: sourceSchema,
})

export const tamSamSomSchema = z.object({
  topDown: z.object({
    tam: moneyEstimateSchema,
    sam: moneyEstimateSchema.extend({
      methodology: z.string(),
    }),
    som: moneyEstimateSchema.extend({
      methodology: z.string(),
      achievablePercent: z.number().min(0).max(100),
    }),
  }),
  marketMaturity: z.enum(["nascent", "growing", "mature", "saturated", "declining"]),
  growthSignal: z.object({
    rateAnnualPct: z.number(),
    source: sourceSchema,
  }),
  /** Sprint 2 light: bottom-up reserved for full report */
  bottomUpDeferred: z.boolean().default(true),
  confidence: z.enum(["low", "medium", "high"]),
  confidenceReasoning: z.string().optional(),
  /**
   * Optional headline insight — one sentence the verdict generator can
   * lift verbatim ("$3.2B TAM with 14% YoY growth — but SAM is just $180M").
   */
  headlineInsight: z.string().optional(),
})

export type TamSamSomContent = z.infer<typeof tamSamSomSchema>

export const tamSamSomDef: SectionDef = {
  key: "tam-sam-som",
  label: "TAM / SAM / SOM",
  phase: 2,
  tiers: ["quick", "full"],
  // Phase C (2026-05-18): market sizing needs the problem statement to know
  // WHO has the pain. Without it the model defaults to broad-industry TAM
  // (e.g. "$50B SaaS market") instead of the actual SOM for this problem.
  dependencies: ["problem-validation"],
  maxBudgetTokens: 22_000,

  buildPrompt(ctx) {
    const tierLine =
      ctx.tier === "quick"
        ? "QUICK CHECK MODE — top-down estimates only. Mark bottomUpDeferred=true. Keep narrative tight."
        : "FULL REPORT MODE — top-down PLUS bottom-up math (price × volume × penetration). bottomUpDeferred=false."

    return {
      systemPrompt: [
        "You are a market-sizing analyst writing the TAM/SAM/SOM section of a SaaS validation report.",
        "Honesty over precision. Founders use this for go/no-go calls — false confidence wastes their year.",
        "",
        "RULES:",
        "- Cite sources with real URLs from web_search. NEVER invent URLs.",
        "- Use ranges (rangeLow/rangeHigh) when a single number would be misleading.",
        "- TAM = total annual spend in the broad category. SAM = realistic addressable subset",
        "  given THIS specific product's ICP. SOM = what the founder can plausibly capture in 3 yrs.",
        "- If sources conflict (e.g., one report says $5B, another $12B), report the wider range +",
        "  note the conflict in confidenceReasoning.",
        "- 'achievablePercent' is what % of SAM the SOM represents — be honest, usually 0.1-3% for new entrants.",
        "- marketMaturity affects pricing power: nascent/growing = better, saturated/declining = harder.",
        "",
        "REFUSAL CONTRACT:",
        "- If you cannot find any market sizing study: confidence='low', explain why.",
        "  Ranges become wider, but DO NOT skip the section entirely — give your honest best estimate",
        "  marked as sourceType='industry-knowledge'.",
        "",
        tierLine,
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "- Return ONLY a single JSON object. No text before. No text after. No 'Here is the analysis:' preface.",
        "- No markdown fences. Just the raw {...}.",
        '- All sourceType fields MUST be one of EXACTLY: "url" | "study" | "dataset" | "interview" | "founder" | "calculation" | "industry-knowledge".',
        '- marketMaturity MUST be one of: "nascent" | "growing" | "mature" | "saturated" | "declining".',
        '- confidence MUST be one of: "low" | "medium" | "high".',
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake context:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "Use web_search to find:",
        "1. Industry market reports (Statista, IDC, Gartner, Grand View Research, IBISWorld).",
        "2. Public competitor revenue or funding signals (Crunchbase, S-1 filings, press releases).",
        "3. Comparable category sizing if exact category is too narrow.",
        "",
        "Then return JSON with this shape:",
        "{",
        '  "topDown": {',
        '    "tam":  { "value": 0, "currency": "USD", "unit": "annual-spend", "year": 2026, "rangeLow"?: 0, "rangeHigh"?: 0, "source": { ... } },',
        '    "sam":  { ..., "methodology": "..." },',
        '    "som":  { ..., "methodology": "...", "achievablePercent": 0 }',
        "  },",
        '  "marketMaturity": "nascent" | "growing" | "mature" | "saturated" | "declining",',
        '  "growthSignal":  { "rateAnnualPct": 0, "source": { ... } },',
        '  "bottomUpDeferred": ' + (ctx.tier === "quick" ? "true" : "false") + ",",
        '  "confidence": "low" | "medium" | "high",',
        '  "confidenceReasoning"?: "...",',
        '  "headlineInsight"?: "one sentence summary"',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: ctx.tier === "quick" ? 4 : 6,
      maxTokens: ctx.tier === "quick" ? 4_000 : 8_000,
      temperature: 0.3,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof tamSamSomSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(tamSamSomSchema, json)
    } catch (e) {
      throw new Error(`tam-sam-som ${(e as Error).message}`)
    }
    const warnings: string[] = []
    if (parsed.data.confidence === "low") warnings.push("Low confidence on market sizing.")
    return { content: parsed.data, warnings }
  },
}
