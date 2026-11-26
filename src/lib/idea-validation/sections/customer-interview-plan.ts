/**
 * Phase 1.5 — Customer Interview Plan (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Mom Test compliant interview script the founder can RUN AS-IS, plus
 * recruiting brief, success metrics, decision rules, and a structured
 * note-template for capturing interviews.
 *
 * Mom Test rules baked into the prompt:
 *   1. Talk about their life, not your idea.
 *   2. Ask about specifics in the past, not generics in the future.
 *   3. Talk less, listen more.
 *
 * No "would you use it?" / "would you pay?" / "do you think...?" anywhere.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-1-5
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

export const customerInterviewPlanSchema = z.object({
  /** 8-15 questions in interview order. Each is past-anchored, not hypothetical. */
  questions: z.array(z.object({
    q:        z.string().min(0).max(8000),
    /** Why this question — what signal it's surfacing. */
    purpose:  z.string().min(8).max(8000),
    /** Follow-up probes if the answer is thin or vague. */
    probes:   z.array(z.string().min(0).max(8000)).min(1).max(4),
  })).min(8).max(15),

  // 2026-05-25 — Phase A.2c tolerance: screenerQuestions max 5 → 12 +
  // sourceChannels max 6 → 10. AI often returns 6-10 questions when
  // recruiting across multiple personas.
  /** Recruiting — who, where, how many, what offer. */
  recruiting: z.object({
    targetCount:      z.number().int().min(0).max(100).default(10),
    profileBrief:     z.string().min(0).max(8000).default(""),
    sourceChannels:   z.array(z.string().min(0).max(8000)).min(0).max(10).default([]),
    incentive:        z.string().min(0).max(8000).default(""),
    screenerQuestions: z.array(z.string().min(0).max(8000)).min(0).max(12).default([]),
  }).default({ targetCount: 10, profileBrief: "", sourceChannels: [], incentive: "", screenerQuestions: [] }),

  // 2026-05-25 — Phase A.2c tolerance: max bumped 4 → 8 + min relaxed 1 → 0
  // with safe defaults. AI commonly returns 5-7 patterns when the interview
  // matrix spans multiple persona segments.
  /** Decision rules — when do you have enough signal to act? */
  decisionRules: z.object({
    /** Threshold = stat that flips you to "validated" (e.g., "≥7/10 cite the same trigger"). */
    proceedIf: z.array(z.string().min(0).max(8000)).min(0).max(10).default([]),
    /** Stop signs — patterns that should halt the build. */
    pivotIf:   z.array(z.string().min(0).max(8000)).min(0).max(8).default([]),
    killIf:    z.array(z.string().min(0).max(8000)).min(0).max(8).default([]),
  }).default({ proceedIf: [], pivotIf: [], killIf: [] }),

  /** Note-taking template — fields to capture per interview. */
  noteTemplate: z.array(z.string().min(0).max(8000)).min(5).max(15),

  /** Mom Test compliance check — flags any question that violates a rule. */
  momTestNotes: z.string().min(20).max(8000),
})

export type CustomerInterviewPlanContent = z.infer<typeof customerInterviewPlanSchema>

export const customerInterviewPlanDef: SectionDef = {
  key: "customer-interview-plan",
  label: "Customer interview plan",
  phase: 1,
  tiers: ["full"],
  dependencies: ["customer-personas", "jtbd-analysis"],
  maxBudgetTokens: 14_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You write Mom Test compliant interview scripts. STRICT enforcement.",
        "",
        "MOM TEST RULES (non-negotiable — you will be scored on adherence):",
        "  1. Talk about THEIR life, not your idea. NEVER mention the product.",
        "  2. Ask about SPECIFICS IN THE PAST, not generics in the future.",
        "     BAD:  'Would you pay $X for this?'",
        "     GOOD: 'Walk me through the last time you faced [pain]. What did you do?'",
        "  3. Talk less, listen more. Probes are for digging into vague answers.",
        "",
        "BANNED phrasing — if any question contains these, you have failed:",
        "  · 'Would you...'  · 'Do you think...'  · 'How important is...'",
        "  · 'Imagine if...' · 'On a scale of...'  · 'What features...'",
        "  · ANY mention of the product/idea/solution.",
        "",
        "RECRUITING: be SPECIFIC about who. 'VP Eng at $5-15M ARR B2B SaaS in NA/EU' — not 'engineering leader'.",
        "DECISION RULES: each must be observable and time-bounded.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · momTestNotes is your own self-check — flag any borderline question and explain why it's still acceptable.",
      ].join("\n"),

      userPrompt: [
        "Idea (DO NOT mention this in interview questions):",
        ctx.rawInput,
        "",
        "Personas to interview:",
        compressUpstream("customer-personas", ctx.upstream["customer-personas"]),
        "",
        "JTBD context (use forces + triggers to anchor questions):",
        compressUpstream("jtbd-analysis", ctx.upstream["jtbd-analysis"]),
        "",
        "Return JSON:",
        "{",
        '  "questions": [{ "q": "past-anchored question", "purpose": "what signal", "probes": ["follow-up"] }],',
        '  "recruiting": {',
        '    "targetCount": 10,',
        '    "profileBrief": "specific who",',
        '    "sourceChannels": ["where to find them"],',
        '    "incentive": "what to offer or empty",',
        '    "screenerQuestions": ["filter the right people in"]',
        '  },',
        '  "decisionRules": {',
        '    "proceedIf": ["observable signal that validates"],',
        '    "pivotIf": ["pattern that means change angle"],',
        '    "killIf": ["pattern that means stop"]',
        '  },',
        '  "noteTemplate": ["field to capture per interview"],',
        '  "momTestNotes": "self-check + flag any borderline questions"',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 5_500,
      temperature: 0.5,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof customerInterviewPlanSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(customerInterviewPlanSchema, json)
    } catch (e) {
      throw new Error(`customer-interview-plan ${(e as Error).message}`)
    }
    // Soft-check Mom Test compliance — flag obviously banned phrases.
    const warnings: string[] = []
    const banned = /(would you|do you think|how important|imagine if|on a scale of|what features)/i
    const violators = parsed.data.questions.filter((q) => banned.test(q.q)).slice(0, 3)
    if (violators.length) {
      warnings.push(`Mom Test violation: ${violators.length} questions used banned phrasing.`)
    }
    return { content: parsed.data, warnings }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}
