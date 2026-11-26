/**
 * Phase 5.4 — Talent & Hiring Feasibility (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Honest read on whether the founder can actually staff this product.
 * Surfaces:
 *   · which roles are critical for v1 / v2 / scale
 *   · which roles are HARD to find given location, budget, niche
 *   · realistic comp ranges per role
 *   · alternatives to full-time hires (contractors, agencies, AI agents)
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-5-4
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

const roleSchema = z.object({
  role: z.string().min(2).max(8000),
  /** When this role becomes critical. */
  needWhen: z.enum(["v1-day-1", "after-pmf", "scale", "later"]).catch("after-pmf"),
  /** How critical to NOT outsource. */
  critical: z.enum(["must-be-fulltime", "fractional-ok", "outsource-ok"]).catch("fractional-ok"),
  /** Realistic comp range for the founder's geography. */
  compRange: z.string().min(2).max(8000),
  /** How hard to find — easy / moderate / hard / extreme. */
  difficulty: z.enum(["easy", "moderate", "hard", "extreme"]).catch("moderate"),
  /** Why this role specifically — what they unblock. */
  rationale: z.string().min(8).max(8000),
  /** Alternative if can't hire (contractor, agency, AI agent, founder doubles up). */
  alternative: z.string().min(8).max(8000),
})

export const talentHiringSchema = z.object({
  roles: z.array(roleSchema).min(0).max(8),

  /** Composite difficulty given founder context. */
  composite: z.enum(["easy", "moderate", "hard", "founder-dependent"]).catch("moderate"),

  /** Founder-as-team alternatives — can the founder self-staff for 12-18 months? */
  selfStaffPath: z.string().min(20).max(8000),

  // 2026-05-17 (Phase A.2): 600 → 1200 — when AI compares India vs US vs
  // EU vs SEA hiring markets in one field, 600 chars overflows fast.
  /** Geography-specific notes (e.g., "Bangalore AI-engineer market is hot"). */
  geographyNotes: z.string().min(20).max(8000),

  /** First 2-3 hires to make AFTER initial validation. */
  firstHires: z.array(z.string().min(0).max(8000)).min(1).max(4),
})

export type TalentHiringContent = z.infer<typeof talentHiringSchema>

export const talentHiringDef: SectionDef = {
  key: "talent-hiring",
  label: "Talent & hiring feasibility",
  phase: 5,
  tiers: ["full"],
  dependencies: ["founder-market-fit"],
  maxBudgetTokens: 12_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You assess whether a founder can realistically STAFF this idea given budget + geography + niche.",
        "",
        "RULES:",
        "  · Cover 4-8 roles spanning v1 needs through scale (eng, design, sales, support, ops, ML/AI as applicable).",
        "  · compRange anchored to FOUNDER'S geography (not US-default). Cite ranges in local currency.",
        "  · difficulty: 'extreme' for niches like ML researchers in tier-2 cities, principal eng in NA on $80k.",
        "  · alternative is concrete: 'Toptal contractor at $X/hr', 'use AI coding agent + senior eng review', 'agency for first 6 months then in-house'.",
        "  · selfStaffPath: be honest about what the founder can plausibly hold themselves (full-stack eng + sales? eng + design? eng-only and outsource sales?).",
        "  · geographyNotes: market dynamics that change the picture in the founder's geography (e.g., 'senior fintech engineers are scarce here; comp runs about 30% above benchmark').",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · needWhen: v1-day-1 | after-pmf | scale | later.",
        "  · critical: must-be-fulltime | fractional-ok | outsource-ok.",
        "  · difficulty: easy | moderate | hard | extreme.",
        "  · composite: easy | moderate | hard | founder-dependent.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): each role.rationale/alternative ≤400; selfStaffPath ≤800; geographyNotes ≤1200; firstHires items ≤280.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Founder context:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "Founder strengths/gaps:",
        compressUpstream("founder-market-fit", ctx.upstream["founder-market-fit"]),
        "",
        "Return JSON:",
        "{",
        '  "roles": [',
        '    { "role": "Senior backend eng", "needWhen": "v1-day-1", "critical": "must-be-fulltime",',
        '      "compRange": "<yearly range in the founder\'s local currency, e.g. PLN 180-250k or $140-170k>", "difficulty": "moderate", "rationale": "...", "alternative": "..." }',
        '  ],',
        '  "composite": "moderate",',
        '  "selfStaffPath": "...",',
        '  "geographyNotes": "...",',
        '  "firstHires": ["specific hire after validation"]',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 4_500,
      temperature: 0.45,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof talentHiringSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(talentHiringSchema, json)
    } catch (e) {
      throw new Error(`talent-hiring ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 2_500 ? str.slice(0, 2_500) + "\n…(truncated)" : str
}
