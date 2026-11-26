/**
 * Phase H.3 — Business Model Canvas (Full Report only)
 * ───────────────────────────────────────────────────────────────────────────
 * Osterwalder's 9-element BMC, synthesised from upstream sections:
 *   1. Customer Segments     ← from customer-personas
 *   2. Value Propositions    ← from problem-validation + jtbd-analysis
 *   3. Channels              ← from distribution-channels
 *   4. Customer Relationships ← from distribution + switching-costs
 *   5. Revenue Streams       ← from willingness-to-pay + unit-economics
 *   6. Key Resources         ← from intake + tech-stack + talent-hiring
 *   7. Key Activities        ← inferred from value props + delivery model
 *   8. Key Partners          ← from distribution + tech-stack + founder-side-legal
 *   9. Cost Structure        ← from unit-economics + talent-hiring + tech-stack
 *
 * This section's whole job is RECOMBINATION — every element should cite
 * the upstream section it lifts from. AI is acting as the synthesiser.
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import { compressUpstream } from "./upstream-digest"

const bmcElementSchema = z.object({
  /** 3-7 bullet items in this BMC box. Each is one specific concrete item,
   *  not a paragraph. */
  items:        z.array(z.string().min(0).max(8000)).min(0).max(7).default([]),
  /** Narrative gloss — 1-2 sentence read on this element. */
  narrative:    z.string().min(0).max(8000).default(""),
  /** Source-trail — which upstream sections this element lifts from. */
  source:       z.string().min(0).max(8000).default(""),
})

export const businessModelCanvasSchema = z.object({
  /** Who buys + uses. Mirrors customer-personas. */
  customerSegments:     bmcElementSchema,
  /** WHY the customer chooses you. Distillation of problem-validation + jtbd. */
  valuePropositions:    bmcElementSchema,
  /** HOW you reach the segments. Pulls from distribution-channels. */
  channels:             bmcElementSchema,
  /** Self-serve / managed / community / etc. */
  customerRelationships: bmcElementSchema,
  /** Pricing model + key revenue lines + ARPU range. */
  revenueStreams:       bmcElementSchema,
  /** People, IP, tech, distribution that make it run. */
  keyResources:         bmcElementSchema,
  /** What you DO daily/weekly to deliver value. */
  keyActivities:        bmcElementSchema,
  /** Suppliers, integrations, regulators, distribution partners. */
  keyPartners:          bmcElementSchema,
  /** Major cost lines + the biggest spend bucket. */
  costStructure:        bmcElementSchema,

  /** Composite read — 3-5 sentence narrative tying the 9 elements into
   *  a coherent story (or honestly flagging incoherence). */
  bmcNarrative:         z.string().min(40).max(8000),

  /** The biggest assumption the entire model rests on — the thing that,
   *  if wrong, collapses the rest. Founder must test this first. */
  riskyAssumption:      z.string().min(20).max(8000),
})

export type BusinessModelCanvasContent = z.infer<typeof businessModelCanvasSchema>

