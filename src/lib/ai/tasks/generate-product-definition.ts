/**
 * generate-product-definition.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * STEP 1 OF THE GENERATION PIPELINE
 *
 * Transforms a raw product idea + research intelligence into a complete,
 * structured product definition that powers every downstream artifact.
 * This is the foundation — everything from architecture to prompt packs
 * inherits from this output.
 *
 * It is also the plan's SCOPE AUTHORITY (src/lib/blueprint/spine.ts). It
 * always describes the COMPLETE product (owner rule, 2026-10-02 — even when the
 * founder asked for an MVP): the core modules ship first (the MVP release), the
 * advanced modules are the rest of the product, planned in full and built in
 * later releases,
 * and its roles and pricing tiers are the only roles and plans any later stage
 * may use. It used to be told "at least 8-10 core modules", "3-5 user roles",
 * "2-3 admin roles" — quotas that turned every founder wishlist into a full
 * platform, which the validation-aware architecture then narrowed again, so
 * the two disagreed and every stage after picked a side.
 *
 * Expert Role: Senior SaaS Product Architect at a premium product consultancy
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { generate, safeParseJSON } from "../router"
import { buildProjectContext, buildSystemPrompt, buildResearchContext, type GroundingBlocks } from "../build-project-context"
import { critiqueAndRefine } from "./critique-refine"
import type { ResearchContext } from "../build-project-context"
import { MODELS } from "@/lib/ai/models"
import { BASELINE_MODULES, ensurePlatformBaseline } from "@/lib/blueprint/baseline"
import { checkProductDefinition, toRefineIssues } from "@/lib/blueprint/consistency"

export interface ProductDefinitionOutput {
  vision: string
  missionStatement: string
  valueProposition: string
  /** Customer realm. */
  userRoles: {
    name: string
    description: string
    primaryGoals: string[]
    keyActions: string[]
    /** "resource:action" grants — the role's row of the permission matrix. */
    permissions?: string[]
  }[]
  /** Staff realm (separate login, separate accounts) — never empty; see lib/blueprint/baseline.ts. */
  adminRoles: {
    name: string
    description: string
    capabilities: string[]
    permissions?: string[]
  }[]
  coreModules: {
    name: string
    description: string
    primaryActor: string
    keyOutputs: string[]
  }[]
  /** The rest of the COMPLETE product — planned in full, built after the MVP. */
  advancedModules: {
    name: string
    description: string
    rationale: string
    /** 2 = first release after the MVP, 3 = the one after, … */
    release?: number
  }[]
  successMetrics: {
    metric: string
    target: string
    rationale: string
  }[]
  nonGoals: string[]
  differentiators: string[]
  monetizationNotes: string
  /** Canonical plan list — names every later stage must use verbatim. */
  pricingTiers: {
    name: string
    price: string
    billing: string
    forWho: string
    includes: string[]
    limits: string[]
  }[]
  scalabilityNotes: string
  /** Every feature the founder listed → the module (core or advanced) that
   *  implements it. Checked: nothing requested may be dropped. */
  featureCoverage?: { requested: string; module: string }[]
  suggestedPremiumModules: string[]
  completenessScore: number
}

