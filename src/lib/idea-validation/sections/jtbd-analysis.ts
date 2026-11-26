/**
 * Phase 1.3 — Jobs-to-be-Done analysis (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Strict JTBD format: job statement + 4-forces (push, pull, anxiety, habit)
 * + the trigger event. Plus a Switch-interview script the founder can
 * actually use without modification.
 *
 * The 4 forces frame is from Bob Moesta — under-represented in most
 * "AI personas" tools, which is why ours stand out.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-1-3
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

// 2026-05-17 (Phase A.2): every prose field in this section was overflowing
// its cap. JTBD analysis is a Premium reasoning section (Sonnet + extended
// thinking) — caps doubled to absorb genuine depth. Specific overflow
// reports: switchInterview.recruitingBrief (>800), productImplication (>600).
const jobSchema = z.object({
  /** Full JTBD statement: "When [situation], I want to [motivation], so I can [outcome]." */
  statement: z.string().min(20).max(8000),
  /** 1-2 sentence on the firing context (when this job gets pulled off the shelf). */
  context:   z.string().min(10).max(8000),
  /** 4-forces breakdown — Bob Moesta's frame. */
  forces:    z.object({
    push:    z.string().min(8).max(8000),  // pain pushing them OUT of current state
    pull:    z.string().min(8).max(8000),  // attraction PULLING them to your solution
    anxiety: z.string().min(8).max(8000),  // fear of switching (FUD)
    habit:   z.string().min(8).max(8000),  // inertia of current state
  }),
  /** First-time vs habitual usage shape. */
  shape:     z.enum(["episodic", "habitual", "background"]).catch("episodic"),
  /** Triggering event that makes them GO (not "want to go"). */
  triggerEvent: z.string().min(8).max(8000),
})

const switchInterviewSchema = z.object({
  /** 8-12 question Switch-interview script (Re Wired Group format). */
  questions: z.array(z.string().min(0).max(8000)).min(6).max(15),
  /** Recruiting brief — who to interview + how to find them. */
  recruitingBrief: z.string().min(40).max(8000),
  /** Red-flag answers that mean this prospect is NOT a fit. */
  disqualifiers: z.array(z.string().min(0).max(8000)).min(2).max(6),
})

export const jtbdAnalysisSchema = z.object({
  jobs: z.array(jobSchema).min(0).max(4),
  switchInterview: switchInterviewSchema,
  /** Top force shaping adoption — push, pull, anxiety, or habit. */
  dominantForce: z.enum(["push", "pull", "anxiety", "habit"]).catch("push"),
  /** Implication: if dominant=anxiety, you need trust assets; if habit, need behaviour-change wedge; etc. */
  productImplication: z.string().min(20).max(8000),
})

export type JtbdAnalysisContent = z.infer<typeof jtbdAnalysisSchema>

export const jtbdAnalysisDef: SectionDef = {
  key: "jtbd-analysis",
  label: "Jobs to be done",
  phase: 1,
  tiers: ["full"],
  dependencies: ["problem-validation", "customer-personas"],
  maxBudgetTokens: 14_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You apply the Bob Moesta / Clayton Christensen JTBD frame STRICTLY.",
        "No marketing personas. No 'pain points list'. The 4-forces analysis is non-negotiable.",
        "",
        "RULES:",
        "  · Each job statement uses the exact form: 'When <situation>, I want to <motivation>, so I can <outcome>.'",
        "  · Forces (push/pull/anxiety/habit) describe the TRADE buyers make when adopting. NOT product features.",
        "  · Trigger event is a specific moment, not a description ('after the third missed deadline', not 'when productivity is low').",
        "  · Switch-interview script: open-ended, time-anchored questions that surface the BUYING STORY (not opinions).",
        "  · Disqualifiers: specific statements they'd give that mean they're NOT a fit (e.g., 'I'd rather hire someone' = not a SaaS buyer).",
        "  · One dominantForce + the product implication that follows from it.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · 'shape' must be one of: episodic | habitual | background.",
        "  · 'dominantForce' must be one of: push | pull | anxiety | habit.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): each job.statement/context/triggerEvent ≤800; each force ≤800; switchInterview.recruitingBrief ≤1500; switchInterview.questions items ≤600; disqualifiers items ≤400; productImplication ≤1200.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Validated problems:",
        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "Validated personas (use these — don't invent new ones):",
        compressUpstream("customer-personas", ctx.upstream["customer-personas"]),
        "",
        "Return JSON:",
        "{",
        '  "jobs": [',
        '    {',
        '      "statement": "When X, I want to Y, so I can Z.",',
        '      "context": "1-2 sentence firing context",',
        '      "forces": { "push": "...", "pull": "...", "anxiety": "...", "habit": "..." },',
        '      "shape": "episodic | habitual | background",',
        '      "triggerEvent": "specific moment that triggers the buy"',
        '    }',
        '  ],',
        '  "switchInterview": {',
        '    "questions": ["open-ended, time-anchored questions (each ≤600 chars)"],',
        '    "recruitingBrief": "who to interview + how to find them (≤1500 chars)",',
        '    "disqualifiers": ["specific statements that mean not-a-fit (each ≤400)"]',
        '  },',
        '  "dominantForce": "push | pull | anxiety | habit",',
        '  "productImplication": "what the dominant force means for product/GTM (≤1200 chars)"',
        "}",
      ].join("\n"),

      webSearch: false,  // pure synthesis from upstream
      maxTokens: 4_500,
      temperature: 0.5,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof jtbdAnalysisSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(jtbdAnalysisSchema, json)
    } catch (e) {
      throw new Error(`jtbd-analysis ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}
