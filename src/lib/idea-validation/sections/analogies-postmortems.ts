/**
 * Phase 2.4 — Analogies & Post-mortems (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Pattern matching: which historical companies' arcs (success AND
 * failure) most resemble this idea, and what specifically they got
 * right/wrong. Surfaces non-obvious lessons before the founder rediscovers
 * them at $100k spend.
 *
 * Why this section is rare: most validation tools give "you could be the
 * next Stripe" (flattering) or "everyone fails" (useless). We force
 * SPECIFIC analogies (named company + year + what they did + why it
 * worked/didn't) so the founder gets actionable parallels.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-2-4
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"
import { searchHN, type HNHit } from "../external-checks/hn-search"

const analogySchema = z.object({
  /** Named company. */
  company: z.string().min(2).max(8000),
  /** When they did it (year or year range). */
  // 2026-05-18 (Phase A.2b): caps doubled (parallel 500 → 1000, bet 500 → 1000,
  // lesson 600 → 1200, era 40 → 80). AI consistently writes longer narratives
  // when comparing real companies side-by-side.
  era: z.string().min(4).max(80),
  /** Their bet — 1-2 sentences. */
  bet: z.string().min(20).max(8000),
  /** What rhymes with this idea. */
  parallel: z.string().min(20).max(8000),
  /** What they got right (success) OR wrong (failure). */
  lesson: z.string().min(20).max(8000),
  /** outcome — succeeded, failed, mixed. */
  outcome: z.enum(["succeeded", "failed", "mixed", "ongoing"]).catch("mixed"),
  /** Optional URL — funding round, post-mortem, founder interview. */
  evidence: z.string().min(0).max(8000).default(""),
})

export const analogiesPostmortemsSchema = z.object({
  /** 2-3 SUCCESS analogies — companies whose arc this idea most resembles. */
  successes: z.array(analogySchema).min(0).max(4),
  /** 2-3 FAILURE post-mortems — companies that tried something similar and lost. */
  failures: z.array(analogySchema).min(0).max(4),

  // 2026-05-18 (Phase A.2b): both arrays made tolerant (.min 2 → 0, .default
  // empty array). AI sometimes omits these — better to ship a partial
  // analogies output than fail the whole section.
  /** Cross-cutting "patterns we should copy" from the successes. */
  patternsToCopy: z.array(z.string().min(0).max(8000)).min(0).max(5).default([]),
  /** Cross-cutting "mistakes to avoid" from the failures. */
  mistakesToAvoid: z.array(z.string().min(0).max(8000)).min(0).max(5).default([]),

  /** Composite assessment — pattern-favourable / pattern-mixed / pattern-cautionary. */
  patternRead: z.enum(["favourable", "mixed", "cautionary"]).catch("mixed"),

  /** 2-3 sentence narrative the founder will read once and remember. */
  takeaway: z.string().min(40).max(8000),
})

export type AnalogiesPostmortemsContent = z.infer<typeof analogiesPostmortemsSchema>

