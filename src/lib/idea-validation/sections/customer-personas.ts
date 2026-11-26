/**
 * Phase 1.2 — Customer Personas (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * 2-3 detailed personas with EVIDENCE — not template-stuffed marketing
 * personas. Each persona shows: their JTBD context, current workaround,
 * triggers that make them buy NOW, and an evidence trail (URL or
 * "[founder-supplied]") for every non-obvious claim.
 *
 * Why this matters for downstream:
 *   • Build-defaults uses persona names to suggest project shape
 *   • Architecture infers user roles from persona archetypes
 *   • Outreach targets the validated personas first
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#-1-2
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

// 2026-05-18 (Phase A.2b): caps doubled where AI overflowed (role 160 → 400
// because AI writes descriptive "role" like "Indian YouTube creator earning
// ₹40L/yr across 3 platforms" instead of a 2-word title). buyingTriggers
// and channels made tolerant (.min 1 → 0, .default []) — AI sometimes omits
// these on personas where context is thin. Better to ship 8/9 fields than
// fail the whole persona.
const personaSchema = z.object({
  name:               z.string().min(2).max(80),
  /** Job title or role label. */
  role:               z.string().min(2).max(8000),
  /** 2-4 sentence "who they are at a glance" snapshot. */
  snapshot:           z.string().min(40).max(8000),
  /** Pain points — specific, not generic. Each cites evidence. */
  painPoints:         z.array(z.object({
    pain:     z.string().min(0).max(8000),
    evidence: z.string().min(0).max(8000).default(""),
    severity: z.enum(["low", "medium", "high", "critical"]).catch("medium"),
  })).min(1).max(6),
  /** Jobs-to-be-done in their own voice. */
  jobsToBeDone:       z.array(z.string().min(0).max(8000)).min(0).max(5).default([]),
  /** What they currently use to address the pain (the workaround we displace). */
  currentWorkaround:  z.string().min(8).max(8000),
  /** Trigger events that make them BUY NOW (not just want). */
  buyingTriggers:     z.array(z.string().min(0).max(8000)).min(0).max(4).default([]),
  /** Where they hang out (channels for outreach). */
  channels:           z.array(z.string().min(0).max(8000)).min(0).max(5).default([]),
  /** Anti-persona: who looks like them but is NOT a fit (and why). */
  antiPersona:        z.string().nullable().default(null),
})

export const customerPersonasSchema = z.object({
  personas: z.array(personaSchema).min(0).max(3),
  /** Cross-cutting note on persona prioritization for MVP. */
  primaryPersona: z.string().min(2).max(8000),
  /** Why this primary persona first, not the others. */
  primaryRationale: z.string().min(20).max(8000),
})

export type CustomerPersonasContent = z.infer<typeof customerPersonasSchema>

export const customerPersonasDef: SectionDef = {
  key: "customer-personas",
  label: "Customer personas",
  phase: 1,
  tiers: ["full"],
  // Reads problem-validation so personas are grounded in the validated pains.
  dependencies: ["problem-validation"],
  maxBudgetTokens: 18_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You are a Senior Product Researcher who has interviewed 1000+ B2B and B2C buyers.",
        "Your personas are LEGENDARY because they're SPECIFIC and EVIDENCED, not template-stuffed.",
        "",
        "RULES:",
        "  · 2-3 personas (no more — focus, not breadth).",
        "  · Every persona must be a REAL ARCHETYPE, not a category. Bad: 'Marketing Manager'.",
        "    Good: 'VP Marketing at $5-15M ARR B2B SaaS, cuts headcount before tools, attends SaaStr every year'.",
        "  · Pain points need EVIDENCE — quote a public source URL when you can; mark",
        "    [founder-supplied] or [industry-knowledge] when you can't.",
        "  · Buying triggers = SPECIFIC events that flip want→buy (not 'when they realize they need it').",
        "    Good: 'after their CFO denies a hiring req for the 2nd time'.",
        "  · Anti-persona: who looks like them but ISN'T a fit. Helps founder say no.",
        "  · Designate ONE primaryPersona and explain why FIRST (not all 3 equally).",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object only. No prose, no fences.",
        "  · severity must be one of: low | medium | high | critical.",
        "  · 2-3 personas total, no more.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake answers:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "Validated problems (build personas around the people who feel these):",
        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "Return JSON:",
        "{",
        '  "personas": [',
        '    {',
        '      "name": "Specific archetype name",',
        '      "role": "Job title with company shape",',
        '      "snapshot": "2-4 sentence who-they-are",',
        '      "painPoints": [{ "pain": "specific pain", "evidence": "URL or [founder-supplied]", "severity": "high" }],',
        '      "jobsToBeDone": ["JTBD in their voice"],',
        '      "currentWorkaround": "What they use today",',
        '      "buyingTriggers": ["Specific event that flips want to buy"],',
        '      "channels": ["where they hang out"],',
        '      "antiPersona": "Who looks like them but isn\'t a fit, and why"',
        '    }',
        '  ],',
        '  "primaryPersona": "name of the persona to target first",',
        '  "primaryRationale": "Why this persona first — cite a specific finding"',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: 3,
      maxTokens: 5_000,
      temperature: 0.55,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse) as Record<string, unknown> | null
    // The model sometimes lists the personas and forgets to name the primary
    // one (prod 09-19). It writes them in priority order, so the first is the
    // primary; a missing rationale is still flagged by tolerantParse.
    if (json && typeof json === "object" && !json.primaryPersona && Array.isArray(json.personas)) {
      const first = json.personas[0] as { name?: unknown } | undefined
      if (typeof first?.name === "string" && first.name.trim().length >= 2) json.primaryPersona = first.name
    }
    let parsed: { data: typeof customerPersonasSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(customerPersonasSchema, json)
    } catch (e) {
      throw new Error(`customer-personas ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 3_500 ? str.slice(0, 3_500) + "\n…(truncated)" : str
}
