/**
 * Section 5.1 — Legal & Regulatory (Quick Check version)
 * ───────────────────────────────────────────────────────────────────────────
 * Light version: industry detector + 1-2 most-relevant rules, with the
 * mandatory "directional only, consult attorney" disclaimer. Full mega-
 * section (12 industry × 5+ jurisdictions × IP + contracts + permissions)
 * lands in Sprint 5.
 *
 * Spec: docs/idea-validation/02-SECTION-CATALOG.md#51--legal-regulatory-mega-section
 */

import { z } from "zod"
import type { SectionDef } from "./types"
import { parseAiJson } from "./parse-json"
import { tolerantParse } from "./tolerant-parse"
import {
  formatLegalRulesForPrompt,
  lookupLegalRules,
  type Industry,
  type Jurisdiction,
} from "../legal-rules"
import type { IntakeAnswers } from "../types"

// ─── Static-catalog routing (Sprint 5 follow-on) ───────────────────────────
// Lightweight industry + jurisdiction detection used to look up entries in
// the static legal-rules catalog. The Claude call still happens — we just
// give it ground truth to anchor against when applicable.

function detectIndustriesFromInput(rawInput: string, intake: IntakeAnswers): Industry[] {
  const text = `${rawInput} ${intake.targetUser?.industry ?? ""} ${intake.targetUser?.role ?? ""} ${intake.competitorWatch ?? ""}`.toLowerCase()
  const hits: Industry[] = []
  const matchers: Array<[Industry, RegExp]> = [
    ["fintech",        /\b(fintech|payment|wallet|kyc|aml|lending|loan|insur|bank|brokerage|trading|crypto exchange)\b/],
    ["health",         /\b(health|medical|patient|hipaa|clinic|pharma|therap|telehealth|ehr|emr)\b/],
    ["edu",            /\b(edu|student|school|teacher|curriculum|tutor|edtech)\b/],
    ["kids",           /\b(kid|child|minor|teen|school-age|pre-school|playground|toy|coppa)\b/],
    ["ai",             /\b(ai|llm|gpt|claude|machine learning|inference|chatbot|agent)\b/],
    ["crypto",         /\b(crypto|web3|blockchain|nft|defi|token|wallet)\b/],
    ["defense",        /\b(defen[cs]e|military|govt|government|national security|surveillance)\b/],
    ["marketplace",    /\b(marketplace|two-sided|seller|buyer|commission|gig)\b/],
    ["consumer-app",   /\b(consumer|social|video|content|creator|chat|dating|messaging)\b/],
    ["devtools",       /\b(developer|engineer|sdk|api|cli|github|ide|devops)\b/],
  ]
  for (const [ind, re] of matchers) {
    if (re.test(text)) hits.push(ind)
  }
  // Keep top 3 to avoid catalog spray on truly cross-cutting ideas.
  return hits.slice(0, 3)
}

function detectJurisdictionsFromIntake(intake: IntakeAnswers): Jurisdiction[] {
  const geo = `${intake.geography ?? ""} ${intake.geographyCustom ?? ""}`.toLowerCase()
  const out: Jurisdiction[] = []
  if (/(us|usa|united states|america|north america)/.test(geo)) out.push("US")
  if (/(eu|europe|germany|france|spain|italy|netherlands|sweden)/.test(geo)) out.push("EU")
  if (/(uk|united kingdom|britain|england)/.test(geo)) out.push("UK")
  if (/(india|bharat|in[- ])/.test(geo)) out.push("India")
  if (/(singapore|sg)/.test(geo)) out.push("Singapore")
  if (/(global|worldwide|international)/.test(geo)) {
    out.push("US", "EU", "UK") // largest SaaS regulatory regimes; India only when named
  }
  // Default to US if we couldn't detect — that's where most SaaS ideas
  // assume regulatory exposure first.
  if (out.length === 0) out.push("US")
  return Array.from(new Set(out)).slice(0, 3)
}

const sourceSchema = z.object({
  url: z.string().optional(),
  title: z.string().optional(),
  quote: z.string().max(8000).optional(),
  sourceType: z.enum([
    "url", "study", "dataset", "interview", "founder",
    "calculation", "industry-knowledge",
  ]).catch("industry-knowledge"),
})