export const businessModelCanvasDef: SectionDef = {
  key: "business-model-canvas",
  label: "Business model canvas",
  phase: 5,
  tiers: ["full"],
  // BMC is recombination — wants every economy + delivery upstream section.
  dependencies: [
    "problem-validation",
    "customer-personas",
    "jtbd-analysis",
    "willingness-to-pay",
    "unit-economics",
    "distribution-channels",
    "switching-costs",
    "tech-stack-lockin",
    "talent-hiring",
    "founder-side-legal",
  ],
  maxBudgetTokens: 20_000,

  buildPrompt(ctx) {
    return {
      systemPrompt: [
        "You are Osterwalder building a Business Model Canvas for a real founder's idea.",
        "Your output WILL be rendered as a 9-box grid the founder pastes into a pitch deck.",
        "",
        "RULES:",
        "  · Each element gets 3-7 SPECIFIC items + a 1-2 sentence narrative gloss.",
        "  · Each element MUST source-trail to the upstream section(s) it lifts from.",
        "    (e.g. valuePropositions.source = 'problem-validation + jtbd-analysis').",
        "  · Items are concrete bullets, not paragraphs. Bad: 'Provide value to creators'.",
        "    Good: 'Quarterly TDS reclaim dashboard with auto-DTAA Form 67 generation'.",
        "  · KEY DISTINCTIONS:",
        "    - keyResources = what you OWN or HAVE (data, code, brand, team).",
        "    - keyActivities = what you DO (build features, run support, file with IT dept).",
        "    - keyPartners = who you DEPEND on (Anthropic for LLM, ICAI-listed CAs for human review).",
        "  · riskyAssumption = the SINGLE thing that, if false, kills the model. Bad:",
        "    'customers will pay'. Good: 'Creators trust AI with sensitive tax data MORE",
        "    than their existing accountant — vs. an alternative reality where trust takes 5 years.'",
        "  · bmcNarrative = 3-5 sentences tying the 9 elements into one cohesive story.",
        "    If they DON'T cohere, say so (e.g. 'low ARPU + high CAC channels — model needs",
        "    rework on revenue side').",
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "  · Single JSON object. No prose, no fences.",
        "  · LENGTH LIMITS (enforced): each items[].element ≤8000; narrative ≤8000; source ≤8000;",
        "    bmcNarrative + riskyAssumption ≤8000.",
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake (for founder/budget/timeline context):",
        JSON.stringify(ctx.intake, null, 2),
        "",
        "── Upstream sections (every BMC element should cite at least one) ──",
        "",
        "Problem validation:",        compressUpstream("problem-validation", ctx.upstream["problem-validation"]),
        "",
        "Customer personas:",         compressUpstream("customer-personas", ctx.upstream["customer-personas"]),
        "",
        "JTBD:",                       compressUpstream("jtbd-analysis", ctx.upstream["jtbd-analysis"]),
        "",
        "Willingness to pay:",        compressUpstream("willingness-to-pay", ctx.upstream["willingness-to-pay"]),
        "",
        "Unit economics:",            compressUpstream("unit-economics", ctx.upstream["unit-economics"]),
        "",
        "Distribution channels:",     compressUpstream("distribution-channels", ctx.upstream["distribution-channels"]),
        "",
        "Switching costs:",           compressUpstream("switching-costs", ctx.upstream["switching-costs"]),
        "",
        "Tech-stack lock-in:",        compressUpstream("tech-stack-lockin", ctx.upstream["tech-stack-lockin"]),
        "",
        "Talent hiring:",             compressUpstream("talent-hiring", ctx.upstream["talent-hiring"]),
        "",
        "Founder-side legal:",        compressUpstream("founder-side-legal", ctx.upstream["founder-side-legal"]),
        "",
        "Return JSON:",
        "{",
        '  "customerSegments":      { "items": ["..."], "narrative": "...", "source": "customer-personas" },',
        '  "valuePropositions":     { "items": ["..."], "narrative": "...", "source": "problem-validation + jtbd-analysis" },',
        '  "channels":              { "items": ["..."], "narrative": "...", "source": "distribution-channels" },',
        '  "customerRelationships": { "items": ["..."], "narrative": "...", "source": "distribution-channels + switching-costs" },',
        '  "revenueStreams":        { "items": ["..."], "narrative": "...", "source": "willingness-to-pay + unit-economics" },',
        '  "keyResources":          { "items": ["..."], "narrative": "...", "source": "intake + tech-stack-lockin" },',
        '  "keyActivities":         { "items": ["..."], "narrative": "...", "source": "inferred from value props + delivery" },',
        '  "keyPartners":           { "items": ["..."], "narrative": "...", "source": "distribution + tech-stack + founder-side-legal" },',
        '  "costStructure":         { "items": ["..."], "narrative": "...", "source": "unit-economics + talent-hiring + tech-stack" },',
        '  "bmcNarrative": "3-5 sentence story tying the 9 elements together",',
        '  "riskyAssumption": "the single biggest assumption the model rests on"',
        "}",
      ].join("\n"),

      // Pure recombination — no fresh data needed.
      webSearch: false,
      maxTokens: 6_500,
      temperature: 0.45,
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof businessModelCanvasSchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(businessModelCanvasSchema, json)
    } catch (e) {
      throw new Error(`business-model-canvas ${(e as Error).message}`)
    }
    return { content: parsed.data }
  },
}

function upstreamBlock(content: unknown): string {
  if (!content) return "(not available)"
  const str = JSON.stringify(content, null, 2)
  return str.length > 2_500 ? str.slice(0, 2_500) + "\n…(truncated)" : str
}
