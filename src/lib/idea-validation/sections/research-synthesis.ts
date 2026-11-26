/**
 * Phase H.5 — Research Synthesis (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * The executive narrative that sits ABOVE the per-section findings. Fills
 * the Research page's `deepResearchJson.researchSummary` + `productDirection`
 * + `finalTakeaway` fields that previously had no generator.
 *
 * Why this section: the audit found the project-level Research page was
 * showing "No summary available" because no section produced the synthesis
 * narrative. This section reads the foundation + market sections and
 * produces the strategic digest a founder pastes into a deck.
 *
 * Distinct from executive-summary (the 4-paragraph investor-narrative)
 * and verdict (the build/no-build call) — this is the RESEARCH digest:
 *   • marketType
 *   • strongestOpportunity (concrete + specific)
 *   • recommendedWedge (which slice to win first)
 *   • primaryBuyer (specific persona/role + how to reach them)
 *   • keyRecommendation (one strategic move for the next 90 days)
 *   • productDirection (where the product should evolve in 12 months)
 *   • finalTakeaway (the single line a founder remembers)
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

export const researchSynthesisSchema = z.object({
  /** Market shape — what kind of market are we in? */
  marketType: z.enum([
    "emerging",          // brand-new category, defining the space
    "competitive",       // crowded but unsegmented — wedge needed
    "consolidating",     // mature market with M&A activity
    "vertical-slice",    // serving a niche of a larger horizontal market
    "platform-shift",    // older market disrupted by new tech (AI / no-code / etc.)
  ]).catch("competitive"),

  /** Composite confidence in the overall research. */
  confidence: z.enum(["low", "medium", "high"]).catch("medium"),

  /** The single strongest opportunity. NOT "AI tax software" — instead
   *  "freelance creators paying $300/yr to accountants for poor service =
   *  $4M ARR serviceable at $30/yr per user, defensible via tax-treaty automation". */
  strongestOpportunity: z.string().min(40).max(8000),

  /** Which slice of the market to win FIRST. Specific persona + geography +
   *  channel combo. */
  recommendedWedge:     z.string().min(20).max(8000),

  /** The primary buyer — name them. Role / industry / scale + how to reach. */
  primaryBuyer:         z.string().min(20).max(8000),

  /** ONE strategic move for the next 90 days. Highest-leverage action. */
  keyRecommendation:    z.string().min(20).max(8000),

  /** Where the product should evolve in 12 months — 2-3 sentence direction. */
  productDirection:     z.string().min(40).max(8000),

  /** The single line a founder remembers (cap suggested 200 chars but enforce ≤8000). */
  finalTakeaway:        z.string().min(20).max(8000),

  /** 3-5 strategic recommendations the founder should act on. */
  strategicRecommendations: z.array(z.object({
    title:       z.string().min(0).max(8000),
    rationale:   z.string().min(0).max(8000),
    timeframe:   z.enum(["this-week", "30-days", "quarter", "year"]).catch("30-days"),
    priority:    z.enum(["critical", "high", "medium", "low"]).catch("high"),
  })).min(0).max(8).default([]),

  /** Tags / labels that surface in UI (e.g. "high-growth", "regulated-industry",
   *  "creator-economy"). 2-5 short tags. */
  marketTags:           z.array(z.string().min(0).max(8000)).min(0).max(5).default([]),
})

export type ResearchSynthesisContent = z.infer<typeof researchSynthesisSchema>

