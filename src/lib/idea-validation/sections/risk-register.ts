/**
 * Phase 5.5 — Risk Register (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Synthesises the SPECIFIC risks surfaced across all 21 prior sections
 * into one clean register: category, description, probability, impact,
 * mitigation, contingency, AND which prior section it came from.
 *
 * Used by:
 *   · Phase plan generator → Phase 0 experiment ordering
 *   · Project promotion → topRisks in validationContextJson
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-5-5
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"

const riskSchema = z.object({
  /** Concise risk title. */
  title: z.string().min(8).max(8000),
  /** Category for UI grouping. */
  category: z.enum([
    "market", "competitive", "legal", "tech", "founder", "funding",
    "go-to-market", "ops", "regulatory", "ethical", "talent",
  ]).catch("market"),
  // 2026-05-17 (Phase A.2): description/mitigation/contingency 600 → 1000.
  // Risk-register is a Premium reasoning section (Sonnet+extended thinking)
  // and each risk legitimately needs a multi-clause description.
  /** Full description — 1-2 sentences. */
  description: z.string().min(20).max(8000),
  /** Probability 0-100. */
  probability: z.number().min(0).max(100),
  /** Impact 0-100 (existential = 90+). */
  impact: z.number().min(0).max(100),
  /** Severity bucket = max-of-axes for UI sort. */
  severity: z.enum(["low", "medium", "high", "critical"]).catch("medium"),
  /** Mitigation = action that reduces probability or impact. */
  mitigation: z.string().min(20).max(8000),
  /** Contingency = what to do IF it happens anyway. */
  contingency: z.string().min(20).max(8000),
  /** Which prior section flagged this — for traceability. */
  sourceSections: z.array(z.string().min(0).max(80)).min(0).max(5),
})

export const riskRegisterSchema = z.object({
  /** All risks, sorted by severity desc. */
  risks: z.array(riskSchema).min(0).max(20),

  /** Top 3 risks the founder should obsess over THIS WEEK. */
  topThree: z.array(z.string().min(0).max(8000)).min(2).max(3),

  /** Composite risk read. */
  composite: z.enum(["manageable", "elevated", "high", "founder-defining"]).catch("elevated"),

  // 2026-05-17 (Phase A.2): takeaway 800 → 1500 — synthesizes 8-12 risks
  // into a narrative; 800 chars was too tight when calling out top + non-
  // obvious risks together.
  /** 2-3 sentence narrative summary. */
  takeaway: z.string().min(40).max(8000),
})

export type RiskRegisterContent = z.infer<typeof riskRegisterSchema>

export const riskRegisterDef: SectionDef = {
  key: "risk-register",
  label: "Risk register",
  phase: 5,
  tiers: ["full"],
  // Reads from EVERY major prior section. Orchestrator handles missing
  // upstream gracefully (deps that aren't run get null upstream values).
  dependencies: [
    "problem-validation",
    "tam-sam-som",
    "competitive-landscape",
    "legal-regulatory",
    "customer-personas",
    "founder-market-fit",
    "why-now",
    "demand-signals",
    "switching-costs",
    "willingness-to-pay",
    "unit-economics",
    "distribution-channels",
    "tech-stack-lockin",
    "talent-hiring",
  ],
  maxBudgetTokens: 18_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You are a Chief Risk Officer for a SaaS startup. Build the canonical RISK REGISTER for this idea.",
        "",
        "RULES:",
        "  · 5-20 risks. Quality > quantity. Each must be SPECIFIC.",
        "  · 'sourceSections' cites which validation section flagged this — traceability matters.",
        "  · probability + impact are 0-100, not generic 'high/medium/low'.",
        "  · severity = bucket from probability×impact (>70+70 = critical, >50+50 = high, etc.).",
        "  · mitigation = action that REDUCES probability or impact (do BEFORE risk fires).",
        "  · contingency = what to do IF risk fires (the 'plan B').",
        "  · topThree: 3 risks that, if unmitigated, kill the business. Founder works on these THIS WEEK.",
        "  · composite: 'manageable' = mostly mitigatable. 'high' = 2+ critical risks. 'founder-defining' = 1+ existential where mitigation depends on the founder personally.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · category: market | competitive | legal | tech | founder | funding | go-to-market | ops | regulatory | ethical | talent.",
        "  · severity: low | medium | high | critical.",
        "  · composite: manageable | elevated | high | founder-defining.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): each risk.title ≤220; each risk.description/mitigation/contingency ≤1000; topThree items ≤400; takeaway ≤1500.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "═══ All upstream section findings (synthesise risks from these) ═══",
        "",
        ...Object.entries(ctx.upstream).flatMap(([k, v]) => [
          `── ${k} ──`,
          upstreamBlock(v, 1500),
          "",
        ]),
        "Return JSON:",
        "{",
        '  "risks": [',
        '    { "title": "concise title", "category": "competitive", "description": "1-2 sentences",',
        '      "probability": 60, "impact": 80, "severity": "high",',
        '      "mitigation": "action", "contingency": "plan B",',
        '      "sourceSections": ["competitive-landscape", "demand-signals"] }',
        '  ],',
        '  "topThree": ["title 1", "title 2", "title 3"],',
        '  "composite": "elevated",',
        '  "takeaway": "narrative"',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 7_000,
      temperature: 0.4,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof riskRegisterSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(riskRegisterSchema, json)
    } catch (e) {
      throw new Error(`risk-register ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown, cap = 1500): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > cap ? str.slice(0, cap) + "\n…(truncated)" : str
}
