/**
 * Upgrade Section U.2 — Market Positioning Today
 * ───────────────────────────────────────────────────────────────────────────
 * Given the U.1 snapshot, assess where the product sits in its category
 * RIGHT NOW: direct competitors, adjacent threats, what the market has done
 * since the product launched, and the open whitespace a v2 could claim.
 *
 * Spec: docs/idea-validation/11-UPGRADE-WORKFLOW.md §U.2
 *
 * This section uses web_search heavily — competitor names, pricing pages,
 * recent funding events, "vs" comparison posts. Anchored citations required.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"

const competitorSchema = z.object({
  name: z.string(),
  url: z.string().optional(),
  overlap: z.enum(["direct", "adjacent", "indirect"]),
  pricingTier: z.string().optional(),
  whyTheyMatter: z.string(),
})

const marketShiftSchema = z.object({
  shift: z.string(),
  timeframe: z.string(),
  implicationForProduct: z.string(),
  evidenceUrl: z.string().optional(),
})

const whitespaceSchema = z.object({
  segment: z.string(),
  whyUncovered: z.string(),
  v2Fit: z.enum(["natural", "stretch", "off-strategy"]),
})

export const upgradePositioningSchema = z.object({
  positionSummary: z.string().min(40).max(8000),
  positionTaxonomy: z.enum([
    "category-leader",
    "fast-follower",
    "long-tail-niche",
    "commodity",
    "fading",
    "first-mover-no-category",
  ]),
  directCompetitors: z.array(competitorSchema).min(0).max(8),
  adjacentThreats:   z.array(competitorSchema).min(0).max(6),
  marketShiftsSinceLaunch: z.array(marketShiftSchema).min(0).max(6),
  whitespaceOpportunities: z.array(whitespaceSchema).min(0).max(6),
  positioningRisk: z.object({
    level: z.enum(["low", "medium", "high", "existential"]),
    reasoning: z.string(),
  }),
  dataConfidence: z.enum(["low", "medium", "high"]),
  dataConfidenceReasoning: z.string().optional(),
})

export type UpgradePositioningContent = z.infer<typeof upgradePositioningSchema>

export const upgradePositioningDef: SectionDef = {
  key: "upgrade-positioning",
  label: "Positioning Today",
  phase: 2,
  tiers: ["upgrade-quick"],
  dependencies: ["upgrade-snapshot"],
  maxBudgetTokens: 22_000,

  buildPrompt(ctx) {
    const u = ctx.upgradeIntake
    const snapshot = ctx.upstream["upgrade-snapshot"]
    return {
      systemPrompt: [
        "You are a market analyst writing the 'Positioning Today' section of an upgrade analysis report.",
        "The founder is deciding whether to invest in v2 — your read of where they sit today informs that decision.",
        "",
        "CITATION RULES (mandatory for web_search facts):",
        "- Competitor entries: name + URL when known, real pricing tier (or 'unknown'), 1-2 sentence why-they-matter.",
        "- Market shifts: cite a recent (last 18 months) article, funding round, regulatory change, or trend report.",
        "- Never list a competitor you can't anchor — guesswork tier is `adjacent` not `direct`.",
        "",
        "TAXONOMY RULES:",
        "- category-leader: clearly the dominant choice in the segment.",
        "- fast-follower: visible #2/#3 in a competitive segment.",
        "- long-tail-niche: serves a narrow segment well, low share of overall category.",
        "- commodity: feature-matched with many alternatives; price/distribution is the moat.",
        "- fading: category interest is declining or being absorbed by larger platforms.",
        "- first-mover-no-category: defining its own category — no peers, but adoption is unproven.",
        "",
        "STYLE:",
        "- positionSummary: 3-5 sentences. Where they sit, who they beat, who beats them, what's shifting.",
        "- whyUncovered (for whitespace): be specific — 'no competitor serves Bharat-tier 2 SMBs in regional languages' not 'underserved market'.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "- Return ONLY a JSON object. No prose before/after. Raw {...}.",
        '- positionTaxonomy MUST be one of the 6 listed values exactly.',
        '- positioningRisk.level MUST be one of: "low" | "medium" | "high" | "existential".',
      ].join("\n"),

      userPrompt: [
        "Product snapshot (from U.1):",
        compactUpstream(snapshot),
        "",
        "Founder's v2 goal:",
        u?.upgradeGoal ?? "(not provided)",
        "",
        "Goal dimensions:",
        (u?.goalDimensions && u.goalDimensions.length > 0)
          ? u.goalDimensions.join(", ")
          : "(none)",
        "",
        "Things the founder wants to KEEP (constrains positioning suggestions):",
        u?.mustKeep ?? "(none specified)",
        "",
        "Use web_search to find:",
        "1. Direct competitors in the same segment (their pricing pages, vs-comparison posts).",
        "2. Adjacent products that could absorb this product's user base (especially platform plays).",
        "3. Market shifts since the product likely launched — funding rounds, exits, deprecations, regulation.",
        "4. Reddit/HN/Twitter sentiment in the category over the last 12-18 months.",
        "",
        "Return JSON with this exact shape:",
        "{",
        '  "positionSummary": "...",',
        '  "positionTaxonomy": "category-leader|fast-follower|long-tail-niche|commodity|fading|first-mover-no-category",',
        '  "directCompetitors":  [ { "name": "...", "url"?: "...", "overlap": "direct|adjacent|indirect", "pricingTier"?: "...", "whyTheyMatter": "..." } ],',
        '  "adjacentThreats":    [ { ...same shape as directCompetitors } ],',
        '  "marketShiftsSinceLaunch": [ { "shift": "...", "timeframe": "...", "implicationForProduct": "...", "evidenceUrl"?: "..." } ],',
        '  "whitespaceOpportunities": [ { "segment": "...", "whyUncovered": "...", "v2Fit": "natural|stretch|off-strategy" } ],',
        '  "positioningRisk": { "level": "low|medium|high|existential", "reasoning": "..." },',
        '  "dataConfidence": "low|medium|high",',
        '  "dataConfidenceReasoning"?: "..."',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 6,
      maxTokens: 5_500,
      temperature: 0.4,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof upgradePositioningSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(upgradePositioningSchema, json)
    } catch (e) {
      throw new Error(`upgrade-positioning ${(e as Error).message}`)
    }
    const warnings: string[] = []
    if (parsed.data.dataConfidence === "low") {
      warnings.push("Low confidence — sparse competitor/market data found.")
    }
    if (parsed.data.directCompetitors.length === 0 && parsed.data.positionTaxonomy !== "first-mover-no-category") {
      warnings.push("No direct competitors identified yet taxonomy isn't first-mover — re-validate.")
    }
    return { content: parsed.data, warnings }
  },
}

function compactUpstream(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 4_000 ? str.slice(0, 4_000) + "\n…(truncated)" : str
}
