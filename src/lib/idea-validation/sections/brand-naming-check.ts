/**
 * Phase 3.3 — Brand & Naming Check (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Sanity-check the founder's intended brand name across:
 *   · Domain availability (.com, .ai, .io)
 *   · Trademark conflicts (USPTO, EUIPO, IPO India — by category class)
 *   · Social handle availability (Twitter/X, Instagram, LinkedIn, GitHub)
 *   · Naming risks (linguistic clashes, acronym conflicts)
 *
 * V1 implementation note: real whois/USPTO/namechk API integrations are
 * NOT wired yet (deferred from build plan due to scope). This generator
 * uses Claude with web_search to give STRONG ESTIMATES + URLs the founder
 * can verify in 5 minutes. Every result is marked with confidence so the
 * founder doesn't act on a false positive.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-3-3
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { searchTrademarks, type UsptoMark } from "../external-checks/uspto-trademark"

const checkSchema = z.object({
  surface: z.string().min(2).max(80),
  /** likely-clear | likely-conflict | unknown */
  status: z.enum(["likely-clear", "likely-conflict", "unknown"]).catch("unknown"),
  /** What we found (URL when possible, brief description). */
  evidence: z.string().min(0).max(8000).default(""),
  /** What the founder should DO to verify. */
  verifyAction: z.string().min(8).max(8000),
})

// Populated by `enrich()` post-parse via USPTO Open Data API. Optional so
// historical content (pre-enrichment) and offline tests still parse cleanly.
const usptoMarkSchema = z.object({
  wordMark:           z.string().nullable(),
  status:             z.string().nullable(),
  serialNumber:       z.string().nullable(),
  registrationNumber: z.string().nullable(),
  filingDate:         z.string().nullable(),
  registrationDate:   z.string().nullable(),
  owner:              z.string().nullable(),
  classes:            z.array(z.string()).default([]),
  tsdrUrl:            z.string().nullable(),
})

export const brandNamingCheckSchema = z.object({
  /** Names assessed — usually 1, but founder may pass alternates. */
  names: z.array(z.object({
    name: z.string().min(0).max(80),
    /** Domain checks across common TLDs. */
    domains: z.array(checkSchema).min(0).max(8),
    /** Trademark exposure by class. */
    trademarks: z.array(checkSchema).min(0).max(6),
    /** Social handles (X, Instagram, LinkedIn, GitHub). */
    socialHandles: z.array(checkSchema).min(0).max(8),
    // 2026-05-18 (Phase A.2b): each namingRisk 280 → 600. AI writes nuanced
    // cultural / linguistic risk explanations that overflow 280.
    /** Linguistic / cultural / acronym risks. */
    namingRisks: z.array(z.string().min(0).max(8000)).min(0).max(5),
    /** Composite. */
    overall: z.enum(["clear", "watch-out", "blocker"]).catch("watch-out"),
    /** USPTO Open Data results — populated post-parse by enrich(). */
    usptoMarks:        z.array(usptoMarkSchema).default([]),
    /** True iff at least one returned USPTO mark is currently in force. */
    usptoHasLiveMark:  z.boolean().default(false),
    /** False when the lookup itself failed. Distinguishes "we checked and
     *  found nothing" from "we could not check", which the UI must not
     *  present as the same thing. */
    usptoChecked:      z.boolean().default(false),
  })).min(1).max(4),

  // 2026-05-18 (Phase A.2b): recommendation made optional with safe default
  // — AI occasionally omits when only one name is assessed. Section ships
  // useful content (domain/TM checks) even when picker note is missing.
  /** Recommended winner if multiple names assessed. */
  recommendation: z.string().min(0).max(8000).default(""),

  /** Disclaimer about live verification. */
  disclaimer: z.string().min(20).max(8000).default(
    "These checks use AI + web search and are estimates. Verify each result with the linked authority before committing — the founder is responsible for the final naming decision.",
  ),
})

export type BrandNamingCheckContent = z.infer<typeof brandNamingCheckSchema>

