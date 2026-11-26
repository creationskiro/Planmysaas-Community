/**
 * Upgrade Section U.4 — v2 Opportunity Matrix
 * ───────────────────────────────────────────────────────────────────────────
 * Synthesizes U.1 snapshot + U.2 positioning into a ranked list of v2 moves,
 * categorized by founder goalDimensions, scored on effort × impact, with
 * "quick wins" and "big bets" surfaced separately from "sunk costs to avoid".
 *
 * Spec: docs/idea-validation/11-UPGRADE-WORKFLOW.md §U.4
 *
 * This section depends on snapshot + positioning. It does NOT depend on the
 * tech-debt section — opportunity ideas are product-side; debt is engineering-
 * side, and they can be merged in U.5.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"

const opportunitySchema = z.object({
  title: z.string().min(8).max(8000),
  category: z.enum([
    "new-audience",
    "new-revenue-model",
    "performance",
    "platform-expansion",
    "feature-depth",
    "tech-debt",
    "compliance",
    "distribution",
    "monetization",
    "other",
  ]).catch("other"),
  thesis: z.string(),
  effort: z.enum(["small", "medium", "large", "extra-large"]),
  impact: z.enum(["small", "medium", "large", "transformative"]),
  effortDays: z.number().min(0).max(365),
  whyNow: z.string(),
  proofRequired: z.string(),
  bucket: z.enum(["quick-win", "big-bet", "fast-follow", "speculative", "do-not-pursue"]),
})

// 2026-05-29 tolerance pass — AI sometimes returns wrong shape for
// rankedTopThree (object instead of array) or wrong count (≠3 items).
// Schema now accepts 0-5 items and `.catch([])` falls back to empty array
// on any malformed input. Enum/number fields also `.catch()` to safe
// defaults so a single bad field never blows up the whole section.
export const upgradeOpportunitySchema = z.object({
  opportunityNarrative: z.string().min(60).max(8000),
  opportunities: z.array(opportunitySchema).min(0).max(12).catch([]),
  rankedTopThree: z.array(z.string()).min(0).max(5).catch([]),
  doNotPursue: z.array(z.object({
    title: z.string(),
    reason: z.string(),
  })).min(0).max(6).catch([]),
  goalAlignmentScore: z.number().min(0).max(100).catch(50),
  goalAlignmentReasoning: z.string().catch(""),
  dataConfidence: z.enum(["low", "medium", "high"]).catch("medium"),
  dataConfidenceReasoning: z.string().optional(),
})

export type UpgradeOpportunityContent = z.infer<typeof upgradeOpportunitySchema>

export const upgradeOpportunityDef: SectionDef = {
  key: "upgrade-opportunity",
  label: "v2 Opportunity Matrix",
  phase: 4,
  tiers: ["upgrade-quick"],
  dependencies: ["upgrade-snapshot", "upgrade-positioning"],
  maxBudgetTokens: 20_000,

  buildPrompt(ctx) {
    const u = ctx.upgradeIntake
    const snapshot = ctx.upstream["upgrade-snapshot"]
    const positioning = ctx.upstream["upgrade-positioning"]
    return {
      systemPrompt: [
        "You are a product strategist building a ranked v2 opportunity matrix for an existing SaaS product.",
        "The founder is short on time and capital — your job is to point them at the highest-leverage moves AND warn them off the seductive-but-wrong ones.",
        "",
        "BUCKET DEFINITIONS:",
        "- quick-win:      small effort, ≥ medium impact. Ship within 2-4 weeks.",
        "- big-bet:        large/extra-large effort, large/transformative impact. The v2 thesis itself.",
        "- fast-follow:    medium effort, medium impact. Tablestakes catch-up to competitors.",
        "- speculative:    high effort, uncertain impact. Worth a small validation experiment, not a build.",
        "- do-not-pursue:  effort is real, impact is small OR off-strategy. Founder will be tempted; this is the warning.",
        "",
        "DISTRIBUTION TARGET (over many runs):",
        "- ~25-35% quick-win, ~10-15% big-bet, ~20% fast-follow, ~15-20% speculative, ~15-25% do-not-pursue.",
        "- If you're proposing 8 opportunities and 0 are do-not-pursue, you're flattering the founder — re-check.",
        "",
        "RANKING RULE:",
        "- rankedTopThree are 3 opportunity titles from `opportunities`, in priority order.",
        "- Top-3 must include at LEAST one quick-win (to bank momentum) and AT LEAST one item aligned to the founder's stated goalDimensions.",
        "",
        "PROOF REQUIRED:",
        "- For each opportunity, one sentence on what evidence the founder needs to gather BEFORE committing budget.",
        "- 'Talk to 5 customers in X segment' beats 'do user research'.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "- Return ONLY a JSON object. No prose before/after. Raw {...}.",
        '- opportunities has 3-12 items; rankedTopThree has EXACTLY 3 items.',
        '- bucket MUST be one of: "quick-win" | "big-bet" | "fast-follow" | "speculative" | "do-not-pursue".',
      ].join("\n"),

      userPrompt: [
        "Product snapshot (U.1):",
        compactUpstream(snapshot),
        "",
        "Positioning today (U.2):",
        compactUpstream(positioning),
        "",
        "Founder's stated v2 goal:",
        u?.upgradeGoal ?? "(not provided)",
        "",
        "Founder's goal dimensions (anchor opportunities to these):",
        (u?.goalDimensions && u.goalDimensions.length > 0)
          ? u.goalDimensions.join(", ")
          : "(none specified — infer from upgradeGoal narrative)",
        "",
        "Constraints:",
        `must-keep: ${u?.mustKeep ?? "(none)"}`,
        `must-change: ${u?.mustChange ?? "(none)"}`,
        `budget: ${u?.budget ?? "n/a"} · timeline: ${u?.timeline ?? "n/a"}`,
        // 2026-05-30: scan facts injected by orchestrator-v3. Use these
        // to size effortDays realistically against the actual codebase
        // (prisma models, top-level folders, dep counts) instead of
        // generic guesses. Tie each opportunity's `proofRequired` to a
        // real file path or model name when possible.
        u?.scanFactsPrompt ?? "",
        "",
        "Web_search is allowed for verifying that a proposed opportunity matches real recent market evidence",
        "(e.g., a competitor just shipped this; a Reddit thread shows demand). Limit to 4 searches.",
        "",
        "Return JSON with this exact shape:",
        "{",
        '  "opportunityNarrative": "2-4 sentences framing the v2 landscape...",',
        '  "opportunities": [ { "title": "...", "category": "...", "thesis": "...", "effort": "small|medium|large|extra-large", "impact": "small|medium|large|transformative", "effortDays": 0-365, "whyNow": "...", "proofRequired": "...", "bucket": "quick-win|big-bet|fast-follow|speculative|do-not-pursue" } ],',
        '  "rankedTopThree": ["title 1", "title 2", "title 3"],',
        '  "doNotPursue": [ { "title": "...", "reason": "..." } ],',
        '  "goalAlignmentScore": 0-100,',
        '  "goalAlignmentReasoning": "...",',
        '  "dataConfidence": "low|medium|high",',
        '  "dataConfidenceReasoning"?: "..."',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 4,
      maxTokens: 6_000,
      temperature: 0.5,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof upgradeOpportunitySchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(upgradeOpportunitySchema, json)
    } catch (e) {
      throw new Error(`upgrade-opportunity ${(e as Error).message}`)
    }
    const warnings: string[] = []
    // Sanity: rankedTopThree titles must exist in opportunities[].title
    const titles = new Set(parsed.data.opportunities.map((o) => o.title))
    const orphans = parsed.data.rankedTopThree.filter((t) => !titles.has(t))
    if (orphans.length > 0) {
      warnings.push(`rankedTopThree references missing titles: ${orphans.join(", ")}`)
    }
    if (parsed.data.opportunities.every((o) => o.bucket !== "do-not-pursue")) {
      warnings.push("No do-not-pursue items — likely over-bullish; verdict should temper.")
    }
    return { content: parsed.data, warnings }
  },
}

function compactUpstream(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 4_000 ? str.slice(0, 4_000) + "\n…(truncated)" : str
}
