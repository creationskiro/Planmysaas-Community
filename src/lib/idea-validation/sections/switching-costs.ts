/**
 * Phase 3.2 — Switching Costs (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * What it costs a buyer to MOVE from their current solution (workaround,
 * incumbent, or "do nothing") to this product. Includes monetary,
 * temporal, behavioural, organisational, and data-migration costs.
 *
 * Why it matters: high switching cost from incumbents → harder GTM.
 * Low switching cost from incumbents → MOAT QUESTION (will buyers leave
 * YOU for the next thing?).
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-3-2
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

// 2026-05-17 (Phase A.2): reductionPlan array max 5 → 10 + takeaway 800 →
// 1500. Reported overflows on both fields — AI proposes 6-8 reduction
// actions and writes longer synthesis paragraphs than 800 chars allowed.
const costSchema = z.object({
  category: z.enum(["monetary", "time", "behavioural", "organisational", "data", "switching-tax"]).catch("monetary"),
  description: z.string().min(8).max(8000),
  magnitude: z.enum(["trivial", "moderate", "significant", "blocker"]).catch("moderate"),
  /** What we can do to LOWER it (free trial, migration tool, training credit). */
  reductionLever: z.string().min(8).max(8000),
})

// 2026-05-25 — Phase A.2c tolerance: every top-level field defaulted so AI
// omissions ship a partial section instead of failing the whole pipeline.
export const switchingCostsSchema = z.object({
  /** Costs to move FROM each meaningful current alternative TO us. */
  fromIncumbents: z.array(costSchema).min(0).max(8).default([]),
  /** Costs to move FROM us to a future competitor — our moat / lock-in. */
  fromUsToNext: z.array(costSchema).min(0).max(6).default([]),
  /** Composite — how heavy is the switching friction inbound to us. */
  inboundFriction: z.enum(["low", "medium", "high"]).catch("medium"),
  /** Composite — how strong is our outbound moat. */
  outboundMoat: z.enum(["weak", "moderate", "strong"]).catch("moderate"),
  /** Top 2-3 specific actions to reduce inbound friction (build a wedge). */
  reductionPlan: z.array(z.string().min(0).max(8000)).min(0).max(10).default([]),
  /** Narrative the founder pastes into their thinking doc. */
  takeaway: z.string().min(0).max(8000).default(""),
})

export type SwitchingCostsContent = z.infer<typeof switchingCostsSchema>

export const switchingCostsDef: SectionDef = {
  key: "switching-costs",
  label: "Switching costs",
  phase: 3,
  tiers: ["full"],
  dependencies: ["competitive-landscape", "customer-personas"],
  maxBudgetTokens: 12_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You analyse SWITCHING COSTS for a SaaS buyer leaving their current solution for this product (and later leaving us for the next).",
        "",
        "RULES:",
        "  · Specific costs only — 'training time' becomes '~6 hours per user × 5 users = 30 hours' if you can estimate.",
        "  · Each cost has a REDUCTION LEVER we can pull (migration tool, white-glove onboarding, parallel-run mode).",
        "  · 'fromUsToNext' is intentional — what's the moat? If outboundMoat is weak, that's a strategic concern.",
        "  · Honest read on inboundFriction and outboundMoat composites.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · category: monetary | time | behavioural | organisational | data | switching-tax.",
        "  · magnitude: trivial | moderate | significant | blocker.",
        "  · inboundFriction: low | medium | high.",
        "  · outboundMoat: weak | moderate | strong.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): each cost.description/reductionLever ≤600; reductionPlan array max 10 items each ≤400; takeaway ≤1500.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Validated competitors (these are the incumbents to switch FROM):",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "Validated personas:",
        compressUpstream("customer-personas", ctx.upstream["customer-personas"]),
        "",
        "Return JSON:",
        "{",
        '  "fromIncumbents": [{ "category": "data", "description": "specific cost", "magnitude": "significant", "reductionLever": "what we do" }],',
        '  "fromUsToNext": [{ "category": "data", "description": "what locks them in", "magnitude": "moderate", "reductionLever": "how easy could a competitor make exit" }],',
        '  "inboundFriction": "low | medium | high",',
        '  "outboundMoat": "weak | moderate | strong",',
        '  "reductionPlan": ["specific action to lower inbound friction"],',
        '  "takeaway": "narrative summary"',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 4_000,
      temperature: 0.45,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof switchingCostsSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(switchingCostsSchema, json)
    } catch (e) {
      throw new Error(`switching-costs ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}
