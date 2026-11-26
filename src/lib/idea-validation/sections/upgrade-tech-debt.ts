/**
 * Upgrade Section U.3 — Tech Debt + Maintenance Risk
 * ───────────────────────────────────────────────────────────────────────────
 * Reads U.1 snapshot's tech-stack + surface area and flags engineering /
 * UX / scale / security risks that would block, slow, or contaminate a v2.
 *
 * Spec: docs/idea-validation/11-UPGRADE-WORKFLOW.md §U.3
 *
 * This section deliberately avoids fabricating CVE counts or vendor-specific
 * deprecation timelines without web_search backing. Honest "unknown" beats
 * confident wrong.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"

const debtItemSchema = z.object({
  area: z.enum([
    "framework-age", "dependency-rot", "architecture",
    "performance", "scale", "security", "compliance",
    "ux-pattern", "ops-tooling", "test-coverage", "data-model",
  ]).catch("architecture"),
  severity: z.enum(["low", "medium", "high", "critical"]),
  description: z.string(),
  v2Blocker: z.boolean(),
  remediationEffortDays: z.number().min(0).max(365),
  evidence: z.string(),
})

export const upgradeTechDebtSchema = z.object({
  debtSummary: z.string().min(40).max(8000),
  overallHealth: z.enum(["green", "yellow", "orange", "red"]),
  debtItems: z.array(debtItemSchema).min(0).max(15),
  v2Blockers: z.array(z.string()).min(0).max(8),
  maintenanceBurden: z.object({
    estimateHoursPerMonth: z.number().min(0).max(2000),
    reasoning: z.string(),
  }),
  rewriteVsRefactorRecommendation: z.enum([
    "refactor-in-place",
    "incremental-strangler",
    "parallel-rewrite",
    "full-rewrite-required",
    "no-tech-changes-needed",
  ]),
  rewriteReasoning: z.string(),
  dataConfidence: z.enum(["low", "medium", "high"]),
  dataConfidenceReasoning: z.string().optional(),
})

export type UpgradeTechDebtContent = z.infer<typeof upgradeTechDebtSchema>

export const upgradeTechDebtDef: SectionDef = {
  key: "upgrade-tech-debt",
  label: "Tech Debt & Maintenance Risk",
  phase: 3,
  tiers: ["upgrade-quick"],
  dependencies: ["upgrade-snapshot"],
  maxBudgetTokens: 18_000,

  buildPrompt(ctx) {
    const u = ctx.upgradeIntake
    const snapshot = ctx.upstream["upgrade-snapshot"]
    return {
      systemPrompt: [
        "You are a senior staff engineer auditing the existing tech stack of a product the founder wants to upgrade.",
        "Your job: name the debt honestly, weight v2-blocking concerns above cosmetic ones, and recommend the right transition strategy.",
        "",
        "SEVERITY CALIBRATION:",
        "- low: rough edges, technical preference disagreements; won't slow v2.",
        "- medium: meaningful drag — adds days to v2 work but no architectural change required.",
        "- high: substantial cost — adds weeks, may force partial rewrite of a subsystem.",
        "- critical: a v2 in the founder's stated direction is impossible without resolving this first.",
        "",
        "V2-BLOCKER MARKING:",
        "- Mark v2Blocker=true ONLY when the item would directly stop the founder from delivering their v2 goal.",
        "- Vague 'modernization' wants don't count. 'Mongo can't model the relational graph this v2 needs' counts.",
        "",
        "REWRITE TAXONOMY:",
        "- refactor-in-place: small targeted fixes, no architecture change.",
        "- incremental-strangler: stand up new system module-by-module behind a proxy. Months, not years.",
        "- parallel-rewrite: new system alongside old, migrate users in waves. Riskier than strangler.",
        "- full-rewrite-required: tech-stack so wrong for v2 goal that incremental paths don't work.",
        "- no-tech-changes-needed: v2 is product-side only; engineering is fine as-is.",
        "",
        "EVIDENCE:",
        "- Each debt item needs an evidence string: which snapshot tech-stack entry triggered it, or which user-pattern hint.",
        "- If snapshot is sparse, set dataConfidence='low' and stay narrative — DO NOT invent dependency versions.",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "- Return ONLY a JSON object. No prose before/after. Raw {...}.",
        '- overallHealth MUST be one of: "green" | "yellow" | "orange" | "red".',
        '- rewriteVsRefactorRecommendation MUST be one of the 5 listed values exactly.',
      ].join("\n"),

      userPrompt: [
        "Product snapshot (from U.1):",
        compactUpstream(snapshot),
        "",
        "Founder's v2 goal (some debts only matter for this goal):",
        u?.upgradeGoal ?? "(not provided)",
        "",
        "Things the founder wants to KEEP (constrains 'rip it out' recommendations):",
        u?.mustKeep ?? "(none specified)",
        "",
        "Things the founder explicitly wants to CHANGE:",
        u?.mustChange ?? "(none specified)",
        "",
        "Budget + timeline hints (anchor effort estimates against these):",
        `budget: ${u?.budget ?? "n/a"} · timeline: ${u?.timeline ?? "n/a"}`,
        // 2026-05-30: scan facts injected by orchestrator-v3 — anchored
        // evidence about the actual stack (framework, prisma models,
        // commit cadence, dep counts). Use these as ground truth when
        // identifying debt items + assessing rewrite vs refactor.
        u?.scanFactsPrompt ?? "",
        "",
        "Use web_search sparingly — only to confirm:",
        "1. Whether a flagged framework version is end-of-life (date + source).",
        "2. Whether a flagged dependency has a known critical CVE in the last 12 months.",
        "Do NOT search for generic 'best practices' content.",
        "",
        "Return JSON with this exact shape:",
        "{",
        '  "debtSummary": "...",',
        '  "overallHealth": "green|yellow|orange|red",',
        '  "debtItems": [ { "area": "framework-age|dependency-rot|architecture|performance|scale|security|compliance|ux-pattern|ops-tooling|test-coverage|data-model", "severity": "low|medium|high|critical", "description": "...", "v2Blocker": true|false, "remediationEffortDays": 0-365, "evidence": "..." } ],',
        '  "v2Blockers": ["short one-liner", ...],',
        '  "maintenanceBurden": { "estimateHoursPerMonth": 0-2000, "reasoning": "..." },',
        '  "rewriteVsRefactorRecommendation": "refactor-in-place|incremental-strangler|parallel-rewrite|full-rewrite-required|no-tech-changes-needed",',
        '  "rewriteReasoning": "...",',
        '  "dataConfidence": "low|medium|high",',
        '  "dataConfidenceReasoning"?: "..."',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 3,
      maxTokens: 5_000,
      temperature: 0.35,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof upgradeTechDebtSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(upgradeTechDebtSchema, json)
    } catch (e) {
      throw new Error(`upgrade-tech-debt ${(e as Error).message}`)
    }
    const warnings: string[] = []
    if (parsed.data.dataConfidence === "low") {
      warnings.push("Low confidence — limited stack evidence to audit against.")
    }
    const criticals = parsed.data.debtItems.filter((d) => d.severity === "critical").length
    if (criticals >= 3) {
      warnings.push(`${criticals} critical debt items — surface prominently in verdict.`)
    }
    return { content: parsed.data, warnings }
  },
}

function compactUpstream(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 4_000 ? str.slice(0, 4_000) + "\n…(truncated)" : str
}
