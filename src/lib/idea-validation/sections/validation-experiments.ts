/**
 * Phase 5.6 — Validation Experiments (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Concrete, time-bounded, success-metric'd experiments the founder runs
 * BEFORE writing meaningful code. Each experiment de-risks one or more
 * registered risks.
 *
 * This becomes "Phase 0" in the project's PhasePlan when promoted.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-5-6
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

const experimentSchema = z.object({
  name: z.string().min(4).max(8000),
  /** Hypothesis being tested — falsifiable. */
  hypothesis: z.string().min(20).max(8000),
  /** Specific method (landing page test, fake door, customer interviews, concierge MVP, etc.). */
  method: z.string().min(20).max(8000),
  /** How long to run. */
  runtimeDays: z.number().int().min(1).max(60),
  /** Approximate cost in USD (or 0 for time-only). */
  costEstimate: z.number().min(0),
  /** Observable success metric — pass/fail boundary specific. */
  successMetric: z.string().min(20).max(8000),
  /** Risks this experiment de-risks. */
  derisks: z.array(z.string().min(0).max(8000)).min(1).max(5),
  /** Cheap signal to abort early if it's clearly failing. */
  abortSignal: z.string().min(8).max(8000),
  /** What to DO based on each outcome. */
  ifPass: z.string().min(8).max(8000),
  ifFail: z.string().min(8).max(8000),
  ifUnclear: z.string().min(8).max(8000),
  /** Sequencing — week number 1-12. */
  startWeek: z.number().int().min(1).max(12),
})

export const validationExperimentsSchema = z.object({
  experiments: z.array(experimentSchema).min(0).max(10),

  /** Total runtime if run sequentially (or partially in parallel). */
  totalRuntimeWeeks: z.number().min(1).max(16),
  /** Total cost across all experiments. */
  totalCostUsd: z.number().min(0),

  // 2026-05-17 (Phase A.2): decisionTree 1000 → 2000 + takeaway 800 → 1500.
  // Validation-experiments is a Premium reasoning section — the decision
  // tree branches over 3-5 experiments × 3 outcomes (pass/fail/unclear) so
  // 1000 chars couldn't cover all branches without forcing AI to truncate.
  /** Decision tree for AFTER all experiments — what each combination of pass/fail means. */
  decisionTree: z.string().min(40).max(8000),

  /** Order of execution (experiment names in start order). */
  executionOrder: z.array(z.string().min(0).max(8000)).min(2).max(10),

  /** 2-3 sentence takeaway. */
  takeaway: z.string().min(40).max(8000),
})

export type ValidationExperimentsContent = z.infer<typeof validationExperimentsSchema>

export const validationExperimentsDef: SectionDef = {
  key: "validation-experiments",
  label: "Validation experiments",
  phase: 5,
  tiers: ["full"],
  // Reads from risk register + the entire upstream context.
  dependencies: [
    "risk-register",
    "problem-validation",
    "customer-personas",
    "willingness-to-pay",
    "distribution-channels",
  ],
  maxBudgetTokens: 16_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You design VALIDATION EXPERIMENTS the founder runs BEFORE writing meaningful code.",
        "",
        "RULES:",
        "  · 3-10 experiments. Each de-risks one or more registered risks.",
        "  · Methods are SPECIFIC: landing page A/B, concierge MVP, founder-led 10 interviews, fake-door button-click test, manually-fulfilled service, etc.",
        "  · runtimeDays + costEstimate must be REALISTIC for a solo founder (1-21 days, $0-2000 typical).",
        "  · successMetric is observable + specific: 'Conversion rate ≥ 5% on landing page with N≥500 visits' — NOT 'people seem interested'.",
        "  · ifPass/ifFail/ifUnclear are CONCRETE actions, not 'iterate'.",
        "  · executionOrder respects dependencies (e.g., run landing page test BEFORE building any product).",
        "  · decisionTree: walk through 2-3 outcome combinations and what each means for go/no-go.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · LENGTH LIMITS (enforced — overflow fails parse): each experiment.hypothesis/method ≤500/600; successMetric ≤400; ifPass/ifFail/ifUnclear each ≤400; decisionTree ≤2000; takeaway ≤1500.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Risk register (each experiment must de-risk at least one of these):",
        compressUpstream("risk-register", ctx.upstream["risk-register"]),
        "",
        "Validated personas (interviews + outreach target THESE):",
        compressUpstream("customer-personas", ctx.upstream["customer-personas"]),
        "",
        "WTP analysis (price tests grounded here):",
        compressUpstream("willingness-to-pay", ctx.upstream["willingness-to-pay"]),
        "",
        "Distribution channels (acquisition tests use the validated primary channel):",
        compressUpstream("distribution-channels", ctx.upstream["distribution-channels"]),
        "",
        "Return JSON:",
        "{",
        '  "experiments": [',
        '    { "name": "Landing page conversion test", "hypothesis": "VPs convert at >5% to email signup",',
        '      "method": "Carrd landing page + LinkedIn outbound to 200 VPs", "runtimeDays": 7, "costEstimate": 50,',
        '      "successMetric": "≥10 email signups from 200 visits = 5%+ conversion",',
        '      "derisks": ["No demand from validated persona"],',
        '      "abortSignal": "<2% conversion after 100 visits — abort + reframe value prop",',
        '      "ifPass": "Move to concierge MVP", "ifFail": "Pivot wedge or persona", "ifUnclear": "Run for 3 more days at +100 visits",',
        '      "startWeek": 1 }',
        '  ],',
        '  "totalRuntimeWeeks": 6,',
        '  "totalCostUsd": 350,',
        '  "decisionTree": "If exp1 pass + exp2 pass → build MVP. If exp1 fail → pivot persona. ...",',
        '  "executionOrder": ["exp 1 name", "exp 2 name"],',
        '  "takeaway": "narrative"',
        "}",
      ].join("\n"),

      webSearch: false,
      maxTokens: 6_500,
      temperature: 0.45,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof validationExperimentsSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(validationExperimentsSchema, json)
    } catch (e) {
      throw new Error(`validation-experiments ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_000 ? str.slice(0, 3_000) + "\n…(truncated)" : str
}
