/**
 * Section 3.1 — Competitive Landscape (Quick Check version)
 * ───────────────────────────────────────────────────────────────────────────
 * 5-10 competitors across 4 tiers (direct / adjacent / substitute / manual),
 * market-level patterns, and 3-5 whitespace candidates. Borrows the strict
 * 4-tier classification + competitor signals from the existing Research
 * stage system prompt.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#31--competitive-landscape
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { enrichCompetitorUrls } from "../external-checks/enrich-competitors"

const sourceSchema = z.object({
  url: z.string().optional(),
  title: z.string().optional(),
  quote: z.string().max(8000).optional(),
  sourceType: z.enum([
    "url", "study", "dataset", "interview", "founder",
    "calculation", "industry-knowledge",
  ]).catch("industry-knowledge"),
})

// Populated by `enrich()` post-parse — captures whether the AI-supplied URL
// is reachable, and the Wayback snapshot when it isn't. All fields optional
// + nullable so historical content (pre-enrichment) still parses cleanly.
const urlStatusSchema = z.object({
  alive:        z.boolean(),
  status:       z.number().nullable(),
  finalUrl:     z.string().nullable(),
  error:        z.string().nullable(),
  snapshotUrl:  z.string().nullable(),
  snapshotDate: z.string().nullable(),
  elapsedMs:    z.number(),
}).nullable().optional()

const competitorSchema = z.object({
  name: z.string(),
  url: z.string().optional(),
  urlStatus: urlStatusSchema,
  // .catch lands non-canonical tier strings ("indirect", "alternative") in
  // the broadest bucket so we still get a competitor row instead of failing.
  tier: z.enum(["direct", "adjacent", "substitute", "manual"]).catch("adjacent"),
  oneLiner: z.string(),
  // Allow empty strengths/weaknesses arrays — Haiku sometimes emits a
  // competitor with no specific bullets. Better thin entry than failure.
  strengths: z.array(z.string()).default([]),
  weaknesses: z.array(z.string()).default([]),
  pricing: z.object({
    model: z.string(),
    entryPrice: z.number().nullable(),
    currency: z.string().default("USD"),
  }).optional(),
  estimatedTraffic: z.object({
    monthly: z.number().nullable(),
    source: sourceSchema.optional(),
  }).optional(),
  fundingStage: z.string().optional(),
  estimatedEmployees: z.string().optional(),
  foundedYear: z.number().nullable().optional(),
  // Phase H.6 (2026-05-18): opportunity score = how exploitable is this
  // competitor's position by THIS founder's idea? 10 = obvious vulnerability
  // (e.g. legacy enterprise pricing on consumer-grade product), 0 = entrenched
  // moat the founder shouldn't try to displace. Drives the Research page's
  // opportunityScore bar chart that was previously empty.
  opportunityScore: z.number().min(0).max(10).default(5),
  /** Optional cluster tag — which problem cluster this competitor maps to.
   *  Drives the Research page's clusters tab grouping. */
  cluster: z.string().min(0).max(8000).default(""),
})

const whitespaceSchema = z.object({
  gap: z.string(),
  whyUnclaimed: z.string(),
  sizeEstimate: z.string().optional(),
})

export const competitiveLandscapeSchema = z.object({
  competitors: z.array(competitorSchema).min(0).max(12),       // was min(3)
  // Default to empty arrays so missing fields don't fail. Haiku sometimes
  // omits these even when prompted.
  marketPatterns: z.array(z.object({
    pattern: z.string(),
    implication: z.string(),
  })).default([]),
  whitespace: z.array(whitespaceSchema).default([]),
  competitiveIntensity: z.enum(["low", "medium", "high", "red-ocean"]).catch("medium"),
  competitiveIntensityReasoning: z.string().default(""),
  fastestGrowingCompetitor: z.object({
    name: z.string(),
    why: z.string(),
  }).optional(),
  /** Headline used by verdict — e.g. "Crowded but no incumbent owns the SMB segment". */
  headlineInsight: z.string().optional(),
  // Phase H.6: top-level problem clusters competitors group around. Drives
  // the Research page's clusters tab. Each cluster has a label + the
  // dominant problem statement the competitors cluster around solving.
  keyClusters: z.array(z.object({
    label:       z.string().min(0).max(8000),
    description: z.string().min(0).max(8000),
    competitors: z.array(z.string().min(0).max(8000)).min(0).max(10).default([]),
  })).min(0).max(6).default([]),
})

export type CompetitiveLandscapeContent = z.infer<typeof competitiveLandscapeSchema>

