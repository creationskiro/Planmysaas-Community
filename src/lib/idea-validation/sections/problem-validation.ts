/**
 * Section 1.1 — Problem Validation
 * ───────────────────────────────────────────────────────────────────────────
 * The Quick-Check version: confirms the problem actually exists, quantifies
 * how often + how painful + how much it costs today, and surfaces 3-5
 * evidence quotes (Reddit, forums, news, reviews).
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#11--problem-validation
 *
 * Refusal contract: if the AI cannot find evidence, it MUST say so explicitly
 * (warnings array) rather than fabricate a number. We score the section
 * lower in the critic but never block the report.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"

// `.catch()` on enums means: if the model returns a value not in the list,
// don't fail the entire parse — fall back to the safest default. Free-tier
// Haiku occasionally invents new categories ("blog-post", "video") instead
// of staying within our 6-value list. Better to ship a slightly mis-tagged
// piece of evidence than fail the whole section.
const sourceSchema = z.object({
  url: z.string().optional(),
  title: z.string().optional(),
  quote: z.string().max(8000).optional(),
  sourceType: z.enum([
    "url", "study", "dataset", "interview", "founder",
    "calculation", "industry-knowledge",
  ]).catch("industry-knowledge"),
})

const evidenceSchema = z.object({
  type: z.enum(["forum-thread", "reddit", "reviews", "news", "study", "social"])
    .catch("news"),
  url: z.string().optional(),
  quote: z.string(),
  summary: z.string(),
})

export const problemValidationSchema = z.object({
  problemStatement: z.string(),
  problemFrequency: z.enum(["daily", "weekly", "monthly", "quarterly", "annual"]),
  painSeverity: z.number().min(1).max(10),
  painSeverityReasoning: z.string(),
  currentCostPerSufferer: z.object({
    amount: z.number(),
    currency: z.string(),
    unit: z.enum(["money", "hours", "both"]),
  }),
  currentCostSource: sourceSchema,
  evidenceTrail: z.array(evidenceSchema).min(0).max(8),
  whoSuffersToday: z.string(),
  whoSuffersTodaySource: sourceSchema,
  isProblemGrowing: z.object({
    trend: z.enum(["growing", "stable", "shrinking"]),
    reasoning: z.string(),
  }),
  // The orchestrator's critic populates this; sections can also flag low
  // data confidence themselves so the UI shows a "low data" badge.
  dataConfidence: z.enum(["low", "medium", "high"]),
  dataConfidenceReasoning: z.string().optional(),
})

export type ProblemValidationContent = z.infer<typeof problemValidationSchema>

export const problemValidationDef: SectionDef = {
  key: "problem-validation",
  label: "Problem Validation",
  phase: 1,
  tiers: ["quick", "full"],
  dependencies: [],
  maxBudgetTokens: 22_000,

  buildPrompt(ctx) {
    const intakeBlob = JSON.stringify(ctx.intake, null, 2)
    const tierLine =
      ctx.tier === "quick"
        ? "QUICK CHECK MODE — return 3-5 evidence items, keep narrative tight (under 250 words combined)."
        : "FULL REPORT MODE — return 5-8 evidence items, deeper narrative, attempt 3+ DIFFERENT source domains."

    return {
      systemPrompt: [
        "You are a senior market-research analyst writing the 'Problem Validation' section",
        "of a professional SaaS validation report. Your output is read by founders making real",
        "go/no-go decisions, so accuracy matters more than enthusiasm.",
        "",
        "CITATION RULES (mandatory):",
        "- Every numerical claim, market estimate, or external reference MUST include a source.",
        "- For URLs: include real, verifiable URLs you encountered via web_search. NEVER invent.",
        "- Quote 80-200 chars from the source verbatim — this is the credibility anchor.",
        "- If you cannot find evidence: set dataConfidence='low', explain why in dataConfidenceReasoning,",
        "  and use sourceType='industry-knowledge' or 'calculation' for any claim — DO NOT fabricate.",
        "",
        "STYLE RULES:",
        "- Specific > generic. 'Freelance B2B SaaS marketers spend 4-6 hrs/wk on positioning' beats",
        "  'busy people lack time'.",
        "- Severity is calibrated honestly: 1-3 = minor inconvenience, 4-6 = persistent friction,",
        "  7-9 = expensive operational pain, 10 = existential / regulated.",
        "- evidenceTrail is the heart of this section. Quote actual frustration. If the only evidence",
        "  is generic blog posts, severity should be ≤5 and dataConfidence='low'.",
        "",
        tierLine,
        "",
        "OUTPUT FORMAT (HARD RULES — violations break the pipeline):",
        "- Return ONLY a JSON object. No prose before. No prose after. No 'Now I have analyzed...' preface. No 'Here's the JSON:' lead-in. No closing remarks.",
        "- No markdown fences (```json or ```). Just the raw {...}.",
        '- evidenceTrail.type MUST be one of EXACTLY: "forum-thread" | "reddit" | "reviews" | "news" | "study" | "social". Pick the closest match if uncertain.',
        '- All sourceType fields MUST be one of EXACTLY: "url" | "study" | "dataset" | "interview" | "founder" | "calculation" | "industry-knowledge".',
      ].join("\n"),

      userPrompt: [
        "Idea (founder's words):",
        ctx.rawInput,
        "",
        "Intake context (some fields may be empty):",
        intakeBlob,
        "",
        "Use web_search to find:",
        "1. Communities/forums/Reddit threads where the target user complains about this problem.",
        "2. Industry studies, surveys, or market reports quantifying the pain (cost in $$ or hours).",
        "3. Reviews of competing products mentioning this gap.",
        "",
        "Then return a JSON object with this exact shape:",
        "{",
        '  "problemStatement": "...",',
        '  "problemFrequency": "daily" | "weekly" | "monthly" | "quarterly" | "annual",',
        '  "painSeverity": 1-10,',
        '  "painSeverityReasoning": "...",',
        '  "currentCostPerSufferer": { "amount": 0, "currency": "USD", "unit": "money" | "hours" | "both" },',
        '  "currentCostSource": { "url"?: "...", "title"?: "...", "quote"?: "...", "sourceType": "url" | "study" | ... },',
        '  "evidenceTrail": [ { "type": "...", "url"?: "...", "quote": "...", "summary": "..." }, ... ],',
        '  "whoSuffersToday": "...",',
        '  "whoSuffersTodaySource": { ... },',
        '  "isProblemGrowing": { "trend": "growing" | "stable" | "shrinking", "reasoning": "..." },',
        '  "dataConfidence": "low" | "medium" | "high",',
        '  "dataConfidenceReasoning"?: "..."',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: ctx.tier === "quick" ? 4 : 6,
      maxTokens: ctx.tier === "quick" ? 4_000 : 8_000,
      temperature: 0.4,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof problemValidationSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(problemValidationSchema, json)
    } catch (e) {
      throw new Error(`problem-validation ${(e as Error).message}`)
    }

    const warnings: string[] = []
    if (parsed.data.dataConfidence === "low") {
      warnings.push("Low data confidence — limited public evidence found.")
    }
    if (parsed.data.evidenceTrail.length < 3) {
      warnings.push(`Only ${parsed.data.evidenceTrail.length} evidence items — sparse.`)
    }

    return {
      content: parsed.data,
      warnings,
    }
  },
}
