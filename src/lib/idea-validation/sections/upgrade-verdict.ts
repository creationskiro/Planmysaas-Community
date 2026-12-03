/**
 * Upgrade Section U.5 — Verdict
 * ───────────────────────────────────────────────────────────────────────────
 * Synthesises U.1 snapshot + U.2 positioning + U.3 tech-debt + U.4 opportunity
 * into ONE call:
 *   MAJOR_UPGRADE | INCREMENTAL | PIVOT | MAINTAIN
 * + 0-100 score, blurb, top 3 v2 priorities, top 3 risks, "this week" action.
 *
 * Spec: docs/idea-validation/11-UPGRADE-WORKFLOW.md §U.5
 *
 * Distribution target: ~30% MAJOR_UPGRADE / ~35% INCREMENTAL / ~20% PIVOT /
 * ~15% MAINTAIN. If MAJOR_UPGRADE dominates, prompt is over-bullish.
 */

import { z } from "zod"
import { UPGRADE_VERDICTS } from "../types"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

export const upgradeVerdictSchema = z.object({
  verdict: z.enum(UPGRADE_VERDICTS),
  score: z.number().min(0).max(100),
  confidence: z.enum(["low", "medium", "high"]),
  blurb: z.string().min(20).max(8000),
  // 2026-05-29: relaxed from .length(3) to min(0).max(5).catch([]) — model
  // occasionally returns wrong count. UI slices to 3 on render.
  topThreeV2Priorities: z.array(z.string()).min(0).max(5).catch([]),
  topThreeRisks: z.array(z.string()).min(0).max(5).catch([]),
  recommendedNextActionThisWeek: z.string(),
  /** Populated only when verdict is MAJOR_UPGRADE. */
  ifMajorUpgrade_firstMilestone: z.string().nullable().default(null),
  /** Populated only when verdict is INCREMENTAL. */
  ifIncremental_specificQuickWins: z.array(z.string()).nullable().default(null),
  /** Populated only when verdict is PIVOT. */
  ifPivot_pivotThesis: z.string().nullable().default(null),
  /** Populated only when verdict is MAINTAIN. */
  ifMaintain_minimumKeepAlive: z.string().nullable().default(null),
})

export type UpgradeVerdictContent = z.infer<typeof upgradeVerdictSchema>