export const brandNamingCheckDef: SectionDef = {
  key: "brand-naming-check",
  label: "Brand & naming check",
  phase: 3,
  tiers: ["full"],
  dependencies: [],
  maxBudgetTokens: 18_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You sanity-check a SaaS brand name across domains, trademarks, social handles, and naming risks.",
        "BE HONEST about confidence. When you don't know, say UNKNOWN — never guess 'clear'.",
        "",
        "RULES:",
        "  · Check at minimum: .com, .ai, .io domains. Add .co, .app, .dev when relevant.",
        "  · Trademark check across USPTO (US), EUIPO (EU), IPO India — by goods/services class.",
        "  · Social handles: X/Twitter, Instagram, LinkedIn, GitHub.",
        "  · For each check, provide a verifyAction the founder can do in 30s (URL + what to look for).",
        "  · Naming risks: acronym clashes, accidental meanings in major languages, sounds-like-existing brand.",
        "  · 'overall' is the founder-facing recommendation: clear | watch-out | blocker.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · status: likely-clear | likely-conflict | unknown.",
        "  · overall: clear | watch-out | blocker.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "If the founder hasn't picked a name yet, infer 1-2 likely candidates from the rawInput and the validated category context. Otherwise check the name(s) they've supplied.",
        "",
        "Return JSON:",
        "{",
        '  "names": [',
        '    {',
        '      "name": "BrandName",',
        '      "domains": [{ "surface": ".com", "status": "likely-conflict", "evidence": "URL or note", "verifyAction": "open whois.com and check" }],',
        '      "trademarks": [{ "surface": "USPTO Class 9", "status": "unknown", "evidence": "", "verifyAction": "tmsearch.uspto.gov, search BrandName" }],',
        '      "socialHandles": [{ "surface": "X / @BrandName", "status": "likely-clear", "evidence": "", "verifyAction": "twitter.com/BrandName" }],',
        '      "namingRisks": ["acronym X clashes with existing OSS project"],',
        '      "overall": "watch-out"',
        '    }',
        '  ],',
        '  "recommendation": "Founder-facing recommendation",',
        '  "disclaimer": "Standard verification disclaimer"',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 6,
      maxTokens: 6_000,
      temperature: 0.4,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof brandNamingCheckSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(brandNamingCheckSchema, json)
    } catch (e) {
      throw new Error(`brand-naming-check ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },

  // Phase E (2026-05-24): hit USPTO Open Data for each candidate name. The
  // AI-generated trademarks[] section is descriptive ("check USPTO class 9");
  // this enriches it with the actual registry result the founder needs to
  // see immediately. US-only — global remains attorney territory.
  async enrich(content) {
    const data = content as BrandNamingCheckContent
    if (!data.names || data.names.length === 0) {
      return { content: data }
    }
    // Probe each name in parallel — usually only 1-2 names, so concurrency
    // is fine. 8s per lookup gives USPTO breathing room.
    const enrichedNames = await Promise.all(data.names.map(async (n) => {
      if (!n.name || n.name.trim().length === 0) {
        return n
      }
      const result = await searchTrademarks(n.name, {
        hitsPerPage: 3,
        timeoutMs:   8_000,
      })
      // A failed lookup is NOT "no trademark found". The two were collapsed
      // into usptoHasLiveMark: false, which a founder reads as "this name is
      // clear" — the most dangerous false signal a brand check can produce.
      // Carry the failure through so the section can say it did not check.
      if (result.error) {
        return { ...n, usptoChecked: false }
      }
      const marks: UsptoMark[] = result.hits
      return {
        ...n,
        usptoChecked:     true,
        usptoMarks:       marks,
        usptoHasLiveMark: result.hasLiveMark,
      }
    }))
    const blockingNames = enrichedNames.filter((n) => n.usptoHasLiveMark)
    const unchecked = enrichedNames.filter((n) => n.usptoChecked === false)
    const warnings: string[] = []
    if (blockingNames.length > 0) {
      warnings.push(
        `Active USPTO mark found for: ${blockingNames.map((n) => n.name).join(", ")}. Verify scope (Nice class) before committing.`,
      )
    }
    if (unchecked.length > 0) {
      warnings.push(
        `The USPTO trademark lookup did not run for: ${unchecked.map((n) => n.name).join(", ")}. ` +
        `Treat these names as UNCHECKED, not as clear — search tmsearch.uspto.gov before committing to one.`,
      )
    }
    return {
      content: { ...data, names: enrichedNames },
      warnings,
    }
  },
}
