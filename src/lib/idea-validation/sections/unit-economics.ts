/**
 * Phase 4.2 — Unit Economics (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * CAC / LTV / payback / gross margin — with the FORMULA TRAIL, not just
 * numbers. Every estimate cites the assumption it rests on. Founder can
 * tweak any input and rerun mentally without re-running the AI.
 *
 * Distinct from willingness-to-pay: WTP says "how much will they pay";
 * Unit Econ says "after costs, does this leave you a real business".
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-4-2
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

export const unitEconomicsSchema = z.object({
  /** Currency code. */
  currency: z.string().min(3).max(8).default("USD"),

  // 2026-05-17 (Phase A.2): each *Rationale 400 → 800. Unit-econ rationales
  // need to show the math chain (assumption → derivation → result) + cite
  // the benchmark — 400 chars consistently overflowed.
  /** Average revenue per customer per month. */
  arpu: z.number().min(0),
  arpuRationale: z.string().min(8).max(8000),

  /** Gross margin % — after cost of serving (hosting, support, payment fees). */
  grossMarginPct: z.number().min(0).max(100),
  grossMarginRationale: z.string().min(8).max(8000),

  /** Customer acquisition cost — fully loaded. */
  cac: z.number().min(0),
  cacRationale: z.string().min(8).max(8000),
  // 2026-05-25 — Phase A.2c: blendedCac defaulted to 0 (AI sometimes omits
  // when channel is purely projective + uncertain). Same min relaxed to 0.
  /** Channel mix that justifies the CAC. */
  cacChannelMix: z.array(z.object({
    channel: z.string().min(0).max(80),
    sharePct: z.number().min(0).max(100).default(0),
    blendedCac: z.number().min(0).default(0),
  })).min(0).max(6).default([]),

  /** Average customer lifetime in months. */
  lifetimeMonths: z.number().min(0),
  /** Monthly churn % that produces lifetime. */
  monthlyChurnPct: z.number().min(0).max(100),
  /** LTV = ARPU × lifetimeMonths × grossMarginPct/100. */
  ltv: z.number().min(0),

  /** Payback period in months — CAC / (ARPU × grossMarginPct/100). */
  paybackMonths: z.number().min(0),

  /** LTV / CAC ratio. <1 = burning money; 3 = healthy; >5 = under-investing in growth. */
  ltvOverCac: z.number().min(0),

  /** Headline verdict on unit-econ health. */
  verdict: z.enum(["healthy", "marginal", "broken"]).catch("marginal"),

  // 2026-05-17 (Phase A.2): 600 → 1200 — topLever is the prescriptive
  // recommendation that combines "what + how + expected delta".
  /** What single lever would move this from current state to healthy. */
  topLever: z.string().min(20).max(8000),

  /** Honest data-quality note. */
  confidence: z.enum(["low", "medium", "high"]).catch("low"),
  disclaimer: z.string().min(20).max(8000).default(
    "These numbers are estimates from comparable SaaS benchmarks + your validated context. Treat as a hypothesis to validate against your first 50 customers' actual data.",
  ),
})

export type UnitEconomicsContent = z.infer<typeof unitEconomicsSchema>

export const unitEconomicsDef: SectionDef = {
  key: "unit-economics",
  label: "Unit economics",
  phase: 4,
  tiers: ["full"],
  dependencies: ["willingness-to-pay", "competitive-landscape"],
  maxBudgetTokens: 12_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You estimate SaaS UNIT ECONOMICS from validated context.",
        "Show the FORMULA TRAIL — every number has a rationale.",
        "",
        "FORMULAS (use these exact relationships, no shortcuts):",
        "  · LTV          = ARPU × lifetimeMonths × (grossMarginPct / 100)",
        "  · payback      = CAC  / (ARPU × grossMarginPct / 100)",
        "  · ltvOverCac   = LTV  / CAC",
        "  · monthly churn ↔ lifetime: lifetimeMonths ≈ 1 / (monthlyChurnPct / 100)",
        "",
        "RULES:",
        "  · ARPU anchored to validated WTP optimal (use it directly when present).",
        "  · gross margin: SaaS benchmark 70-85%; lower for AI-heavy products (35-60% if heavy LLM tokens).",
        "  · CAC: blended across channel mix. Each channel has a share% + per-channel cost.",
        "  · Verdict: healthy = LTV/CAC ≥ 3 AND payback ≤ 12 months. Broken = LTV/CAC < 1 OR payback > 24 months.",
        "  · topLever: identify the SINGLE biggest lever (cut CAC by X%, raise ARPU to Y, reduce churn to Z).",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · verdict: healthy | marginal | broken.",
        "  · confidence: low | medium | high.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): arpuRationale/grossMarginRationale/cacRationale each ≤800; topLever ≤1200; disclaimer ≤400.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Validated WTP (anchor ARPU here):",
        compressUpstream("willingness-to-pay", ctx.upstream["willingness-to-pay"]),
        "",
        "Validated competitors (CAC + churn benchmarks):",
        compressUpstream("competitive-landscape", ctx.upstream["competitive-landscape"]),
        "",
        "Return JSON:",
        "{",
        '  "currency": "USD",',
        '  "arpu": 49, "arpuRationale": "from WTP optimal",',
        '  "grossMarginPct": 78, "grossMarginRationale": "SaaS benchmark less LLM costs",',
        '  "cac": 180, "cacRationale": "blended estimate",',
        '  "cacChannelMix": [{ "channel": "outbound", "sharePct": 40, "blendedCac": 220 }],',
        '  "lifetimeMonths": 18, "monthlyChurnPct": 5.5, "ltv": 690,',
        '  "paybackMonths": 4.7, "ltvOverCac": 3.8,',
        '  "verdict": "healthy",',
        '  "topLever": "single biggest lever",',
        '  "confidence": "medium",',
        '  "disclaimer": "(use default)"',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 4_000,
      temperature: 0.35,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof unitEconomicsSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(unitEconomicsSchema, json)
    } catch (e) {
      throw new Error(`unit-economics ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}
