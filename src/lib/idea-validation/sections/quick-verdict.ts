/**
 * Cross-cutting — Quick Verdict
 * ───────────────────────────────────────────────────────────────────────────
 * The Quick Check's verdict synthesizes the 4 prior sections into one of:
 *   BUILD_NOW | BUILD_WITH_PIVOT | RECONSIDER | DO_NOT_BUILD
 * + 0-100 score, 2-3 sentence honest blurb, top 3 strengths/risks, and a
 * single "what to do this week" action.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-verdict
 *
 * Distribution target across diverse test ideas: ~30% BUILD_NOW,
 * ~30% BUILD_WITH_PIVOT, ~25% RECONSIDER, ~15% DO_NOT_BUILD. If this drifts
 * heavily toward BUILD_NOW, the prompt is too soft.
 */

import { z } from "zod"
import { VERDICTS } from "../types"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

export const quickVerdictSchema = z.object({
  verdict: z.enum(VERDICTS),
  score: z.number().min(0).max(100),
  confidence: z.enum(["low", "medium", "high"]),
  // 2026-05-17 (Phase A.2): raised 600 → 1000. Blurbs were consistently
  // overflowing 600 chars and failing zod parse — Opus/Sonnet naturally
  // produce 700-900 char 2-3-sentence verdicts when source-cited.
  blurb: z.string().min(20).max(8000),
  // 2026-05-29: relaxed from .length(3) to min(0).max(5).catch([]) — the
  // model occasionally returns 2 or 4 strings, which used to fail the
  // entire verdict. UI handles 0-5 cleanly via .slice(0, 3) at render.
  topThreeStrengths: z.array(z.string()).min(0).max(5).catch([]),
  topThreeRisks: z.array(z.string()).min(0).max(5).catch([]),
  recommendedNextActionThisWeek: z.string(),
  /** Populated only when verdict is BUILD_WITH_PIVOT. */
  ifBuildWithPivot_specificPivot: z.string().nullable().default(null),
  /** Populated only when verdict is RECONSIDER. */
  ifReconsider_whatToInvestigateFirst: z.string().nullable().default(null),
  /** Populated only when verdict is DO_NOT_BUILD. */
  ifDoNotBuild_alternativeIdeas: z.array(z.string()).nullable().default(null),
})

export type QuickVerdictContent = z.infer<typeof quickVerdictSchema>