export const analogiesPostmortemsDef: SectionDef = {
  key: "analogies-postmortems",
  label: "Analogies & post-mortems",
  phase: 2,
  tiers: ["full"],
  dependencies: ["competitive-landscape", "tam-sam-som"],
  maxBudgetTokens: 16_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You match SaaS ideas to historical company arcs. SPECIFIC and EVIDENCED.",
        "",
        "RULES:",
        "  · Each analogy needs a NAMED company, an ERA (year), and a BET.",
        "  · Mix successes AND failures — failures often teach more.",
        "  · Don't repeat companies from competitive-landscape unless they're a meaningful analogy.",
        "  · 'parallel' explains what RHYMES (similar bet shape, similar GTM, similar moment) — not 'same industry'.",
        "  · 'lesson' is operationally useful — something the founder can act on.",
        "  · Cite real public sources where possible (TechCrunch obituaries, founder Medium post-mortems, S-1 filings, podcast interviews).",
        "  · patternRead: favourable = 2+ winners closely resemble this idea; cautionary = 2+ losers closely resemble; mixed = both/neither.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · outcome: succeeded | failed | mixed | ongoing.",
        "  · patternRead: favourable | mixed | cautionary.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Validated competitive landscape (don't just repeat these — find ANALOGIES from history):",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "Validated market sizing (informs which historical companies are scale-relevant):",
        compressUpstream("tam-sam-som", ctx.upstream["tam-sam-som"]),
        "",
        // Phase E (2026-05-24): real HN search for postmortems / shutdowns on
        // the topic. The AI must use these for the `failures` array when they
        // fit; never fabricate a postmortem with a fake URL.
        prefetchedBlock(ctx.prefetched),
        "",
        "Return JSON:",
        "{",
        '  "successes": [',
        '    { "company": "name", "era": "2018-2020", "bet": "their bet", "parallel": "what rhymes", "lesson": "what they got right", "outcome": "succeeded", "evidence": "URL" }',
        '  ],',
        '  "failures": [',
        '    { "company": "name", "era": "2014-2017", "bet": "their bet", "parallel": "what rhymes", "lesson": "what they got wrong", "outcome": "failed", "evidence": "URL" }',
        '  ],',
        '  "patternsToCopy": ["specific pattern from a winner"],',
        '  "mistakesToAvoid": ["specific mistake from a loser"],',
        '  "patternRead": "favourable | mixed | cautionary",',
        '  "takeaway": "2-3 sentence narrative"',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 4,
      maxTokens: 5_500,
      temperature: 0.5,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof analogiesPostmortemsSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(analogiesPostmortemsSchema, json)
    } catch (e) {
      throw new Error(`analogies-postmortems ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },

  // Phase E (2026-05-24): real HN search for postmortems / shutdowns /
  // failures. Two parallel queries — one for the topic itself (analogies),
  // one specifically for failure narratives.
  async prefetch(ctx) {
    const query = extractSearchQuery(ctx.rawInput)
    if (!query) return {}
    const [topic, postmortems] = await Promise.all([
      searchHN(query, { hitsPerPage: 5, sort: "relevance", minPoints: 30 }),
      searchHN(`${query} postmortem`, { hitsPerPage: 5, sort: "relevance" }),
    ])
    return {
      hnTopic:       topic.hits,
      hnPostmortems: postmortems.hits,
      query,
    }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}

/** Take 5-8 representative words from the idea text for HN search. */
function extractSearchQuery(rawInput: string): string {
  const cleaned = rawInput
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (!cleaned) return ""
  const words = cleaned.split(" ").filter((w) => w.length > 2).slice(0, 6)
  return words.join(" ")
}

/** Format HN hits as cited analogy evidence. */
function prefetchedBlock(prefetched: Record<string, unknown>): string {
  const topic = (prefetched.hnTopic as HNHit[] | undefined) ?? []
  const postmortems = (prefetched.hnPostmortems as HNHit[] | undefined) ?? []
  const query = typeof prefetched.query === "string" ? prefetched.query : ""
  if (topic.length === 0 && postmortems.length === 0) {
    return "HN discussion (analogies + postmortems): (none returned — rely on web_search)"
  }
  const lines = [`Pre-fetched HN evidence for "${query}":`]
  if (topic.length > 0) {
    lines.push("", "Topic discussion (high-signal posts):")
    for (const h of topic.slice(0, 5)) {
      lines.push(
        `  · ${h.title ?? "(untitled)"}  [${h.points ?? "?"} pts, ${h.createdAt?.slice(0, 10) ?? "?"}]  ${h.hnUrl}`,
      )
    }
  }
  if (postmortems.length > 0) {
    lines.push("", "Postmortem / failure discussion:")
    for (const h of postmortems.slice(0, 5)) {
      lines.push(
        `  · ${h.title ?? "(untitled)"}  [${h.points ?? "?"} pts, ${h.createdAt?.slice(0, 10) ?? "?"}]  ${h.hnUrl}`,
      )
    }
  }
  lines.push("", "When a postmortem above maps to a real failure analogy, cite the HN thread URL as evidence. Don't fabricate URLs.")
  return lines.join("\n")
}
