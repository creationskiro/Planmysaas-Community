/**
 * Phase 4.4 — Content & SEO Landscape (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Keyword opportunity map: target keywords (head + long-tail), estimated
 * monthly search volume, current SERP difficulty, top organic incumbents,
 * content angles that aren't yet served, and a 90-day pillar/cluster plan.
 *
 * V1 implementation note: real Ahrefs / DataForSEO / SemRush API
 * integration NOT wired (paid + scope deferred). Estimates come from
 * Claude + web_search. Every metric marked as ESTIMATE; founder verifies
 * with a free Ahrefs trial or Ubersuggest before committing content
 * spend. Recommendation explicit in the disclaimer.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-4-4
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

// 2026-05-25 — Phase A.2c tolerance batch.
const keywordSchema = z.object({
  keyword: z.string().min(0).max(8000),
  intent: z.enum(["informational", "navigational", "commercial", "transactional"]).catch("informational"),
  /** Estimated monthly searches — "ESTIMATED" prefix in narrative. */
  estMonthlyVolume: z.number().min(0).default(0),
  /** Estimated SERP difficulty 0-100 (higher = harder to rank). */
  estDifficulty: z.number().min(0).max(100).default(50),
  /** Top 1-3 incumbents currently ranking for this. */
  currentTop: z.array(z.string().min(0).max(8000)).min(0).max(5).default([]),
  /** Why this keyword matters for THIS idea. */
  rationale: z.string().min(0).max(8000).default(""),
})

export const contentSeoLandscapeSchema = z.object({
  /** 6-12 target keywords across the funnel. */
  keywords: z.array(keywordSchema).min(0).max(15).default([]),

  /** 1-3 pillar topics (broad informational keywords to dominate). */
  pillars: z.array(z.object({
    topic: z.string().min(0).max(8000),
    estMonthlyVolume: z.number().min(0).default(0),
    angle: z.string().min(0).max(8000).default(""),
    clusterCount: z.number().int().min(0).max(20).default(0),
  })).min(0).max(3).default([]),

  /** Content gaps — angles incumbents AREN'T serving well. */
  contentGaps: z.array(z.string().min(0).max(8000)).min(0).max(6).default([]),

  /** 90-day plan — a sequence of pieces to publish. */
  ninetyDayPlan: z.array(z.object({
    week: z.number().int().min(0).max(13),
    piece: z.string().min(0).max(8000),
    targetKeyword: z.string().min(0).max(8000),
  })).min(0).max(15).default([]),

  /** Composite read on whether SEO is a viable channel for this idea. */
  seoViability: z.enum(["primary", "secondary", "supporting", "non-viable"]).catch("supporting"),
  seoViabilityRationale: z.string().min(0).max(8000).default(""),

  /** Confidence + standard estimate disclaimer. */
  confidence: z.enum(["low", "medium", "high"]).catch("low"),
  disclaimer: z.string().min(20).max(8000).default(
    "Volumes and difficulty scores are AI estimates from public signals. Verify with Ahrefs, DataForSEO, or a Google Keyword Planner free account before investing in long-form content.",
  ),
})

export type ContentSeoLandscapeContent = z.infer<typeof contentSeoLandscapeSchema>

export const contentSeoLandscapeDef: SectionDef = {
  key: "content-seo-landscape",
  label: "Content & SEO landscape",
  phase: 4,
  tiers: ["full"],
  dependencies: ["competitive-landscape", "demand-signals"],
  maxBudgetTokens: 16_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You map the SEO + content opportunity for a SaaS idea. ESTIMATES marked as such.",
        "",
        "RULES:",
        "  · 5-15 keywords across funnel intent: informational (top), commercial (mid), transactional (bottom).",
        "  · estMonthlyVolume + estDifficulty are estimates — be HONEST about uncertainty in confidence field.",
        "  · pillars: broad topics where you can dominate via cluster strategy. Each has an UNIQUE ANGLE not served by incumbents.",
        "  · contentGaps: specific angles incumbents are missing. Cite the gap evidence (their content ignores X).",
        "  · 90-day plan: weekly cadence, each piece tied to a target keyword.",
        "  · seoViability: 'primary' = SEO can drive >40% of acquisition. 'non-viable' = audience doesn't search; channel mismatch.",
        "  · Disclaimer: standard estimate notice + recommend Ahrefs/Ubersuggest verification.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · intent: informational | navigational | commercial | transactional.",
        "  · seoViability: primary | secondary | supporting | non-viable.",
        "  · confidence: low | medium | high.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Validated competitors (incumbents currently ranking):",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "Validated demand signals (informs whether SEO is even the right channel):",
        compressUpstream("demand-signals", ctx.upstream["demand-signals"]),
        "",
        "Return JSON:",
        "{",
        '  "keywords": [',
        '    { "keyword": "phrase", "intent": "commercial", "estMonthlyVolume": 1200,',
        '      "estDifficulty": 42, "currentTop": ["competitor URL"], "rationale": "why it matters" }',
        '  ],',
        '  "pillars": [{ "topic": "topic", "estMonthlyVolume": 5000, "angle": "unique POV", "clusterCount": 8 }],',
        '  "contentGaps": ["angle competitors miss"],',
        '  "ninetyDayPlan": [{ "week": 1, "piece": "title", "targetKeyword": "kw" }],',
        '  "seoViability": "secondary",',
        '  "seoViabilityRationale": "why",',
        '  "confidence": "medium",',
        '  "disclaimer": "(use default)"',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 5,
      maxTokens: 6_500,
      temperature: 0.45,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof contentSeoLandscapeSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(contentSeoLandscapeSchema, json)
    } catch (e) {
      throw new Error(`content-seo-landscape ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}