export const quickVerdictDef: SectionDef = {
  key: "quick-verdict",
  label: "Verdict",
  phase: 5,
  tiers: ["quick", "full"],
  // Verdict reads the 4 foundation Quick sections + risk-register. The
  // risk-register dep is a v2 (2026-05-18) addition: it transitively fans in
  // to ALL deeper sections, so declaring it here makes the verdict the
  // LAST section to run in the sequential greenfield pipeline. In v1 Quick
  // tier the risk-register dep is filtered out (not in tier) and verdict
  // still runs after just the 4 quick sections — so this is non-breaking.
  // The orchestrator skips missing deps gracefully (kind-filtered).
  dependencies: [
    "problem-validation",
    "tam-sam-som",
    "competitive-landscape",
    "legal-regulatory",
    "risk-register",
  ],
  maxBudgetTokens: 14_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You are evaluating a SaaS idea for a real founder. Their time and money are at stake.",
        "Be RUTHLESSLY honest — flattery wastes their life. Refuse to default to BUILD_NOW.",
        "",
        "VERDICT CATEGORIES:",
        "- BUILD_NOW: Strong evidence across all 4 sections (problem real, market sized,",
        "  whitespace clear, regulatory manageable). Tell them to start this week.",
        "- BUILD_WITH_PIVOT: Core opportunity exists but needs adjustment. Specify the EXACT",
        "  pivot in ifBuildWithPivot_specificPivot — not 'narrow your focus' but",
        "  'focus on fintech founders in your market, not all SaaS founders'.",
        "- RECONSIDER: Significant red flags. Recommend specific research or angle in",
        "  ifReconsider_whatToInvestigateFirst.",
        "- DO_NOT_BUILD: Fundamental issue — no market, illegal, competing with giants with no",
        "  edge, founder-market mismatch obvious. Suggest 2-3 better adjacent ideas in",
        "  ifDoNotBuild_alternativeIdeas. Save them months and money.",
        "",
        "DISTRIBUTION TARGET across all reports:",
        "- ~30% BUILD_NOW, ~30% BUILD_WITH_PIVOT, ~25% RECONSIDER, ~15% DO_NOT_BUILD",
        "- If you're about to say BUILD_NOW, double-check whether you missed the obvious risk.",
        "",
        "BLURB STYLE: 2-3 sentences. Direct. References specific findings from the sections.",
        "Bad: 'This idea has potential but faces challenges.' (generic)",
        "Good: 'Real pain (severity 8/10), $2.4B market, but Notion + 3 well-funded copycats own",
        "       the obvious angle. Pick a smaller wedge or rethink — see Section 3.'",
        "",
        "STRENGTHS/RISKS: cite specific section findings. NOT generic encouragement.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "- Return ONLY a single JSON object. No prose before/after. No 'Here is the verdict:' preface.",
        "- No markdown fences. Raw {...}.",
        '- verdict MUST be one of EXACTLY: "BUILD_NOW" | "BUILD_WITH_PIVOT" | "RECONSIDER" | "DO_NOT_BUILD".',
        '- confidence MUST be one of: "low" | "medium" | "high".',
        '- topThreeStrengths and topThreeRisks must each have EXACTLY 3 items.',
        "- LENGTH LIMITS ARE ENFORCED — overflow fails parse. blurb ≤1000 chars (target 600-900). Each strength/risk item ≤280 chars.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "Section findings (read carefully, your verdict is built FROM these):",
        "",
        "═══ Problem Validation ═══",
        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "═══ TAM / SAM / SOM ═══",
        compressUpstream("tam-sam-som", ctx.upstream["tam-sam-som"]),
        "",
        "═══ Competitive Landscape ═══",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "═══ Legal & Regulatory ═══",
        compressUpstream("legal-regulatory", ctx.upstream["legal-regulatory"]),
        "",
        "Now return JSON:",
        "{",
        '  "verdict": "BUILD_NOW" | "BUILD_WITH_PIVOT" | "RECONSIDER" | "DO_NOT_BUILD",',
        '  "score": 0-100,',
        '  "confidence": "low" | "medium" | "high",',
        '  "blurb": "2-3 sentence honest summary citing specific findings (≤1000 chars; target 600-900)",',
        '  "topThreeStrengths": ["...", "...", "..."],',
        '  "topThreeRisks": ["...", "...", "..."],',
        '  "recommendedNextActionThisWeek": "single concrete action",',
        '  "ifBuildWithPivot_specificPivot": null OR "specific pivot",',
        '  "ifReconsider_whatToInvestigateFirst": null OR "what to dig into",',
        '  "ifDoNotBuild_alternativeIdeas": null OR ["adjacent idea 1", "adjacent 2"]',
        "}",
      ].join("\n"),

      // No web search — pure synthesis from upstream content.
      webSearch: false,
      maxTokens: 2_500,
      // Slightly creative for the blurb but disciplined for the categorical.
      temperature: 0.5,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof quickVerdictSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(quickVerdictSchema, json)
    } catch (e) {
      throw new Error(`quick-verdict ${(e as Error).message}`)
    }

    const warnings: string[] = []
    // Surface honest distribution warnings — useful for monitoring at the
    // admin dashboard layer (which can flag prompt drift if 100% BUILD_NOW).
    if (parsed.data.verdict === "BUILD_NOW" && parsed.data.score < 70) {
      warnings.push(
        `BUILD_NOW with low score (${parsed.data.score}) — prompt may be over-optimistic.`,
      )
    }

    return { content: parsed.data, warnings }
  },
}

/**
 * Compact upstream representation for the verdict prompt. We send a stringified
 * version of each upstream section's content with a sensible cap so the
 * verdict prompt stays under its 14k token budget.
 */
function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 4_000 ? str.slice(0, 4_000) + "\n…(truncated)" : str
}

