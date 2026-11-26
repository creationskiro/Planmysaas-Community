/**
 * Phase 5.3 — Tech-Stack Lock-in Risk (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Honest assessment of vendor / framework / model / infra lock-in for the
 * stack the founder is leaning toward (or that this category demands).
 *
 * Surfaces:
 *   · which vendors create EXIT pain if pricing changes / they shut down
 *   · which framework choices are 1-way doors vs reversible
 *   · which AI model dependencies create cost risk (e.g., one provider only)
 *   · concrete escape-hatch designs (abstraction layers, multi-provider routing)
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-5-3
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"

const lockinSchema = z.object({
  /** What you depend on. */
  dependency: z.string().min(2).max(8000),
  /** Category — vendor, framework, model, infra, data, regulatory. */
  category: z.enum(["vendor", "framework", "model", "infra", "data", "regulatory"]).catch("vendor"),
  /** Severity of lock-in. */
  severity: z.enum(["low", "medium", "high", "extreme"]).catch("medium"),
  /** What concretely happens if this dependency disappears or 10x's price. */
  exitPain: z.string().min(20).max(8000),
  /** Hatch design — how to keep optionality. */
  escapeHatch: z.string().min(20).max(8000),
  /** When to invest in the hatch (do now vs wait until $1M ARR). */
  hatchTiming: z.string().min(8).max(8000),
})

// 2026-05-17 (Phase A.2): lockins array max 10 → 20 + takeaway 800 → 1500.
// Modern AI-stack apps depend on 12-18 vendors (Anthropic/OpenAI, Pinecone,
// Postgres, Auth0, Stripe, etc.) — capping at 10 forced parse failures.
export const techStackLockinSchema = z.object({
  lockins: z.array(lockinSchema).min(0).max(20),

  /** Composite lock-in load — light / moderate / heavy. */
  composite: z.enum(["light", "moderate", "heavy"]).catch("moderate"),

  // 2026-05-24 (Phase A.2c — live verify hit): made tolerant. AI sometimes
  // omits these 3 fields entirely when the lockins[] array is rich. Section
  // shipping with empty arrays is better than failing the whole section.
  /** Top 2-3 escape-hatch investments to make EARLY (cheap insurance). */
  earlyInvestments: z.array(z.string().min(0).max(8000)).min(0).max(5).default([]),

  /** Top 2-3 things you can SAFELY defer (over-engineering risk). */
  safeToDefer: z.array(z.string().min(0).max(8000)).min(0).max(5).default([]),

  /** 2-3 sentence narrative summary. */
  takeaway: z.string().min(0).max(8000).default(""),
})

export type TechStackLockinContent = z.infer<typeof techStackLockinSchema>

export const techStackLockinDef: SectionDef = {
  key: "tech-stack-lockin",
  label: "Tech-stack lock-in risk",
  phase: 5,
  tiers: ["full"],
  dependencies: [],
  maxBudgetTokens: 12_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You assess TECH-STACK LOCK-IN risk for a SaaS founder.",
        "Be SPECIFIC about vendors and the actual exit pain — not abstract.",
        "",
        "RULES:",
        "  · Cover at minimum: hosting (Vercel/Cloudflare/AWS), DB (Postgres/Neon/Supabase),",
        "    payments (Stripe/Razorpay), AI providers (Anthropic/OpenAI/etc.), auth, email,",
        "    analytics, file storage. Add others when relevant.",
        "  · severity: low = a weekend swap. medium = a sprint. high = a quarter. extreme = nontrivial chance of ending the business.",
        "  · escapeHatch: name the design (provider abstraction, dual-write, exportable backups, SQL not vendor-DSL).",
        "  · hatchTiming: 'do now' is rare. 'at $50k MRR' or 'when first enterprise contract demands SOC2' is common.",
        "  · earlyInvestments: 2-3 cheap-now decisions (e.g., 'keep auth abstracted from start — cost: 2 days now, weeks later').",
        "  · safeToDefer: things founders over-engineer (multi-cloud, custom DB, model abstraction layer for an MVP).",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · category: vendor | framework | model | infra | data | regulatory.",
        "  · severity: low | medium | high | extreme.",
        "  · composite: light | moderate | heavy.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): lockins array max 20 items, each .exitPain/.escapeHatch ≤500 / .hatchTiming ≤280; earlyInvestments/safeToDefer items ≤400; takeaway ≤1500.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake (tech preferences if any):",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "Return JSON:",
        "{",
        '  "lockins": [',
        '    { "dependency": "Anthropic Claude API", "category": "model", "severity": "high",',
        '      "exitPain": "...", "escapeHatch": "router abstraction, fallback to OpenAI", "hatchTiming": "do now — 1 day cost" }',
        '  ],',
        '  "composite": "moderate",',
        '  "earlyInvestments": ["specific cheap-now decision"],',
        '  "safeToDefer": ["thing founders over-engineer"],',
        '  "takeaway": "narrative summary"',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 4_500,
      temperature: 0.45,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof techStackLockinSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(techStackLockinSchema, json)
    } catch (e) {
      throw new Error(`tech-stack-lockin ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}