// 2026-05-18 (Phase A.2b): risksIfIgnored and source made optional with safe
// defaults. AI sometimes omits these for less-critical regulations (e.g. a
// "filing requirement" the AI doesn't have explicit risk language for).
// Without this, a single missing field on the 4th of 5 regulations kills the
// whole legal-regulatory section. Better to ship 5 partial rules than 0.
const industryRuleSchema = z.object({
  regulation: z.string(),
  jurisdiction: z.string(),
  appliesBecause: z.string(),
  requirementsSummary: z.string(),
  complianceCostEstimate: z.string().optional(),
  complianceTimeEstimate: z.string().optional(),
  governmentPermissionsNeeded: z.array(z.object({
    permission: z.string(),
    issuingBody: z.string(),
    typicalProcessingTime: z.string().optional(),
    cost: z.string().optional(),
  })).default([]),
  risksIfIgnored: z.string().default(""),
  source: sourceSchema.optional(),
})

const privacyLawSchema = z.object({
  law: z.string(),                            // "GDPR" | "CCPA" | "DPDP Act" | ...
  jurisdiction: z.string(),
  keyRequirements: z.array(z.string()),
  cookieConsentRequired: z.boolean().optional(),
})

export const legalRegulatorySchema = z.object({
  industriesDetected: z.array(z.string()).min(0),
  jurisdictionsAnalyzed: z.array(z.string()).min(0),
  industrySpecific: z.array(industryRuleSchema).min(0).max(5),
  // 2026-05-18 (Phase A.2b): default([]) so AI can omit if it judges no
  // privacy laws materially apply. Section ships its industry rules.
  privacyDataLaws: z.array(privacyLawSchema).min(0).max(5).default([]),
  overallRiskScore: z.number().min(0).max(100),
  overallRiskLabel: z.enum(["low", "medium", "high", "critical"]),
  mustResolveBeforeLaunch: z.array(z.string()).min(0).max(8),
  /** Always required by the spec. Disclaimer string returned verbatim. */
  disclaimer: z.string(),
  /** Headline used by verdict — e.g. "Low regulatory risk — generic SaaS". */
  headlineInsight: z.string().optional(),
})

export type LegalRegulatoryContent = z.infer<typeof legalRegulatorySchema>

const STANDARD_DISCLAIMER =
  "This is directional guidance, not legal advice. Engage a licensed attorney before launch."

