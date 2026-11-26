/**
 * Phase 2.3 — Demand Signals (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Quantified, citable evidence that real people are already TRYING to
 * solve this problem (Google Trends, search volume, Reddit threads,
 * Stack Overflow questions, GitHub stars, paid ads spend, job listings,
 * funding rounds in adjacent categories).
 *
 * Distinct from problem-validation: PV asks "is the pain real?". Demand
 * Signals asks "is the MARKET already moving on it?".
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-2-3
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"
import { searchHN, type HNHit } from "../external-checks/hn-search"
import { searchReddit, type RedditPost } from "../external-checks/reddit-search"

// 2026-05-18 (Phase A.2b): metric 220 → 500 (AI writes "12.4M monthly
// searches for 'youtube tax india' + 3.2x growth Q1 → Q4 2024" which
// overflows 220). Interpretation 400 → 800. Narrative made optional with
// default — section ships its actual data signals even if synthesis missed.
const signalSchema = z.object({
  /** Source name e.g. "Google Trends — 'AI cold email' query". */
  source:    z.string().min(2).max(8000),
  /** Numeric metric where possible — search volume, GitHub stars, ad spend, etc. */
  metric:    z.string().min(2).max(8000),
  /** Direction — growing / flat / declining. */
  trend:     z.enum(["growing", "flat", "declining"]).catch("flat"),
  /** Time window the metric covers. */
  window:    z.string().min(2).max(8000),
  /** URL or [industry-knowledge]. */
  evidence:  z.string().min(0).max(8000).default(""),
  /** Why this signal counts — your interpretation. */
  interpretation: z.string().min(8).max(8000),
  /** Strength — strong, moderate, weak. */
  strength:  z.enum(["strong", "moderate", "weak"]).catch("moderate"),
})

export const demandSignalsSchema = z.object({
  /** 4-8 signals across categories. */
  signals: z.array(signalSchema).min(0).max(10),

  /** Composite read on demand strength. */
  composite: z.enum(["pulling", "stirring", "absent"]).catch("stirring"),

  /** 2-3 sentence narrative the founder can paste into a deck. */
  narrative: z.string().min(0).max(8000).default(""),

  /** What demand HASN'T shown up yet — honest gap. */
  missingDemand: z.string().min(0).max(8000).default(""),

  // 2026-05-24 (Phase A.2c — live verify hit): max 5 → 10. AI commonly
  // returns 6-8 channels when demand spans technical + non-technical channels.
  /** Top "demand acquisition" tactics: where this demand goes shopping today. */
  whereDemandShops: z.array(z.string().min(0).max(8000)).min(0).max(10).default([]),
})

export type DemandSignalsContent = z.infer<typeof demandSignalsSchema>