export async function generateProductDefinition(
  idea: {
    name: string
    category: string
    projectType: string
    problemStatement: string
    targetAudience: string
    businessModel?: string
    keyFeatures?: string[]
    advancedFeatures?: string[]
    targetPlatform?: string[]
    techPrefs?: string
    designDirection?: string
    constraints?: string
    notes?: string
    /** ProjectIdea.founderRules / antiGoals / userRoles — the founder's own
     *  decisions. They outrank research, validation and every default here. */
    founderRules?: string
    antiGoals?: string
    founderRoles?: string
  },
  research?: ResearchContext,
  /** Optional retrieval grounding from the Nova v3 pipeline. */
  grounding?: GroundingBlocks,
  /** Validation-findings briefing (Sprint 7 handoff). When present, the
   *  PRICING TIERS + monetizationNotes anchor to validated WTP optimal
   *  price + range, and the value proposition cites validated TAM/SAM. */
  validationContextPromptBlock?: string | null,
): Promise<ProductDefinitionOutput> {
  const context = buildProjectContext({
    name: idea.name,
    category: idea.category,
    projectType: idea.projectType,
    problem: idea.problemStatement,
    audience: idea.targetAudience,
    businessModel: idea.businessModel,
    techPrefs: idea.techPrefs,
    designDirection: idea.designDirection,
    constraints: idea.constraints,
    notes: idea.notes,
    keyFeatures: idea.keyFeatures,
    advancedFeatures: idea.advancedFeatures,
    targetPlatform: idea.targetPlatform,
    // Inject research if available
    researchInsights: research?.insights,
    competitorNames: research?.competitors.map(c => c.name),
    problemClusters: research?.problemClusters.map(c => c.cluster),
    marketGaps: research?.marketGaps,
    suggestedModules: research?.suggestedModules,
    validationContextPromptBlock,
  })

  const researchBlock = research ? `\n\n${buildResearchContext(research)}` : ""
  const requestedFeatures = [...(idea.keyFeatures ?? []), ...(idea.advancedFeatures ?? [])]
    .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
  const founderBlock = [
    idea.founderRules?.trim() ? `Founder rules (binding — override every default below):\n${idea.founderRules.trim()}` : "",
    idea.antiGoals?.trim()    ? `Founder anti-goals (must appear in nonGoals; never in scope):\n${idea.antiGoals.trim()}` : "",
    idea.founderRoles?.trim() ? `Roles the founder specified (use these names):\n${idea.founderRoles.trim()}` : "",
  ].filter(Boolean).join("\n\n")

  const systemPrompt = buildSystemPrompt(
    `You are a Senior SaaS Product Architect with 15+ years of experience at premium product consultancies and venture-backed software companies.

Your specialty is transforming raw product ideas into complete, structured product definitions that guide engineering teams from concept to production. You have shipped 50+ SaaS products across B2B, B2C, marketplace, and AI-first categories.

You understand:
- SaaS business models and monetization patterns
- Product-market fit indicators and success metrics
- System module design and dependency mapping
- User persona and role-based access patterns
- How to differentiate a product in a crowded market
- What makes a SaaS product scalable vs. brittle

Your product definitions are the foundation from which all architecture, feature specs, and development plans are derived. They must be so complete that a CTO reading this document can immediately understand the full product scope, key decisions, and commercial opportunity.`,
    grounding,
  )

  const userPrompt = `${context}${researchBlock}${founderBlock ? `\n\n── FOUNDER DECISIONS ──\n${founderBlock}` : ""}

You are generating the PRODUCT DEFINITION for ${idea.name}.

This is STEP 1 of the AI generation pipeline. Everything downstream — architecture, feature specs, technical design, frontend blueprint, documentation, and prompt packs — will be derived from this output, and it is BOUND by it: later stages may not add a module, role or plan you did not define, and may not move a later-release module into the MVP. Every module you define — MVP and later releases — will be architected, specced, modelled and scheduled.
${validationContextPromptBlock ? `
VALIDATION-GROUNDED PRICING + POSITIONING (priority directive):
- monetizationNotes MUST anchor to the validated WTP optimal price + range from the VALIDATION CONTEXT (don't invent a number — cite "$X/mo per validated WTP analysis").
- pricingTiers (if your output schema includes them) should bracket the WTP optimal: a tier below (lower bound), at (optimal), and above (upper bound).
- valueProposition MUST quantify against validated SAM/SOM and reference the validated primary channel for credibility.
- successMetrics MUST include the validated experiments' success metrics (don't fabricate KPIs).
- userRoles MUST map 1:1 with validated personas where they exist (use the persona name verbatim as the role name when reasonable).
- differentiators MUST cite validated competitor weaknesses by name (e.g. "Unlike $CompetitorX which lacks Y").
` : ""}

PRODUCT DEFINITION RULES:

VISION & POSITIONING:
- "vision" must be one sharp, inspiring sentence specifically about ${idea.name} — not a generic SaaS mission statement
- "missionStatement" must describe WHO benefits, HOW they benefit, and WHAT makes ${idea.name} uniquely positioned to deliver it
- "valueProposition" must state a specific, measurable transformation for ${idea.targetAudience}
  Example: "Turn a 2-week product planning process into a 4-hour structured blueprint with research, architecture, and docs."
  Not: "${idea.name} is a platform that helps you plan your product."

SCOPE — THE COMPLETE PRODUCT, RELEASED IN ORDER:
- This blueprint is ALWAYS of the complete product — even when the founder asked for an MVP. Every key feature and every advanced feature the founder listed is a module of this plan, plus every module a complete, sellable ${idea.category || "SaaS"} product of this kind needs to operate (for example onboarding, notifications, settings, billing when the product charges). Nothing the founder asked for may be dropped; every later stage architects, specifies, models and schedules every module.
- The modules are split into RELEASES, not into "in" and "out":
  · "coreModules" = the MVP — release 1, what ships first: the smallest set that delivers the core value to the target audience and earns first revenue. Choose it by evidence (validation findings, founder rules), never by a quota.
  · "advancedModules" = everything else in the complete product — planned in full, built after the MVP. Give each a "release" number (2 = the first release after the MVP, 3 = the one after, …) and a "rationale": why it comes after the MVP, what it depends on, and what signal says it is time.
- "featureCoverage" lists EVERY feature the founder wrote (exact text) with the module that implements it. A requested feature may share a module with others, but it must name one.
- When validation findings are present, they decide what ships first. When the founder wrote rules or anti-goals, they decide over everything — an anti-goal is the only reason a requested feature leaves the plan, and it then goes in nonGoals with the founder's reason.

PLATFORM BASELINE (added to the core modules automatically — do not list them yourself, and do not create product modules that duplicate them):
${BASELINE_MODULES.map(b => `- ${b.name}: ${b.description}`).join("\n")}
Design the product's own modules alongside these. Customer roles and staff roles are two separate realms.

USER ROLES (customer realm):
- Define only the roles customers genuinely have in this version. Many MVPs have 1-3; never pad the list to look complete.
- If the founder named roles, use their names. Otherwise make names specific to ${idea.name}'s domain (e.g., "Product Architect" not "User").
- Each role needs specific primaryGoals (2-3) and keyActions (3-5).
- "permissions": the role's row of the permission matrix as "resource:action" grants (e.g. "offer:create", "offer:read", "billing:manage"). Anything not listed is denied. Whoever pays must be able to manage billing.

ADMIN ROLES (staff realm — the internal team, signing in to the separate Staff Console):
- At least two: an owner role with every staff permission, and a support role that can help customers without touching billing settings or staff management. Add others (finance, success) only if this version needs them.
- Each must have specific capabilities relevant to ${idea.name}'s operations, and "permissions" as "resource:action" grants (e.g. "customer:read", "customer:impersonate", "refund:create").
- Never reuse a customer role name for a staff role.

CORE MODULES:
- Every module name must be specific to ${idea.name} — NEVER generic names like "User Module" or "Dashboard". These names become canonical: every later stage uses them verbatim.
- Each module description must explain: what it does, who uses it, what it produces
- "primaryActor" must be one of the defined user roles
- "keyOutputs" must be 2-3 tangible outputs the module produces

ADVANCED MODULES (later releases of the complete product):
- See SCOPE above. As many as the complete product needs — every requested feature not in the MVP, plus what a complete product of this kind requires. Each has a description as specific as a core module's, a release number and a rationale.

SUCCESS METRICS:
- Include 6-8 specific, measurable KPIs with targets
- Metric must be specific (e.g., "Blueprint generation time" not "Performance")
- Target must be measurable (e.g., "<4 minutes for full generation" not "fast")
- Rationale must explain WHY this metric matters for ${idea.name}'s success

DIFFERENTIATORS:
- Include 6-8 specific competitive advantages
- Each must be verifiable and specific to ${idea.name}
- NOT: "easy to use" or "powerful AI" — INSTEAD: "The only planning tool that generates versioned prompt packs with scope guards"

NON-GOALS:
- Include 5-7 explicit scope exclusions
- These prevent scope creep and guide future version planning

MONETIZATION:
- "monetizationNotes" must explain the primary revenue model with tier rationale.
- "pricingTiers" is the canonical plan list (2-4 tiers). Names you choose here are used verbatim by the data model, the pricing page and every document — never default to free/pro/enterprise; pick what fits ${idea.name}.
- Every tier has a concrete "price" — an amount, a currency and a period ("$29/mo", "$0", "€19/mo", "₹2,499/mo"), in the currency the PROJECT BRIEF names for the primary market. Anchor it to the validated willingness-to-pay when present; otherwise it is your best hypothesis from the competitors and audience above, written as a number and marked in "forWho" as "(price hypothesis — validate with the first customers)". Never "TBD", "placeholder" or a sentence instead of a number: a plan without a price cannot be built, billed or tested.
- Each tier: who it is for, what it includes (from the core modules only), and the limits that separate it from the next tier.

SCALABILITY:
- "scalabilityNotes" must identify the top 2-3 architecture decisions critical for scale
- Consider: multi-tenancy, async generation, data isolation, API rate limiting

SUGGESTED PREMIUM MODULES:
- List 4-6 modules NOT in the current scope that would significantly increase premium positioning
${research ? `- Prioritize modules suggested by the research findings above` : ""}

COMPLETENESS SCORE:
- Score from 0-100 representing how complete the product definition is
- Based on: clear problem (20), defined audience (15), business model (15), modules (20), metrics (15), differentiation (15)

Return this exact JSON schema:
{
  "vision": "One inspiring, product-specific sentence",
  "missionStatement": "WHO we serve + HOW we serve them + WHAT makes us uniquely positioned",
  "valueProposition": "Specific measurable transformation sentence for ${idea.targetAudience}",
  "userRoles": [
    {
      "name": "Specific role name for ${idea.name}'s context",
      "description": "One sentence on who this person is and why they use ${idea.name}",
      "primaryGoals": ["Goal 1 specific to ${idea.name}", "Goal 2"],
      "keyActions": ["Specific action 1", "Specific action 2", "Specific action 3"],
      "permissions": ["resource:action", "resource:action"]
    }
  ],
  "adminRoles": [
    {
      "name": "Staff role name (internal realm)",
      "description": "What this staff role does in ${idea.name}'s operations",
      "capabilities": ["Specific capability 1", "Specific capability 2", "Specific capability 3"],
      "permissions": ["customer:read", "resource:action"]
    }
  ],
  "coreModules": [
    {
      "name": "Product-Specific Module Name",
      "description": "What this module does, who uses it, what it produces in ${idea.name}",
      "primaryActor": "Role name from userRoles",
      "keyOutputs": ["Tangible output 1", "Tangible output 2"]
    }
  ],
  "advancedModules": [
    {
      "name": "Product-Specific Module Name",
      "description": "What this module does, who uses it, what it produces in ${idea.name}",
      "rationale": "Why it ships after the MVP, what it depends on, and the signal that says it is time",
      "release": 2
    }
  ],
  "successMetrics": [
    {
      "metric": "Specific measurable metric name",
      "target": "Quantified target value",
      "rationale": "Why this metric matters for ${idea.name}"
    }
  ],
  "nonGoals": ["Explicit scope exclusion 1", "Scope exclusion 2"],
  "differentiators": ["Specific competitive advantage 1", "Competitive advantage 2"],
  "featureCoverage": [
    { "requested": "Exact text of a feature the founder listed", "module": "Exact name of the core or advanced module that implements it" }
  ],
  "monetizationNotes": "Revenue model explanation with tier rationale",
  "pricingTiers": [
    {
      "name": "Tier name used everywhere downstream",
      "price": "$X/mo (or $0)",
      "billing": "monthly | annual | usage",
      "forWho": "Which customer this tier is for",
      "includes": ["What this tier includes, from the core modules"],
      "limits": ["The limit that pushes a customer to the next tier"]
    }
  ],
  "scalabilityNotes": "Top 2-3 architecture decisions critical for ${idea.name}'s scale",
  "suggestedPremiumModules": ["Premium module that would elevate positioning 1", "Module 2"],
  "completenessScore": 85
}`

  const result = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    temperature: 0.35,
    // Complete product (MVP + later releases) plus featureCoverage and the
    // permission matrix — sized so the first call is not truncated.
    maxTokens: 14000,
    systemPrompt,
    userPrompt,
  })

  const draft = await safeParseJSON<ProductDefinitionOutput>(result.content, "openai")

  const refined = await critiqueAndRefine<ProductDefinitionOutput>({
    artifactName: "Product Definition",
    artifact: draft,
    contextBlock: context,
    critiqueFocus: `PRODUCT-DEFINITION SPECIFIC:
- Every coreModule must trace to the validated primaryProblem and a validated persona. Flag modules with no evidence trail.
- differentiators must be defensible against the REAL validated competitors — flag generic claims like "easy to use" or "AI-powered" with no proof.
- successMetrics must be measurable and tied to the validated experiments / willingness-to-pay. Flag vanity metrics.
- nonGoals must reflect validated scope discipline (what the SOM does NOT need yet). Flag an empty or generic nonGoals list.
- COMPLETENESS: flag any key or advanced feature the founder requested that is not a module of the plan (core or advanced), and any module a complete product of this kind needs to operate that is missing. Nothing requested may be dropped except by a founder anti-goal.
- RELEASE ORDER: flag a coreModule that is not needed for the first release's core value and first revenue (it belongs in advancedModules with a release number), and an advanced module with no release number or no rationale. Flag padded customer roles. The platform baseline modules are mandatory MVP — never flag them.
- ACCESS: flag any role without a "permissions" list, a paying role that cannot manage billing, staff roles missing an owner and a support role, and any role name used in both realms.
- pricingTiers: flag default free/pro/enterprise naming with no product reason, any tier whose price is not a concrete amount with currency and period, tiers not anchored to validated willingness-to-pay (when it exists), and tiers whose includes reference modules that are not core.
- PERMISSIONS: role grants must cover the resources of every module, MVP and later releases; flag a module whose resources no role can act on.
- Founder rules and anti-goals are binding: flag any module, role or tier that contradicts them.`,
    schemaHint: `the same ProductDefinitionOutput JSON object (coreModules[], advancedModules[], userRoles[], adminRoles[], successMetrics[], differentiators[], nonGoals[], monetizationNotes, pricingTiers[], scalabilityNotes, suggestedPremiumModules[], completenessScore, and any other fields present in the draft)`,
    refineMaxTokens: 16000,
    mustFix: (pd) => toRefineIssues(checkProductDefinition(pd ?? {}, requestedFeatures)),
  })

  // The baseline is guaranteed here, not left to the model: a definition that
  // "forgot" the staff realm or Customer 360 would pass it on to every stage.
  return ensurePlatformBaseline(refined, idea.name).pd
}