export const upgradeVerdictDef: SectionDef = {
  key: "upgrade-verdict",
  label: "Upgrade Verdict",
  phase: 5,
  tiers: ["upgrade-quick"],
  dependencies: [
    "upgrade-snapshot",
    "upgrade-positioning",
    "upgrade-tech-debt",
    "upgrade-opportunity",
  ],
  maxBudgetTokens: 12_000,

  buildPrompt(ctx) {
    const u = ctx.upgradeIntake
    return {
      systemPrompt: [
        "You are giving an existing-product founder the bottom-line on whether to invest in v2.",
        "Their time and money are at stake — refuse to default to MAJOR_UPGRADE. Most products are best served by INCREMENTAL.",
        "",
        "VERDICT CATEGORIES:",
        "- MAJOR_UPGRADE: Strong v2 thesis with clear leverage. Snapshot is solid, positioning has real whitespace, opportunity matrix shows a credible big-bet, tech-debt won't block it. Tell them to commit.",
        "- INCREMENTAL: Product is healthy in its niche; v2 should be quick-wins + fast-follows. Don't rebuild. Specify 3-5 concrete moves in ifIncremental_specificQuickWins.",
        "- PIVOT: Current positioning is wrong/fading or tech foundation is fundamentally mismatched to the v2 goal. Specify the pivot thesis in ifPivot_pivotThesis — what audience/value-prop to switch to.",
        "- MAINTAIN: Product still serves its users but doesn't have a v2 thesis worth the investment. Suggest a minimum-cost keep-alive plan in ifMaintain_minimumKeepAlive (hours/mo + which systems get attention).",
        "",
        "DISTRIBUTION TARGET (over many runs):",
        "- ~30% MAJOR_UPGRADE, ~35% INCREMENTAL, ~20% PIVOT, ~15% MAINTAIN.",
        "- If you're about to say MAJOR_UPGRADE, double-check that U.3 doesn't show critical v2Blockers or U.2 doesn't show 'fading' positioning.",
        "",
        "BLURB STYLE: 2-4 sentences. Direct. Cites specific findings from sections (positioning taxonomy, named debt items, named opportunity).",
        "Bad: 'Strong product with growth potential.' (generic)",
        "Good: 'Product is the fast-follower in mid-market project mgmt SaaS, but Linear's push into mid-market threatens the moat. Build the local-language wedge (U.4 opportunity #2) as v2; skip the AI-summaries quick-win — Notion just shipped it.'",
        "",
        "PRIORITIES + RISKS: cite specific section findings, not generic encouragement.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "- Return ONLY a single JSON object. No prose before/after. No markdown fences. Raw {...}.",
        '- verdict MUST be one of EXACTLY: "MAJOR_UPGRADE" | "INCREMENTAL" | "PIVOT" | "MAINTAIN".',
        '- confidence MUST be one of: "low" | "medium" | "high".',
        '- topThreeV2Priorities and topThreeRisks must each have EXACTLY 3 items.',
      ].join("\n"),

      userPrompt: [
        "Founder's product description:",
        ctx.rawInput,
        "",
        "Founder's stated v2 goal:",
        u?.upgradeGoal ?? "(not provided)",
        "",
        "Goal dimensions:",
        (u?.goalDimensions && u.goalDimensions.length > 0)
          ? u.goalDimensions.join(", ")
          : "(not specified)",
        "",
        "Budget + timeline:",
        `budget: ${u?.budget ?? "n/a"} · timeline: ${u?.timeline ?? "n/a"}`,
        // 2026-05-30: scan facts ground the verdict in real codebase
        // state. When present, the verdict's recommendations
        // (firstMilestone, quickWins, pivotThesis) should reference
        // actual model names / folder paths from the scan, not generic
        // SaaS advice. Adds confidence to top-3 v2 priorities.
        u?.scanFactsPrompt ?? "",
        "",
        "Section findings (verdict is BUILT FROM these — do not contradict):",
        "",
        "═══ U.1 Snapshot ═══",
        compressUpstream("upgrade-snapshot", ctx.upstream["upgrade-snapshot"]),
        "",
        "═══ U.2 Positioning Today ═══",
        compressUpstream("upgrade-positioning", ctx.upstream["upgrade-positioning"]),
        "",
        "═══ U.3 Tech Debt ═══",
        compressUpstream("upgrade-tech-debt", ctx.upstream["upgrade-tech-debt"]),
        "",
        "═══ U.4 Opportunity Matrix ═══",
        compressUpstream("upgrade-opportunity", ctx.upstream["upgrade-opportunity"]),
        "",
        "Now return JSON:",
        "{",
        '  "verdict": "MAJOR_UPGRADE" | "INCREMENTAL" | "PIVOT" | "MAINTAIN",',
        '  "score": 0-100,',
        '  "confidence": "low" | "medium" | "high",',
        '  "blurb": "2-4 sentence honest summary citing specific findings",',
        '  "topThreeV2Priorities": ["...", "...", "..."],',
        '  "topThreeRisks": ["...", "...", "..."],',
        '  "recommendedNextActionThisWeek": "single concrete action",',
        '  "ifMajorUpgrade_firstMilestone": null OR "first 2-week milestone",',
        '  "ifIncremental_specificQuickWins": null OR ["quick win 1", "quick win 2", "quick win 3"],',
        '  "ifPivot_pivotThesis": null OR "specific pivot",',
        '  "ifMaintain_minimumKeepAlive": null OR "keep-alive plan"',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 2_500,
      temperature: 0.5,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof upgradeVerdictSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(upgradeVerdictSchema, json)
    } catch (e) {
      throw new Error(`upgrade-verdict ${(e as Error).message}`)
    }
    const warnings: string[] = []
    if (parsed.data.verdict === "MAJOR_UPGRADE" && parsed.data.score < 70) {
      warnings.push(
        `MAJOR_UPGRADE with low score (${parsed.data.score}) — verdict-prompt may be over-optimistic.`,
      )
    }
    // Conditional-block coherence: warn if the wrong block was populated.
    const blocks: Record<typeof parsed.data.verdict, unknown> = {
      MAJOR_UPGRADE: parsed.data.ifMajorUpgrade_firstMilestone,
      INCREMENTAL:   parsed.data.ifIncremental_specificQuickWins,
      PIVOT:         parsed.data.ifPivot_pivotThesis,
      MAINTAIN:      parsed.data.ifMaintain_minimumKeepAlive,
    }
    if (!blocks[parsed.data.verdict]) {
      warnings.push(`Verdict is ${parsed.data.verdict} but its detail block is null.`)
    }
    return { content: parsed.data, warnings }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 4_000 ? str.slice(0, 4_000) + "\n…(truncated)" : str
}