export const demandSignalsDef: SectionDef = {
  key: "demand-signals",
  label: "Demand signals",
  phase: 2,
  tiers: ["full"],
  dependencies: ["problem-validation", "tam-sam-som"],
  maxBudgetTokens: 16_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You quantify CURRENT MARKET DEMAND for an idea. Cite hard numbers from real sources.",
        "",
        "RULES:",
        "  · Each signal needs a SOURCE NAME and a METRIC. 'Reddit posts about X' is not enough — '1.2k upvoted posts in r/Y in last 6mo' is.",
        "  · NEVER estimate a number. Every metric must appear in the pre-fetched evidence or on a page you",
        "    opened with web_search, and `evidence` must be that page's URL. Search volume and Google Trends",
        "    figures are not visible to web_search — leave them out unless a page you opened states them.",
        "  · Mix signal categories where real sources exist: search behaviour (only as stated on an opened page),",
        "    community (HN, X, niche forums), paid (jobs listings, ad spend),",
        "    technical (GitHub repos/stars, Stack Overflow tags), capital (recent funding in",
        "    adjacent categories), partnership (X integration adoption).",
        "  · 'composite' is your overall read: pulling = strong cross-category demand,",
        "    stirring = some signals but uneven, absent = mostly hand-waving.",
        "  · missingDemand is honest — name the demand category you'd EXPECT to see strong here but don't.",
        "  · whereDemandShops: where prospects ACTUALLY go today to solve this. (Bridges into Distribution Channels section later.)",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · trend: growing | flat | declining.",
        "  · strength: strong | moderate | weak.",
        "  · composite: pulling | stirring | absent.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Validated problem:",
        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "Validated market:",
        compressUpstream("tam-sam-som", ctx.upstream["tam-sam-som"]),
        "",
        // Phase E (2026-05-24): real HN + Reddit data fetched pre-prompt.
        // Always present (even if empty) — formatted for the AI to cite directly.
        prefetchedBlock(ctx.prefetched),
        "",
        "Return JSON:",
        "{",
        '  "signals": [',
        '    { "source": "name", "metric": "specific number+unit", "trend": "growing", "window": "last 12 months", "evidence": "URL", "interpretation": "what this means", "strength": "strong" }',
        '  ],',
        '  "composite": "pulling | stirring | absent",',
        '  "narrative": "2-3 sentences for a deck",',
        '  "missingDemand": "category you\'d expect but don\'t see",',
        '  "whereDemandShops": ["where prospects go today"]',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 5,
      maxTokens: 5_500,
      temperature: 0.45,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof demandSignalsSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(demandSignalsSchema, json)
    } catch (e) {
      throw new Error(`demand-signals ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },

  // Phase E (2026-05-24): fetch real HN + Reddit data for the idea topic
  // BEFORE the AI runs, so the AI's demand signals are grounded in
  // verifiable posts rather than hallucinated metrics.
  async prefetch(ctx) {
    const query = extractSearchQuery(ctx.rawInput)
    if (!query) return {}
    // Parallel — total wall-clock matches the slowest of the two.
    const [hn, reddit] = await Promise.all([
      searchHN(query, { hitsPerPage: 8, sort: "relevance", minPoints: 5 }),
      searchReddit(query, { limit: 8, sort: "relevance", time: "year" }),
    ])
    return {
      hnHits:      hn.hits,
      redditPosts: reddit.posts,
      query,
    }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}

/** Take 5-8 representative words from the idea text for HN/Reddit search. */
function extractSearchQuery(rawInput: string): string {
  const cleaned = rawInput
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (!cleaned) return ""
  const words = cleaned.split(" ").filter((w) => w.length > 2).slice(0, 6)
  return words.join(" ")
}

/** Format prefetched HN + Reddit data into a prompt block the AI can cite. */
function prefetchedBlock(prefetched: Record<string, unknown>): string {
  const hnHits = (prefetched.hnHits as HNHit[] | undefined) ?? []
  const redditPosts = (prefetched.redditPosts as RedditPost[] | undefined) ?? []
  const query = typeof prefetched.query === "string" ? prefetched.query : ""

  if (hnHits.length === 0 && redditPosts.length === 0) {
    return "Real community evidence (Hacker News; Reddit is paused pending API approval): (none returned for the topic — rely on web_search)"
  }

  const lines = [`Real community evidence — pre-fetched for query "${query}":`]

  if (hnHits.length > 0) {
    lines.push("", "Hacker News (top stories):")
    for (const h of hnHits.slice(0, 6)) {
      lines.push(
        `  · ${h.title ?? "(untitled)"}  [${h.points ?? "?"} pts, ${h.numComments ?? "?"} comments, ${h.createdAt?.slice(0, 10) ?? "?"}]  ${h.hnUrl}`,
      )
    }
  }

  if (redditPosts.length > 0) {
    lines.push("", "Reddit (top posts):")
    for (const p of redditPosts.slice(0, 6)) {
      lines.push(
        `  · r/${p.subreddit}: ${p.title}  [${p.upvotes ?? "?"} upvotes, ${p.numComments ?? "?"} comments]  https://www.reddit.com${p.permalink}`,
      )
    }
  }

  lines.push("", "Use these as cited signals where they fit. Don't invent metrics — quote what's above with the source.")
  return lines.join("\n")
}
