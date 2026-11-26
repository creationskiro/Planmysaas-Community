/**
 * Phase 1.4 — Founder-Market Fit (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Honest scoring of the founder's specific advantage in this market vs the
 * obvious alternatives (a stranger, a domain expert, a giant). Outputs a
 * 0-100 FMF score, evidence-cited strengths/gaps, red flags, and a
 * "what would change my mind" list.
 *
 * Driven by intakeAnswers.founderAdvantage when supplied; otherwise
 * inferred from the validated problem + persona context.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-1-4
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

export const founderMarketFitSchema = z.object({
  /** 0-100 — generous = 70+, marginal = 40-69, weak = <40. */
  score: z.number().min(0).max(100),
  /** Categorical bucket for the UI (color + headline). */
  band:  z.enum(["strong", "moderate", "weak", "mismatch"]).catch("moderate"),
  /** 2-sentence verdict the founder will read once and remember. */
  verdict: z.string().min(20).max(8000),

  // 2026-05-17 (Phase A.2): strengths.min relaxed 1 → 0 — AI sometimes
  // generates a candid "no inherent strengths" assessment which is valid
  // signal, not a failure. evidence/leverage caps doubled 400 → 800.
  /** Evidence-cited strengths the founder ALREADY has. */
  strengths: z.array(z.object({
    area:     z.string().min(0).max(8000),
    evidence: z.string().min(0).max(8000).default(""),
    leverage: z.string().min(8).max(8000),  // how this strength compounds in this market
  })).min(0).max(6),

  /** Honest gaps — places a stranger / domain expert / giant has more leverage. */
  gaps: z.array(z.object({
    area:     z.string().min(0).max(8000),
    impact:   z.enum(["minor", "moderate", "major"]).catch("moderate"),
    fix:      z.string().min(8).max(8000),  // hire, partner, learn, time, capital
  })).min(1).max(6),

  /** Specific red flags that make this match WORSE than average. */
  redFlags: z.array(z.string().min(0).max(8000)).min(0).max(5),

  /** What the FOUNDER would have to change/show to bump this score by 20 pts. */
  whatWouldRaiseScore: z.array(z.string().min(0).max(8000)).min(2).max(5),

  // 2026-05-17 (Phase A.2): raised 800 → 1500. AI consistently overflowed
  // 800 chars when contrasting founder vs "the alternative builder this
  // market would attract" — that's a multi-clause comparison.
  /** Comparison to alternative founders this market would attract. */
  vsAlternatives: z.string().min(20).max(8000),
})

export type FounderMarketFitContent = z.infer<typeof founderMarketFitSchema>

export const founderMarketFitDef: SectionDef = {
  key: "founder-market-fit",
  label: "Founder–market fit",
  phase: 1,
  tiers: ["full"],
  dependencies: ["problem-validation", "customer-personas"],
  maxBudgetTokens: 12_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You score Founder-Market Fit honestly. Bias toward LOW scores when evidence is weak.",
        "Default ~30% of FMF outputs are below 50 — if you're scoring above 70, the evidence must be strong.",
        "",
        "RULES:",
        "  · Strengths and gaps are EVIDENCE-cited (not vibes). 'Worked at Stripe for 4 years on payment infra' is evidence; 'is technical' is not.",
        "  · vsAlternatives compares against THE SPECIFIC ALTERNATIVES this market would attract — a domain expert, a YC-backed team, an incumbent's PM. Not generic 'other founders'.",
        "  · Red flags are SPECIFIC ('lives in Bangalore but targets US enterprise — long sales-cycle pain'), not generic ('first-time founder').",
        "  · whatWouldRaiseScore = concrete actions the founder can do in 4-12 weeks, not 'gain 10 years of experience'.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · band must be one of: strong | moderate | weak | mismatch.",
        "  · impact must be one of: minor | moderate | major.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): verdict ≤500 chars; each strength.evidence/leverage ≤800; each gap.fix ≤800; redFlags items ≤400; whatWouldRaiseScore items ≤400; vsAlternatives ≤1500.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Founder context (from intake):",
        JSON.stringify({
          founderAdvantage: ctx.intake.founderAdvantage ?? null,
          targetUser:       ctx.intake.targetUser ?? null,
          geography:        ctx.intake.geography ?? null,
          budget:           ctx.intake.budget ?? null,
          timeline:         ctx.intake.timeline ?? null,
        }, null, 2),
        "",
        "Validated problem:",
        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "Validated personas:",
        compressUpstream("customer-personas", ctx.upstream["customer-personas"]),
        "",
        "Return JSON:",
        "{",
        '  "score": 0-100,',
        '  "band": "strong | moderate | weak | mismatch",',
        '  "verdict": "2-sentence verdict",',
        '  "strengths": [{ "area": "name", "evidence": "specific evidence", "leverage": "how it compounds here" }],',
        '  "gaps": [{ "area": "name", "impact": "moderate", "fix": "concrete action to close the gap" }],',
        '  "redFlags": ["specific red flag"],',
        '  "whatWouldRaiseScore": ["concrete action in next 4-12 weeks"],',
        '  "vsAlternatives": "comparison to specific alternative founders this market would attract (≤1500 chars)"',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 4_000,
      temperature: 0.5,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof founderMarketFitSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(founderMarketFitSchema, json)
    } catch (e) {
      throw new Error(`founder-market-fit ${(e as Error).message}`)
    }
    const warnings: string[] = []
    if (parsed.data.score >= 80 && parsed.data.strengths.length < 3) {
      warnings.push("FMF >= 80 with <3 strengths — prompt may be over-optimistic.")
    }
    return { content: parsed.data, warnings }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}
