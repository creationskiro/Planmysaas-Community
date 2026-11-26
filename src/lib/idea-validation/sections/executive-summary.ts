/**
 * Cross-cutting — Executive Summary (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Investor-/board-/cofounder-ready 1-page narrative that takes the reader
 * from "never heard of this" to "I know exactly what they're building, why
 * now, and what could go wrong" in 60 seconds.
 *
 * Why a separate section from quick-verdict + roast:
 *   • Verdict is decision-shape ("BUILD_NOW + score 78")
 *   • Roast is honest critique ("you're underweighting X")
 *   • Exec summary is BUSINESS narrative — the founder pastes this into a
 *     pitch deck appendix, an investor email, an advisory board update.
 *
 * Tone: institutional, specific, no marketing fluff. Citations to validated
 * findings ("per problem-validation section: severity 8/10, n=12 interviews").
 *
 * Length discipline: ~300-450 words total across the narrative paragraphs.
 * Keymetrics is structured so a slide builder can lift it directly.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

export const executiveSummarySchema = z.object({
  /** Single-sentence elevator pitch (what + who + why now). <30 words. */
  elevatorPitch: z.string().min(20).max(8000),

  /** 4-paragraph institutional narrative. Each paragraph ~80 words. */
  narrative: z.object({
    /** Para 1: Problem + market + customer evidence. */
    problemAndMarket: z.string().min(150).max(8000),
    /** Para 2: Product approach + differentiation vs validated competitors. */
    productAndEdge:   z.string().min(150).max(8000),
    /** Para 3: Economics — willingness-to-pay, unit econ if validated, channel. */
    economicsAndGoToMarket: z.string().min(120).max(8000),
    /** Para 4: Risks, mitigations, what we'd test next. */
    risksAndNext:     z.string().min(120).max(8000),
  }),

  /** Lift-and-shift bullets for a deck. */
  keyMetrics: z.object({
    tam:           z.string().nullable().default(null),
    sam:           z.string().nullable().default(null),
    som:           z.string().nullable().default(null),
    targetPrice:   z.string().nullable().default(null),
    primaryChannel: z.string().nullable().default(null),
    timeline:      z.string().nullable().default(null),
  }),

  /** Investor-style "what would make us pass" list — same brutal mindset as roast. */
  flagsForDiligence: z.array(z.string().min(0).max(8000)).min(2).max(5),

  /** Optional ask line (for founders sharing with investors / advisors). */
  askLine: z.string().nullable().default(null),
})

export type ExecutiveSummaryContent = z.infer<typeof executiveSummarySchema>

export const executiveSummaryDef: SectionDef = {
  key: "executive-summary",
  label: "Executive summary",
  phase: 5,
  tiers: ["full"],
  dependencies: [
    "problem-validation",
    "tam-sam-som",
    "competitive-landscape",
    "legal-regulatory",
    "quick-verdict",
  ],
  maxBudgetTokens: 14_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You write the executive summary of a SaaS validation report.",
        "Audience: institutional. Investors, advisors, board members, co-founders.",
        "",
        "STYLE:",
        "  · Specific over generic. Always quote a number from a validated section.",
        "  · Active voice, present tense.",
        "  · No marketing copy ('revolutionary', 'disruptive', 'next-gen', 'best-in-class').",
        "  · No founder hype phrasing ('we are excited to', 'our mission is to').",
        "  · One-pager institutional voice (think YC standard application or McKinsey memo).",
        "",
        "STRUCTURE — 4 paragraphs in `narrative`:",
        "  1. problemAndMarket — who feels the pain, how acute, how big the addressable market is",
        "      (cite exact TAM/SAM/SOM and the validated severity).",
        "  2. productAndEdge — what we're building, why it wins vs validated competitors (cite",
        "      specific competitor weaknesses).",
        "  3. economicsAndGoToMarket — willingness-to-pay if validated, unit econ if validated,",
        "      primary acquisition channel + why.",
        "  4. risksAndNext — top 2-3 risks the validation surfaced + the next 2-3 experiments",
        "      that would reduce them. End with a clear call-to-action.",
        "",
        "KEY METRICS — extract from validated sections only. If a number is NOT in the validation,",
        "leave the field as null. Never fabricate or estimate from nothing.",
        "",
        "FLAGS FOR DILIGENCE — the 2-5 items a thoughtful investor would push back on. Same",
        "brutal-but-specific energy as the roast section, but framed as questions for diligence",
        "('Show evidence that segment X actually pays $Y, given competitor Z prices below').",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Return ONLY a single JSON object. No prose before/after. No markdown fences.",
        "  · narrative paragraphs are PROSE strings, NOT arrays of bullets.",
        "  · keyMetrics fields are short strings or null (e.g. 'TAM: $4.2B' or null).",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "═══ Section findings (your summary must be GROUNDED in these — never invent) ═══",
        "",
        "── problem-validation ──",
        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "── tam-sam-som ──",
        compressUpstream("tam-sam-som", ctx.upstream["tam-sam-som"]),
        "",
        "── competitive-landscape ──",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "── legal-regulatory ──",
        compressUpstream("legal-regulatory", ctx.upstream["legal-regulatory"]),
        "",
        "── quick-verdict ──",
        compressUpstream("quick-verdict", ctx.upstream["quick-verdict"]),
        "",
        "Now write the executive summary. JSON only:",
        "{",
        '  "elevatorPitch": "single-sentence pitch",',
        '  "narrative": {',
        '    "problemAndMarket": "para 1 prose",',
        '    "productAndEdge": "para 2 prose",',
        '    "economicsAndGoToMarket": "para 3 prose",',
        '    "risksAndNext": "para 4 prose"',
        "  },",
        '  "keyMetrics": {',
        '    "tam": "TAM: $4.2B" | null,',
        '    "sam": "SAM: $850M" | null,',
        '    "som": "SOM (Year 2): $42M" | null,',
        '    "targetPrice": "$49/mo prosumer tier" | null,',
        '    "primaryChannel": "Founder-led outbound to VPEng at Series A SaaS" | null,',
        '    "timeline": "MVP in 8 weeks; first 50 paying users in 6 months" | null',
        "  },",
        '  "flagsForDiligence": ["specific question 1", "specific question 2", "..."],',
        '  "askLine": "Looking for X to do Y" | null',
        "}",
      ].join("\n"),

      webSearch:  false,
      maxTokens:  4_500,
      temperature: 0.55,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof executiveSummarySchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(executiveSummarySchema, json)
    } catch (e) {
      throw new Error(`executive-summary ${(e as Error).message}`)
    }
    // Compose a flat rawText for export flows (PDF, share page).
    const n = parsed.data.narrative
    const rawText = [
      parsed.data.elevatorPitch,
      "",
      n.problemAndMarket,
      "",
      n.productAndEdge,
      "",
      n.economicsAndGoToMarket,
      "",
      n.risksAndNext,
    ].join("\n")
    return { content: parsed.data, rawText }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_500 ? str.slice(0, 3_500) + "\n…(truncated)" : str
}
