/**
 * Phase 4.3 — Distribution Channels (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Channel-by-channel viability — for each plausible acquisition channel
 * (founder-led outbound, SEO content, paid ads, partnerships, community,
 * marketplace, PLG, integrations, events), give:
 *   · estimated CAC + acquisition rate
 *   · time-to-first-result
 *   · founder-effort needed
 *   · why this channel works (or doesn't) for THIS idea + persona
 *
 * Output's primaryChannel is what flows into the Outreach generator via
 * validationContextJson.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-4-3
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

const channelSchema = z.object({
  channel: z.string().min(2).max(80),
  /** Will it actually work for THIS validated persona/category? */
  viability: z.enum(["high", "medium", "low", "blocker"]).catch("medium"),
  /** Estimated CAC range (lower-upper). */
  cacEstimate: z.string().min(2).max(8000),
  /** Realistic acquisition rate at steady state (e.g. "2-5 paying users per week"). */
  acquisitionRate: z.string().min(4).max(8000),
  /** How long until you see your first paying customer via this channel. */
  timeToFirstResult: z.string().min(2).max(8000),
  /** Founder-effort: light / medium / heavy. */
  founderEffort: z.enum(["light", "medium", "heavy"]).catch("medium"),
  /** Why this works (or doesn't) for THIS specific persona. */
  rationale: z.string().min(20).max(8000),
  /** First 3-5 actions to start this channel this week. */
  firstActions: z.array(z.string().min(0).max(8000)).min(0).max(6).default([]),
})

// 2026-05-25 — Phase A.2c tolerance batch.
export const distributionChannelsSchema = z.object({
  channels: z.array(channelSchema).min(0).max(10).default([]),

  /** The 1 channel to start with — given this is a constrained founder. */
  primaryChannel: z.string().min(0).max(8000).default(""),
  /** Why this channel first. */
  primaryRationale: z.string().min(0).max(8000).default(""),

  /** Sequencing — when do we add channel #2, #3? */
  sequencing: z.array(z.object({
    channel: z.string().min(0).max(80),
    addAfter: z.string().min(0).max(8000),
  })).min(0).max(5).default([]),

  /** Channels NOT to invest in early — and why. */
  defer: z.array(z.string().min(0).max(8000)).min(0).max(5).default([]),
})

export type DistributionChannelsContent = z.infer<typeof distributionChannelsSchema>

export const distributionChannelsDef: SectionDef = {
  key: "distribution-channels",
  label: "Distribution channels",
  phase: 4,
  tiers: ["full"],
  dependencies: ["customer-personas", "demand-signals", "founder-market-fit"],
  maxBudgetTokens: 14_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You evaluate ACQUISITION CHANNELS for a SaaS idea against the validated persona + founder profile.",
        "",
        "RULES:",
        "  · Cover at minimum: founder-led outbound, SEO/content, paid ads, partnerships,",
        "    community/PLG, integrations marketplace, events. Add others when relevant.",
        "  · CAC estimates anchored to the validated persona's industry + channel benchmarks.",
        "  · viability: HIGH = strong match (this persona + this channel works in this category). LOW = unlikely fit. BLOCKER = won't work (e.g. paid ads to enterprise CISOs).",
        "  · primaryChannel: the ONE channel a constrained founder should start with — bias toward FAST first-result + LIGHT founder-effort over big-volume-later channels.",
        "  · sequencing: when do we layer on channel #2, #3? Tied to specific milestones.",
        "  · 'defer' channels: cite specific reasons (wrong persona, wrong stage, wrong founder).",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · viability: high | medium | low | blocker.",
        "  · founderEffort: light | medium | heavy.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Validated personas (channels must reach THESE specifically):",
        compressUpstream("customer-personas", ctx.upstream["customer-personas"]),
        "",
        "Validated demand signals (where demand currently shops):",
        compressUpstream("demand-signals", ctx.upstream["demand-signals"]),
        "",
        "Founder fit (informs which channels match founder strengths):",
        compressUpstream("founder-market-fit", ctx.upstream["founder-market-fit"]),
        "",
        "Return JSON:",
        "{",
        '  "channels": [',
        '    { "channel": "Founder-led outbound", "viability": "high",',
        '      "cacEstimate": "$80-180", "acquisitionRate": "2-4 paying / week at steady state",',
        '      "timeToFirstResult": "2-4 weeks", "founderEffort": "heavy",',
        '      "rationale": "why this works for this persona", "firstActions": ["specific action this week"] }',
        '  ],',
        '  "primaryChannel": "name",',
        '  "primaryRationale": "why this channel first",',
        '  "sequencing": [{ "channel": "name", "addAfter": "specific milestone" }],',
        '  "defer": ["channel + why deferred"]',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 3,
      maxTokens: 5_500,
      temperature: 0.45,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof distributionChannelsSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(distributionChannelsSchema, json)
    } catch (e) {
      throw new Error(`distribution-channels ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}