export const researchSynthesisDef: SectionDef = {
  key: "research-synthesis",
  label: "Research synthesis",
  phase: 5,
  tiers: ["full"],
  dependencies: [
    "problem-validation",
    "tam-sam-som",
    "competitive-landscape",
    "demand-signals",
    "why-now",
    "analogies-postmortems",
    "customer-personas",
    "willingness-to-pay",
  ],
  maxBudgetTokens: 14_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You are an MBB-grade strategy partner writing the Research digest a real",
        "founder will paste into their seed-stage deck or operating plan.",
        "",
        "RULES:",
        "  · Every field must be SPECIFIC and CONCRETE. Generic phrases like 'large growing",
        "    market' are banned. Replace with a sized, sourced claim in the founder's market and",
        "    currency, e.g. 'about 50,000 independent salons in Poland, roughly PLN 600M a year spent",
        "    on booking and loyalty software by 2027 per <named source>'.",
        "  · strongestOpportunity = the SINGLE wedge to win — not a list. The founder picks ONE.",
        "  · recommendedWedge = WHICH SLICE first. Persona + geography + channel combo, not",
        "    'mid-market SMBs in the US'.",
        "  · primaryBuyer = a person you could find on LinkedIn. Role + company shape + signal",
        "    in the founder's market (e.g. 'owners of 2-5 chair salons in Warsaw and Kraków already",
        "    paying for a booking app — find them via Booksy listings and local salon-owner groups').",
        "  · keyRecommendation = ONE move (not a list) the founder should make in the next 90 days.",
        "  · productDirection = where v2/v3 lives in 12 months. Should feel like an evolution,",
        "    not a pivot, of the v1 wedge.",
        "  · finalTakeaway = the one line. The thing the founder repeats to friends.",
        "    Bad: 'Solid opportunity with some risks'. Good: 'TaxStack: the Quicko for creators,",
        "    not the everyone — vertical wedge wins as long as Q1 lands 100 paid creators'.",
        "  · strategicRecommendations: 3-5 prioritised actions with timeframe + priority.",
        "  · marketTags: 2-5 short tags for UI filtering (e.g., 'fintech', 'creator-economy',",
        "    'regulated', 'single-market-first', 'b2c').",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · marketType: emerging | competitive | consolidating | vertical-slice | platform-shift.",
        "  · confidence: low | medium | high. Low = lots of gaps; high = data thick.",
        "  · timeframe: this-week | 30-days | quarter | year.",
        "  · priority: critical | high | medium | low.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): each field ≤8000 chars; arrays bounded by max counts above.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "── Upstream sections (every field below must cite at least one) ──",
        "",
        "Problem validation:",    compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "Market sizing:",          compressUpstream("tam-sam-som", ctx.upstream["tam-sam-som"]),
        "",
        "Competitive landscape:",  compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "Demand signals:",         compressUpstream("demand-signals", ctx.upstream["demand-signals"]),
        "",
        "Why now:",                compressUpstream("why-now", ctx.upstream["why-now"]),
        "",
        "Analogies + post-mortems:", compressUpstream("analogies-postmortems", ctx.upstream["analogies-postmortems"]),
        "",
        "Customer personas:",      compressUpstream("customer-personas", ctx.upstream["customer-personas"]),
        "",
        "Willingness to pay:",     compressUpstream("willingness-to-pay", ctx.upstream["willingness-to-pay"]),
        "",
        "Return JSON:",
        "{",
        '  "marketType":           "emerging | competitive | consolidating | vertical-slice | platform-shift",',
        '  "confidence":           "low | medium | high",',
        '  "strongestOpportunity": "the SINGLE wedge to win, specific + cited",',
        '  "recommendedWedge":     "which slice first — persona + geo + channel combo",',
        '  "primaryBuyer":         "named buyer with how to reach them",',
        '  "keyRecommendation":    "ONE 90-day strategic move",',
        '  "productDirection":     "where v2/v3 lives in 12 months",',
        '  "finalTakeaway":        "the one line a founder remembers",',
        '  "strategicRecommendations": [',
        '    { "title": "...", "rationale": "...", "timeframe": "30-days", "priority": "high" }',
        '  ],',
        '  "marketTags": ["fintech", "creator-economy", "single-market-first"]',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 5_000,
      temperature: 0.45,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof researchSynthesisSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(researchSynthesisSchema, json)
    } catch (e) {
      throw new Error(`research-synthesis ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 2_500 ? str.slice(0, 2_500) + "\n…(truncated)" : str
}
