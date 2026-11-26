/**
 * Phase 2.2 — Why Now (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * VC's #1 question. Cites SPECIFIC, DATED enabling shifts (technology cost
 * curves, regulatory changes, behaviour shifts, distribution channels)
 * that make this idea more attractive in 2026 than it would have been in
 * 2020.
 *
 * If the answer is "no specific shift, just AI hype" — call it out.
 * If the answer is "this WAS now in 2022" — call THAT out (means there
 * are entrenched players already and the wedge is harder).
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-2-2
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"
import { searchHN, type HNHit } from "../external-checks/hn-search"

// 2026-05-17 (Phase A.2): shift 220 → 400, approxDate 40 → 80, evidence
// 400 → 800, unlocks 400 → 800.
// 2026-05-18 (Phase A.2b): shift 400 → 800. AI writes longer shift labels
// for industries with compound dynamics (e.g. "RBI's enhanced TCS rules +
// Account Aggregator framework + IT Bill 2025 simplifying presumptive tax").
const enablingShiftSchema = z.object({
  /** Short label e.g. "GPT-4 cost dropped 90% Jan 2024". */
  shift: z.string().min(8).max(8000),
  /** When did it happen — quarter precision is fine. */
  approxDate: z.string().min(4).max(80),
  /** Source URL or [industry-knowledge] / [founder-supplied]. */
  evidence: z.string().min(0).max(8000).default(""),
  /** What this shift specifically UNLOCKS for this idea. */
  unlocks: z.string().min(8).max(8000),
  /** Category tag for UI grouping. */
  category: z.enum(["tech-cost", "tech-capability", "regulatory", "behaviour", "distribution", "funding"]).catch("tech-capability"),
})

export const whyNowSchema = z.object({
  // 2026-05-18 (Phase A.2b): thesis 800 → 1500. AI writes substantive
  // multi-clause thesis when 3+ enablingShifts compound — 800 chars
  // consistently overflowed.
  /** 2-3 sentence thesis: why this is the right time. */
  thesis: z.string().min(40).max(8000),

  /** 2-5 specific, dated enabling shifts. */
  enablingShifts: z.array(enablingShiftSchema).min(0).max(6),

  /** Why this WASN'T possible in 2018-2020 (counterfactual sharpens the thesis). */
  whyNotEarlier: z.string().min(20).max(8000),

  /** Why this is HARDER in 2028 (entrenchment, commoditization). Honest. */
  whyHarderLater: z.string().min(20).max(8000),

  /** Risk: this might be "now-but-already-now" — incumbents already shipping. */
  alreadyHappeningRisk: z.string().min(20).max(8000),

  /** Composite headline — strong / moderate / thin. UI surfaces this. */
  thesisStrength: z.enum(["strong", "moderate", "thin"]).catch("moderate"),
})

export type WhyNowContent = z.infer<typeof whyNowSchema>

export const whyNowDef: SectionDef = {
  key: "why-now",
  label: "Why now",
  phase: 2,
  tiers: ["full"],
  // Phase C (2026-05-18): anchor enabling-shifts to the actual problem, not
  // a generic "AI is everywhere" thesis. The shifts that matter are the ones
  // that unlock THIS specific problem.
  dependencies: ["problem-validation"],
  maxBudgetTokens: 14_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You answer VC's #1 question: WHY NOW. Be SPECIFIC and DATED.",
        "",
        "RULES:",
        "  · Each enabling shift must be SPECIFIC and DATED (quarter or year). 'AI got better' is NOT a shift. 'GPT-4 input cost dropped from $0.03 to $0.01/1k tokens in Q1 2024' IS.",
        "  · Cite a real source URL when you can. Mark [industry-knowledge] when it's general-knowledge.",
        "  · whyNotEarlier is a counterfactual — what was MISSING that's now present.",
        "  · whyHarderLater is honest — when does this become commoditised or table-stakes.",
        "  · alreadyHappeningRisk: be honest about how much of the 'now' is already taken by incumbents/competitors. If you've validated heavy competition this should reflect that.",
        "  · thesisStrength: 'strong' = 3+ dated specific shifts that compound. 'moderate' = 2 shifts but one is hand-wavy. 'thin' = mostly AI hype.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · category: tech-cost | tech-capability | regulatory | behaviour | distribution | funding.",
        "  · thesisStrength: strong | moderate | thin.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): thesis ≤800; each enablingShift.shift ≤400 / .approxDate ≤80 / .evidence ≤800 / .unlocks ≤800; whyNotEarlier/whyHarderLater/alreadyHappeningRisk each ≤600.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "Validated problem (bias the thesis around solving these specifically):",
        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "Validated competitors (if any) — informs alreadyHappeningRisk:",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        // Phase E (2026-05-24): real recent HN discussion on the topic. Use
        // posting frequency + recency as one of the "behaviour shift" signals.
        prefetchedBlock(ctx.prefetched),
        "",
        "Today's date: 2026-05.",
        "",
        "Return JSON:",
        "{",
        '  "thesis": "2-3 sentence thesis",',
        '  "enablingShifts": [',
        '    { "shift": "specific dated shift", "approxDate": "Q1 2024", "evidence": "URL or marker", "unlocks": "what this shift unlocks for this idea", "category": "tech-cost" }',
        '  ],',
        '  "whyNotEarlier": "what was missing in 2018-2020",',
        '  "whyHarderLater": "what makes this harder by 2028",',
        '  "alreadyHappeningRisk": "honest read on how much of \'now\' is already taken",',
        '  "thesisStrength": "strong | moderate | thin"',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 4,
      maxTokens: 4_500,
      temperature: 0.45,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof whyNowSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(whyNowSchema, json)
    } catch (e) {
      throw new Error(`why-now ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },

  // Phase E (2026-05-24): pull recent HN stories on the topic so the
  // "behaviour shift" signal isn't pure hallucination. Last 12 months,
  // sorted by date — the AI can read what's actually being said NOW.
  async prefetch(ctx) {
    const query = extractSearchQuery(ctx.rawInput)
    if (!query) return {}
    const oneYearAgo = Math.floor(Date.now() / 1000) - 365 * 86_400
    const hn = await searchHN(query, {
      hitsPerPage:  8,
      sort:         "recent_date",
      sinceUnixSec: oneYearAgo,
      minPoints:    20,
    })
    return { hnHits: hn.hits, query }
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

/** Format recent HN discussion as evidence the AI can cite. */
function prefetchedBlock(prefetched: Record<string, unknown>): string {
  const hnHits = (prefetched.hnHits as HNHit[] | undefined) ?? []
  const query = typeof prefetched.query === "string" ? prefetched.query : ""
  if (hnHits.length === 0) {
    return "Recent HN discussion (last 12 months): (none returned — rely on web_search for the shift signals)"
  }
  const lines = [`Recent HN discussion — pre-fetched for "${query}" (last 12 months, ≥20 points):`]
  for (const h of hnHits.slice(0, 8)) {
    lines.push(
      `  · [${h.createdAt?.slice(0, 10) ?? "?"}] ${h.title ?? "(untitled)"}  [${h.points ?? "?"} pts, ${h.numComments ?? "?"} comments]  ${h.hnUrl}`,
    )
  }
  lines.push("", "Posting frequency + recency of these are behaviour-shift evidence. Cite specific ones in enablingShifts where they support a dated shift.")
  return lines.join("\n")
}