export const competitiveLandscapeDef: SectionDef = {
  key: "competitive-landscape",
  label: "Competitive Landscape",
  phase: 3,
  tiers: ["quick", "full"],
  // Phase C (2026-05-18): orchestrator-v2 runs sections sequentially. Declare
  // real deps so competitor search is anchored to the actual problem + market
  // sizing — generic competitor lists without that context were thin.
  dependencies: ["problem-validation", "tam-sam-som"],
  maxBudgetTokens: 30_000,

  buildPrompt(ctx) {
    const tierLine =
      ctx.tier === "quick"
        ? "QUICK CHECK MODE — return 5 competitors total, 1-3 whitespace gaps, 1-2 patterns."
        : "FULL REPORT MODE — return 7-10 competitors, 3-5 whitespace gaps, 2-3 patterns."

    return {
      systemPrompt: [
        "You are a competitive-research analyst writing the 'Competitive Landscape' section.",
        "",
        "TIER CLASSIFICATION (strict):",
        "- direct: SAME user + SAME workflow + SAME promise as the founder's idea.",
        "- adjacent: overlapping user OR workflow but different core promise.",
        "- substitute: solves the same JTBD via a different category (e.g., spreadsheets, ChatGPT,",
        "  generic project tools). ChatGPT, spreadsheets, and 'just hiring someone' are ALWAYS",
        "  substitute or manual — never 'direct'.",
        "- manual: the way people solve this today WITHOUT software (consultants, agencies,",
        "  in-house spreadsheets, manual processes).",
        "",
        "RULES:",
        "- Cite competitor URLs from real searches. Never invent.",
        "- Strengths = visible product capabilities. Weaknesses = limitations a customer would",
        "  notice (NOT trash talk). Use relative language: 'narrower than X' not 'lacks Y'.",
        "- competitiveIntensity: low (1-2 weak players), medium (3-5 players), high (6+ funded),",
        "  red-ocean (huge incumbents + many copycats). Match the intensity to reality.",
        "- whitespace: real gaps a small player can attack TODAY. Not 'be cheaper' or 'be better'.",
        "  Specific: 'no one targets solo legal practitioners with local-compliance defaults'.",
        "- ALWAYS include at least 1 substitute and 1 manual-alternative tier — they're the most",
        "  common true competitors and founders ignore them.",
        "",
        tierLine,
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "- Return ONLY a single JSON object. No text before. No text after.",
        "- No markdown fences. Raw {...} only.",
        '- competitor.tier MUST be one of EXACTLY: "direct" | "adjacent" | "substitute" | "manual".',
        '- competitiveIntensity MUST be one of EXACTLY: "low" | "medium" | "high" | "red-ocean".',
        '- ALL fields named in the schema must be present (use empty arrays [] when nothing to list).',
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake context:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "Use web_search to find competitors. Search variations like:",
        '- "<core problem> tool"',
        '- "<core promise> alternative"',
        '- "<adjective for user> <verb>"',
        '- competitor sites the founder mentioned in intake.competitorWatch',
        "",
        "Then return JSON:",
        "{",
        "- opportunityScore (0-10) per competitor: 10 = a wide, obvious gap a founder could take (e.g. legacy enterprise pricing on a consumer-grade product); 0 = an entrenched moat not worth attacking. Score every competitor — a column of identical scores is useless.",
        "- cluster: a short lowercase tag (max 8 chars) grouping competitors that serve the same job, e.g. \"billing\", \"crm\", \"diy\". Competitors in the same cluster compete with each other more than with the others.",
        '  "competitors": [',
        '    { "name": "...", "url": "...", "tier": "direct"|"adjacent"|"substitute"|"manual",',
        '      "oneLiner": "...", "strengths": ["..."], "weaknesses": ["..."],',
        '      "pricing"?: { "model": "subscription", "entryPrice": 0, "currency": "USD" },',
        '      "estimatedTraffic"?: { "monthly": 0, "source": { ... } },',
        '      "fundingStage"?: "...", "estimatedEmployees"?: "10-50", "foundedYear"?: 2020,',
        '      "opportunityScore": 0-10, "cluster": "short tag" }',
        "  ],",
        '  "marketPatterns": [ { "pattern": "...", "implication": "..." } ],',
        '  "whitespace": [ { "gap": "...", "whyUnclaimed": "...", "sizeEstimate"?: "..." } ],',
        '  "competitiveIntensity": "low"|"medium"|"high"|"red-ocean",',
        '  "competitiveIntensityReasoning": "...",',
        '  "fastestGrowingCompetitor"?: { "name": "...", "why": "..." },',
        '  "headlineInsight"?: "..."',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: ctx.tier === "quick" ? 5 : 7,
      maxTokens: ctx.tier === "quick" ? 6_000 : 12_000,
      temperature: 0.4,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof competitiveLandscapeSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(competitiveLandscapeSchema, json)
    } catch (e) {
      throw new Error(`competitive-landscape ${(e as Error).message}`)
    }

    const warnings: string[] = []
    const tiers = new Set(parsed.data.competitors.map((c) => c.tier))
    if (!tiers.has("substitute")) {
      warnings.push("No substitute competitor identified — ChatGPT, spreadsheets, or status quo always count.")
    }
    if (!tiers.has("manual") && !tiers.has("substitute")) {
      warnings.push("No manual-alternative competitor — what do people do TODAY without software?")
    }
    if (parsed.data.competitors.length < 4) {
      warnings.push(`Only ${parsed.data.competitors.length} competitors found — landscape may be under-researched.`)
    }

    return { content: parsed.data, warnings }
  },

  // Phase E (2026-05-24): walk the AI-generated competitor list and probe
  // each URL for liveness. Dead URLs get a Wayback snapshot fallback. Pure
  // additive enrichment — original content untouched on partial failure.
  async enrich(content) {
    const data = content as CompetitiveLandscapeContent
    const competitors = data.competitors ?? []
    if (competitors.length === 0) {
      return { content: data }
    }
    const enriched = await enrichCompetitorUrls(competitors, {
      concurrency: 4,
      timeoutMs:   6_000,
    })
    const deadCount = enriched.filter((c) => c.urlStatus && !c.urlStatus.alive).length
    const warnings: string[] = []
    if (deadCount > 0) {
      warnings.push(
        `${deadCount} of ${enriched.length} competitor URL${deadCount === 1 ? "" : "s"} did not resolve. Wayback snapshots tried where possible.`,
      )
    }
    return {
      content: { ...data, competitors: enriched },
      warnings,
    }
  },
}
