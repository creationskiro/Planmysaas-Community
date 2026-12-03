/**
 * Phase 5.2 — Founder-Side Legal (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Founder-facing legal setup that the existing legal-regulatory section
 * (which is product-facing) doesn't cover:
 *   · Incorporation jurisdiction recommendation (DE C-Corp / LLP / Pvt Ltd / etc.)
 *   · IP assignment, vesting, cap table guidance
 *   · Insurance needs by stage (E&O, cyber, GL, D&O)
 *   · Tax setup (state nexus, VAT/GST registration thresholds)
 *   · Lawyer-finder pointers per jurisdiction
 *
 * Always ends with the standard "directional, consult an attorney" disclaimer.
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-5-2
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

export const founderSideLegalSchema = z.object({
  /** Recommended incorporation jurisdiction with rationale. */
  incorporation: z.object({
    recommended: z.string().min(2).max(8000),  // e.g. "Delaware C-Corp"
    alternates: z.array(z.string().min(0).max(8000)).min(0).max(3),
    rationale: z.string().min(20).max(8000),
    /** Common cost range for setup. */
    setupCost: z.string().min(2).max(8000),
    /** Typical timeline. */
    timeline: z.string().min(2).max(8000),
  }),

  // 2026-05-17 (Phase A.2): array max 8 → 15. AI consistently emits 10-12
  // IP/agreement items (IP-assignment, co-founder agreement, advisor
  // agreements, MNDA, contractor IP-assignment, ESOP grant agreements,
  // privacy policy, ToS, etc.) — capping at 8 forced parse failure.
  /** IP assignment + founder agreements. */
  ipAndAgreements: z.array(z.object({
    item: z.string().min(0).max(8000),
    why: z.string().min(8).max(8000),
    when: z.string().min(8).max(8000),  // when in journey to do it
  })).min(3).max(15),

  // 2026-05-17 (Phase A.2): each capTable field 600 → 1200. These are
  // multi-paragraph explanations covering structure + math + edge cases
  // (e.g. "4yr vest, 1yr cliff, double-trigger acceleration on change of
  // control, ..." overflows 600 fast).
  // 2026-05-24 (Phase A.2c — live verify hit): made tolerant. AI omitted
  // capTable / insurance / taxSetup entirely when industry-specific entity
  // guidance dominated the output. Sections ship empty defaults rather than
  // failing the whole pipeline.
  /** Vesting + cap table guidance. */
  capTable: z.object({
    coFounderVesting: z.string().min(0).max(8000).default(""),
    optionPool:       z.string().min(0).max(8000).default(""),
    earlyHires:       z.string().min(0).max(8000).default(""),
  }).default({ coFounderVesting: "", optionPool: "", earlyHires: "" }),

  /** Insurance needs by stage. */
  insurance: z.array(z.object({
    type: z.string().min(0).max(8000),  // E&O, cyber, GL, D&O
    needWhen: z.string().min(0).max(8000),
    estCost: z.string().min(0).max(8000),
  })).min(0).max(6).default([]),

  /** Tax + compliance setup. */
  taxSetup: z.array(z.object({
    item: z.string().min(0).max(8000),
    rationale: z.string().min(0).max(8000),
    threshold: z.string().min(0).max(8000).default(""),
  })).min(0).max(6).default([]),

  // 2026-05-25 — same Phase A.2c tolerance treatment as capTable/insurance/
  // taxSetup. AI sometimes omits legalPartners when industry-specific entity
  // guidance dominates the output.
  /** Lawyer-finder pointers (per jurisdiction). */
  legalPartners: z.array(z.object({
    jurisdiction: z.string().min(0).max(80),
    suggestion: z.string().min(0).max(8000),
  })).min(0).max(4).default([]),

  /** Mandatory disclaimer. */
  disclaimer: z.string().min(40).max(8000).default(
    "All guidance here is directional and based on common founder setups in the inferred jurisdiction(s). Laws change; your specific situation has nuances no AI can know. Consult a startup attorney before incorporating, signing co-founder agreements, or making cap-table decisions.",
  ),
})

export type FounderSideLegalContent = z.infer<typeof founderSideLegalSchema>

export const founderSideLegalDef: SectionDef = {
  key: "founder-side-legal",
  label: "Founder-side legal",
  phase: 5,
  tiers: ["full"],
  // Reads from intake (geography, founder context) + legal-regulatory (industry).
  dependencies: ["legal-regulatory"],
  maxBudgetTokens: 14_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You give startup founders practical legal setup guidance — incorporation, IP, cap table, insurance, tax.",
        "ALWAYS frame as DIRECTIONAL and END WITH THE LAWYER DISCLAIMER.",
        "",
        "RULES:",
        "  · Recommend incorporation jurisdiction based on FOUNDER GEOGRAPHY + TARGET MARKET (e.g. non-US founder + US enterprise target → Delaware C-Corp; UK founder + UK SMB → UK Ltd; India founder + India SMB → Pvt Ltd India).",
        "  · IP & agreements: list IP assignment, NDA, advisor agreement, founder vesting, etc. with WHEN each becomes urgent.",
        "  · Cap table: founder vesting (4-year, 1-year cliff), option pool size (10-15% pre-seed standard), early-hire equity ranges.",
        "  · Insurance: E&O essential at first paid customer; cyber when handling sensitive data; D&O when board forms.",
        "  · Tax: state nexus (US), GST registration thresholds (India), VAT (EU) — flag the thresholds.",
        "  · Lawyer-finder: cite real options (Clerky for DE C-Corp, Stripe Atlas, Vakil Search for India, etc.).",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · Disclaimer is mandatory and must be present.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): incorporation.rationale ≤800; ipAndAgreements array max 15 items, each .why ≤600 / .when ≤280; capTable.{coFounderVesting,optionPool,earlyHires} each ≤1200; insurance.needWhen ≤280; taxSetup.rationale ≤400; legalPartners.suggestion ≤600.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Founder geography + intake:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "Validated legal/regulatory context (industry detection from this):",
        compressUpstream("legal-regulatory", ctx.upstream["legal-regulatory"]),
        "",
        "Return JSON:",
        "{",
        '  "incorporation": { "recommended": "DE C-Corp", "alternates": ["LLC"], "rationale": "...", "setupCost": "$500-1500", "timeline": "1-3 weeks" },',
        '  "ipAndAgreements": [{ "item": "Founder IP assignment", "why": "why", "when": "before any code is written" }],',
        '  "capTable": { "coFounderVesting": "...", "optionPool": "...", "earlyHires": "..." },',
        '  "insurance": [{ "type": "E&O", "needWhen": "first paid customer", "estCost": "$1500-4000/yr" }],',
        '  "taxSetup": [{ "item": "Sales tax nexus", "rationale": "...", "threshold": "$100k or 200 transactions per state" }],',
        '  "legalPartners": [{ "jurisdiction": "US-DE", "suggestion": "Clerky, Stripe Atlas" }],',
        '  "disclaimer": "(use default)"',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 5_000,
      temperature: 0.4,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof founderSideLegalSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(founderSideLegalSchema, json)
    } catch (e) {
      throw new Error(`founder-side-legal ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}