export const legalRegulatoryDef: SectionDef = {
  key: "legal-regulatory",
  label: "Legal & Regulatory",
  phase: 5,
  tiers: ["quick", "full"],
  // Phase C (2026-05-18): industry detector + rule lookup need the problem
  // statement to scope correctly. Generic "fintech laws" with no problem
  // context produced broad/shallow rule lists.
  dependencies: ["problem-validation"],
  maxBudgetTokens: 22_000,

  buildPrompt(ctx) {
    const tierLine =
      ctx.tier === "quick"
        ? "QUICK CHECK MODE — detect 1-2 most-relevant industries, surface 1-2 highest-impact regulations,"
          + " 1-2 privacy laws by geography. Keep narrative tight."
        : "FULL REPORT MODE — all detected industries × all relevant jurisdictions, full IP/contracts/permissions."

    // Static-catalog injection (Sprint 5 follow-on): detect industries +
    // jurisdictions from raw input + intake, look up matching catalog
    // entries, and prepend them to the user prompt. Claude's instruction
    // is to GROUND in these entries first and only invent for cells the
    // catalog is silent on. Empty catalog match → no change to prompt.
    const detectedIndustries  = detectIndustriesFromInput(ctx.rawInput, ctx.intake)
    const detectedJurisdictions = detectJurisdictionsFromIntake(ctx.intake)
    const catalogEntries = lookupLegalRules({
      industries:    detectedIndustries,
      jurisdictions: detectedJurisdictions,
    })
    const catalogBlock = formatLegalRulesForPrompt(catalogEntries)

    return {
      systemPrompt: [
        "You are a regulatory analyst writing the 'Legal & Regulatory' section of a SaaS validation report.",
        "",
        "CRITICAL RULES:",
        "1. Always end with the EXACT disclaimer:",
        `   "${STANDARD_DISCLAIMER}"`,
        "2. Cite specific regulations + URLs from web_search. NEVER invent statute numbers or",
        "   government permission programs.",
        "3. Detect industries from this list ONLY:",
        '   ["fintech", "health", "edtech", "kids-coppa", "ai-tool", "crypto", "defense",',
        '    "cannabis", "gambling", "biotech", "consumer-app", "b2b-saas-generic"]',
        "4. Detect jurisdictions from intake.geography + the user's likely customer base.",
        "5. governmentPermissionsNeeded: only include real, specific licenses (e.g., 'NBFC license',",
        "   'HIPAA covered entity registration'). NOT vague things like 'business registration'.",
        "6. risksIfIgnored: be concrete about $$$ fines or shutdown risk, not vague.",
        "7. mustResolveBeforeLaunch: 0-3 items for low-risk SaaS, 4-8 for regulated industries.",
        "",
        "RISK SCORING:",
        "- 0-25: low — generic SaaS, no special regulation",
        "- 26-50: medium — privacy laws apply (GDPR/CCPA/DPDP) but no industry-specific licensing",
        "- 51-75: high — industry-specific regulation (HIPAA, RBI, FERPA, etc.)",
        "- 76-100: critical — multiple regulators, licensing required, criminal exposure if non-compliant",
        "",
        tierLine,
        "",
        "OUTPUT FORMAT (HARD RULES):",
        "- Return ONLY a single JSON object. No prose before/after. No 'Here is...' preface.",
        "- No markdown fences. Raw {...}.",
        '- All sourceType fields MUST be one of EXACTLY: "url" | "study" | "dataset" | "interview" | "founder" | "calculation" | "industry-knowledge".',
        '- overallRiskLabel MUST be one of: "low" | "medium" | "high" | "critical".',
        '- ALL listed fields must be present (use empty arrays [] when nothing applies).',
      ].join("\n"),

      userPrompt: [
        "Idea:",
        ctx.rawInput,
        "",
        "Intake context:",
        JSON.stringify(ctx.intake, null, 2),
        "",
        ...(catalogBlock
          ? [
              catalogBlock,
              "",
              "GROUNDING DIRECTIVE: prefer the entries above over invented rules.",
              "When a regulation is in the catalog, cite it BY NAME with the catalog's source URL.",
              "Use web_search ONLY to fill gaps the catalog doesn't cover.",
              "",
            ]
          : []),
        "Use web_search to verify:",
        "1. Specific regulation names that apply to this product category in target jurisdictions.",
        "2. Government permissions/licenses required (RBI, FinCEN, FDA, FCA, etc.).",
        "3. Privacy law obligations specific to this data type (PHI, payment data, kids data).",
        "",
        "Then return JSON:",
        "{",
        '  "industriesDetected": ["..."],',
        '  "jurisdictionsAnalyzed": ["..."],',
        '  "industrySpecific": [ { "regulation": "...", "jurisdiction": "...",',
        '      "appliesBecause": "...", "requirementsSummary": "...",',
        '      "complianceCostEstimate"?: "...", "complianceTimeEstimate"?: "...",',
        '      "governmentPermissionsNeeded": [ { "permission": "...", "issuingBody": "...",',
        '         "typicalProcessingTime"?: "...", "cost"?: "..." } ],',
        '      "risksIfIgnored": "...", "source": { ... } } ],',
        '  "privacyDataLaws": [ { "law": "GDPR", "jurisdiction": "EU",',
        '      "keyRequirements": ["..."], "cookieConsentRequired": true } ],',
        '  "overallRiskScore": 0-100,',
        '  "overallRiskLabel": "low" | "medium" | "high" | "critical",',
        '  "mustResolveBeforeLaunch": ["..."],',
        `  "disclaimer": "${STANDARD_DISCLAIMER}",`,
        '  "headlineInsight"?: "..."',
        "}",
      ].join("\n"),

      webSearch: true,
      webSearchMaxUses: ctx.tier === "quick" ? 4 : 6,
      maxTokens: ctx.tier === "quick" ? 4_500 : 12_000,
      temperature: 0.2,                     // facts, not narrative
    }
  },

  parse(rawResponse) {
    const json = parseAiJson(rawResponse)
    let parsed: { data: typeof legalRegulatorySchema._output; warnings: string[] }
    try {
      parsed = tolerantParse(legalRegulatorySchema, json)
    } catch (e) {
      throw new Error(`legal-regulatory ${(e as Error).message}`)
    }

    // Force the standard disclaimer — never let the model rewrite it. This
    // protects users from a "hallucinated softer" disclaimer.
    parsed.data.disclaimer = STANDARD_DISCLAIMER

    const warnings: string[] = []
    if (parsed.data.overallRiskLabel === "critical") {
      warnings.push("CRITICAL regulatory risk — engage counsel before any work, not just before launch.")
    } else if (parsed.data.overallRiskLabel === "high") {
      warnings.push("High regulatory risk — budget time + money for compliance from day 1.")
    }
    if (parsed.data.industrySpecific.length === 0 && parsed.data.privacyDataLaws.length === 0) {
      warnings.push("No specific rules surfaced — verify the industry detection caught the right category.")
    }

    return { content: parsed.data, warnings }
  },
}

