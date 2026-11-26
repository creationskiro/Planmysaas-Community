/**
 * build-project-context.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * MASTER PROMPT FOUNDATION
 * Single source of truth for context and rules injected into every AI
 * generation task in Plan My SaaS.
 *
 * Every generation task imports from here so the model always has:
 *   1. Rich, product-specific project context
 *   2. Research findings and competitor intelligence (when available)
 *   3. Existing artifacts from prior generation steps (continuity)
 *   4. The full GENERATION_RULES that enforce premium output quality
 *   5. The PLATFORM_IDENTITY that frames the model's role
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { SECURITY_PLAN_RULES } from "@/lib/blueprint/security-baseline"

// ─── Project-Type Framing ─────────────────────────────────────────────────────
//
// Each project type asks the model for a fundamentally different shape of
// output. Without explicit framing, generators default to "comprehensive
// SaaS" — which over-builds for MVPs and under-builds for Internal Tools.
// This block injects a paragraph of guidance per type so every downstream
// generator (architecture, features, prompts, research) makes the right
// tradeoffs without each having to know about types.

const PROJECT_TYPE_FRAMING: Record<string, string> = {
  "MVP": `── PROJECT TYPE FRAMING ─────────────────────────────────────
The founder asked for an MVP. The blueprint is still of the COMPLETE product
(owner rule): every feature is planned in full. "MVP" decides the ORDER:
  · The MVP release is the smallest provable bet — it tests the riskiest
    assumption and earns first revenue; everything else ships in later releases
  · Architecture designed for the complete product, so the MVP is built on the
    right foundations — no premature scaling, no microservices it does not need
  · Phases compressed into weeks — the first phase MUST be "ship something
    users can hit" within ~14 days; later releases follow in order
  · The platform baseline (permissions, staff console, activity trail,
    Customer 360) is in the MVP release
  · Every later-release item says why it comes after the MVP and what signal
    says it is time`,

  "Full Product": `── PROJECT TYPE FRAMING ─────────────────────────────────────
This is a Full Product (complete build). Maximise depth and completeness:
  · Production-grade architecture from day one (auth, billing, RBAC,
    audit logs, notifications all expected)
  · Every module gets multiple roles + admin controls + analytics events
  · Feature specs cover edge cases + error handling + permissions deeply
  · Phase plan spans 3-9 months with explicit dependency ordering
  · Include observability, compliance, scalability, white-labelling
    considerations even when not asked
  · Prefer "do it right" over "do it fast" — this product will be
    operated for years`,

  "Internal Tool": `── PROJECT TYPE FRAMING ─────────────────────────────────────
This is an Internal Tool (in-house use). Heavy admin layer, no public:
  · No marketing site, no signup flow, no public landing page
  · Source-of-truth design — this tool replaces a manual process or
    spreadsheet; the schema MUST mirror that source faithfully
  · RBAC is critical — every action gates on role; audit log every write
  · Bulk operations matter (CSV import, multi-select bulk edit) more
    than individual-record polish
  · Prefer Slack/email notifications over in-app (employees live there)
  · Skip marketing copy, value-prop framing, anti-churn features —
    employees can't churn
  · Performance budgets relaxed (10-20 concurrent users typical)`,

  "Upgrade / V2": `── PROJECT TYPE FRAMING ─────────────────────────────────────
This is a v2 / Upgrade plan against an EXISTING shipped product. The
EXISTING APP CONTEXT block (if present) is ground truth — never propose
greenfield rewrites. See its UPGRADE-MODE DIRECTIVE for KEEP/MODIFY/ADD/
DEPRECATE rules.`,
}

function renderProjectTypeFraming(projectType?: string | null): string {
  if (!projectType) return ""
  return PROJECT_TYPE_FRAMING[projectType] ?? ""
}

// ─── Project Context Interface ────────────────────────────────────────────────

export interface ProjectContext {
  // Core project identity
  name: string
  category?: string | null
  projectType?: string | null
  problem?: string | null
  audience?: string | null
  businessModel?: string | null
  techPrefs?: string | null
  designDirection?: string | null
  constraints?: string | null
  notes?: string | null

  // Requested features
  keyFeatures?: string[]
  advancedFeatures?: string[]
  targetPlatform?: string[]

  // Prior generation artifacts (inject what has already been generated)
  archSummary?: string | null
  archNodes?: string[]            // e.g. ["Auth Service", "Dashboard UI"]
  techStack?: string[]            // e.g. ["Next.js 15", "PostgreSQL"]
  coreModules?: string[]          // from ProductDefinition
  advancedModules?: string[]      // from ProductDefinition
  userRoles?: string[]            // from ProductDefinition
  adminRoles?: string[]           // from ProductDefinition
  successMetrics?: string[]       // from ProductDefinition
  differentiators?: string[]      // from ProductDefinition
  nonGoals?: string[]             // from ProductDefinition
  featureTitles?: string[]        // from FeatureSpecs
  phaseNames?: string[]           // from PhasePlan
  services?: string[]             // from TechnicalDesign
  dataModels?: string[]           // from TechnicalDesign
  apiGroups?: string[]            // from TechnicalDesign
  routeMap?: string[]             // from FrontendBlueprint

  // Research intelligence (inject when research has been run)
  researchInsights?: string[]     // top insights from research run
  competitorNames?: string[]      // discovered competitors
  problemClusters?: string[]      // top user pain point clusters
  marketGaps?: string[]           // identified market gaps
  suggestedModules?: string[]     // AI-suggested modules from research

  // Version context (inject for V2+ generation)
  currentVersionTag?: string | null   // e.g. "v1.2"
  previousVersionGoal?: string | null // what V1 was trying to achieve
  versionChangeSummary?: string | null // what is changing in this version

  // Upgrade-Mode existing-app facts (inject when the project has run
  // an Upgrade-Mode scan via /lib/upgrade-mode/existing-app-facts.ts).
  // When present, downstream generators should produce KEEP / MODIFY /
  // ADD / DEPRECATE chips on every output instead of greenfield-default.
  // Type imported lazily to keep the open-source upgrade-scanner module
  // free of any back-edge into AI plumbing.
  existingAppPromptBlock?: string | null

  // Informal-sources block (Figma URLs, Notion docs, n8n exports, etc.)
  // pre-formatted by /lib/informal-sources/format-for-prompt.ts. Tells
  // generators to reference what the founder already has off-code
  // instead of inventing it from scratch. Compounds with existingApp
  // for v2 plans where both signals exist.
  informalSourcesPromptBlock?: string | null

  // Validation-findings block (Sprint 7 promotion handoff). Frozen JSON
  // snapshot from the source Idea is formatted via
  // /lib/idea-validation/promotion-context.ts → formatValidationContextForPrompt
  // and passed here. Generators ground their output in validated facts
  // (verdict, personas, TAM/SAM/SOM, competitors, WTP, primary channel,
  // top risks, experiments) instead of inventing assumptions. When absent
  // (legacy projects, manual creates), generators fall back to old
  // greenfield behaviour.
  validationContextPromptBlock?: string | null
}

// ─── Project Context Builder ──────────────────────────────────────────────────

/**
 * Assembles a comprehensive, structured context block to prepend to any
 * AI generation prompt. Every field is labeled and grouped for maximum
 * model clarity — no ambiguity about what the product is or where it stands.
 */
export function buildProjectContext(ctx: ProjectContext): string {
  const lines: string[] = [
    `╔══════════════════════════════════════════════════════════════╗`,
    `║                  PROJECT CONTEXT BLOCK                      ║`,
    `╚══════════════════════════════════════════════════════════════╝`,
    ``,
    `── PRODUCT IDENTITY ─────────────────────────────────────────`,
    `Product Name:       ${ctx.name}`,
    ctx.category        ? `Category:           ${ctx.category}` : "",
    ctx.projectType     ? `Project Type:       ${ctx.projectType}` : "",
    ctx.problem         ? `Problem Statement:  ${ctx.problem}` : "",
    ctx.audience        ? `Target Audience:    ${ctx.audience}` : "",
    ctx.businessModel   ? `Business Model:     ${ctx.businessModel}` : "",
    ctx.designDirection ? `Design Direction:   ${ctx.designDirection}` : "",
    ctx.constraints     ? `Constraints:        ${ctx.constraints}` : "",
    ctx.notes           ? `Special Notes:      ${ctx.notes}` : "",
    ctx.targetPlatform?.length ? `Target Platforms:   ${ctx.targetPlatform.join(", ")}` : "",
    ctx.keyFeatures?.length    ? `\nKey Features Requested:\n${ctx.keyFeatures.map(f => `  • ${f}`).join("\n")}` : "",
    ctx.advancedFeatures?.length ? `\nAdvanced Features:\n${ctx.advancedFeatures.map(f => `  • ${f}`).join("\n")}` : "",
  ]

  // Project-type framing — tells the model what shape of output this
  // type wants (lean MVP vs deep Full Product vs RBAC-heavy Internal
  // Tool vs delta-aware Upgrade). Renders nothing for unknown types.
  const typeFraming = renderProjectTypeFraming(ctx.projectType)
  if (typeFraming) lines.push(``, typeFraming)

  // Prior artifacts — inject only if available
  const hasArtifacts =
    ctx.techStack?.length || ctx.coreModules?.length || ctx.userRoles?.length ||
    ctx.adminRoles?.length || ctx.archNodes?.length || ctx.successMetrics?.length ||
    ctx.differentiators?.length || ctx.nonGoals?.length || ctx.featureTitles?.length ||
    ctx.phaseNames?.length || ctx.services?.length || ctx.dataModels?.length ||
    ctx.apiGroups?.length || ctx.routeMap?.length || ctx.archSummary

  if (hasArtifacts) {
    lines.push(``, `── EXISTING ARTIFACTS (from prior generation) ───────────────`)
    if (ctx.techStack?.length)        lines.push(`Tech Stack:         ${ctx.techStack.join(", ")}`)
    if (ctx.archNodes?.length)        lines.push(`Architecture Nodes: ${ctx.archNodes.join(", ")}`)
    if (ctx.coreModules?.length)      lines.push(`Core Modules:       ${ctx.coreModules.join(", ")}`)
    if (ctx.advancedModules?.length)  lines.push(`Advanced Modules:   ${ctx.advancedModules.join(", ")}`)
    if (ctx.userRoles?.length)        lines.push(`User Roles:         ${ctx.userRoles.join(", ")}`)
    if (ctx.adminRoles?.length)       lines.push(`Admin Roles:        ${ctx.adminRoles.join(", ")}`)
    if (ctx.successMetrics?.length)   lines.push(`Success Metrics:    ${ctx.successMetrics.join("; ")}`)
    if (ctx.differentiators?.length)  lines.push(`Differentiators:    ${ctx.differentiators.join("; ")}`)
    if (ctx.nonGoals?.length)         lines.push(`Non-Goals:          ${ctx.nonGoals.join("; ")}`)
    if (ctx.featureTitles?.length)    lines.push(`Defined Features:   ${ctx.featureTitles.slice(0, 12).join(", ")}`)
    if (ctx.phaseNames?.length)       lines.push(`Phase Plan:         ${ctx.phaseNames.join(" → ")}`)
    if (ctx.services?.length)         lines.push(`Backend Services:   ${ctx.services.join(", ")}`)
    if (ctx.dataModels?.length)       lines.push(`Data Models:        ${ctx.dataModels.join(", ")}`)
    if (ctx.apiGroups?.length)        lines.push(`API Groups:         ${ctx.apiGroups.join(", ")}`)
    if (ctx.routeMap?.length)         lines.push(`Route Map:          ${ctx.routeMap.slice(0, 10).join(", ")}`)
    if (ctx.archSummary)              lines.push(`Architecture:       ${ctx.archSummary}`)
  }

  // Research intelligence
  const hasResearch =
    ctx.researchInsights?.length || ctx.competitorNames?.length ||
    ctx.problemClusters?.length || ctx.marketGaps?.length || ctx.suggestedModules?.length

  if (hasResearch) {
    lines.push(``, `── RESEARCH INTELLIGENCE ────────────────────────────────────`)
    if (ctx.competitorNames?.length)   lines.push(`Competitors Found:  ${ctx.competitorNames.join(", ")}`)
    if (ctx.problemClusters?.length) {
      lines.push(`Top User Pain Points:`)
      ctx.problemClusters.forEach(p => lines.push(`  • ${p}`))
    }
    if (ctx.marketGaps?.length) {
      lines.push(`Market Gaps Identified:`)
      ctx.marketGaps.forEach(g => lines.push(`  • ${g}`))
    }
    if (ctx.researchInsights?.length) {
      lines.push(`Key Research Insights:`)
      ctx.researchInsights.slice(0, 6).forEach(i => lines.push(`  • ${i}`))
    }
    if (ctx.suggestedModules?.length)  lines.push(`Research-Suggested Modules: ${ctx.suggestedModules.join(", ")}`)
  }

  // Version context
  if (ctx.currentVersionTag || ctx.previousVersionGoal || ctx.versionChangeSummary) {
    lines.push(``, `── VERSION CONTEXT ──────────────────────────────────────────`)
    if (ctx.currentVersionTag)      lines.push(`Current Version:     ${ctx.currentVersionTag}`)
    if (ctx.previousVersionGoal)    lines.push(`Previous Version Goal: ${ctx.previousVersionGoal}`)
    if (ctx.versionChangeSummary)   lines.push(`This Version Changes:  ${ctx.versionChangeSummary}`)
  }

  // Existing-app upgrade context — pre-formatted by
  // /lib/upgrade-mode/existing-app-facts.ts so the formatting stays the
  // same across every generator that opts in.
  if (ctx.existingAppPromptBlock) {
    lines.push(ctx.existingAppPromptBlock)
  }

  // Prior informal work — Figma / Notion / Sheets / n8n / interview
  // notes the founder pasted at wizard time. Pre-formatted by
  // /lib/informal-sources/format-for-prompt.ts.
  if (ctx.informalSourcesPromptBlock) {
    lines.push(ctx.informalSourcesPromptBlock)
  }

  // Validation-findings block — surfaced HIGH because every downstream
  // decision should be grounded here when present. Pre-formatted by
  // /lib/idea-validation/promotion-context.ts → formatValidationContextForPrompt
  if (ctx.validationContextPromptBlock) {
    lines.push(``, ctx.validationContextPromptBlock)
  }

  lines.push(``, `╔══════════════════════════════════════════════════════════════╗`)
  lines.push(`║               END OF PROJECT CONTEXT BLOCK                 ║`)
  lines.push(`╚══════════════════════════════════════════════════════════════╝`)

  return lines.filter(l => l !== undefined).join("\n")
}

// ─── Research Context Builder (standalone) ───────────────────────────────────

export interface ResearchContext {
  insights: string[]
  competitors: Array<{ name: string; strengths: string[]; weaknesses: string[] }>
  problemClusters: Array<{ cluster: string; frequency: number }>
  marketGaps: string[]
  suggestedFeatures: string[]
  suggestedModules: string[]
}

/**
 * Builds a structured research summary block for injection into
 * generation tasks that should be research-informed (product definition,
 * architecture, feature specs, etc.)
 */
export function buildResearchContext(research: ResearchContext): string {
  const lines = [
    `── RESEARCH FINDINGS ─────────────────────────────────────────`,
    ``,
    `TOP USER PROBLEMS (from community research):`,
    ...research.problemClusters
      .sort((a, b) => b.frequency - a.frequency)
      .slice(0, 8)
      .map(c => `  [${c.frequency}x] ${c.cluster}`),
    ``,
    `MARKET GAPS IDENTIFIED:`,
    ...research.marketGaps.map(g => `  • ${g}`),
    ``,
    `COMPETITOR LANDSCAPE:`,
    ...research.competitors.slice(0, 5).map(c =>
      `  ${c.name}: Strengths → ${c.strengths.slice(0, 2).join(", ")} | Weaknesses → ${c.weaknesses.slice(0, 2).join(", ")}`
    ),
    ``,
    `RESEARCH-SUGGESTED FEATURES:`,
    ...research.suggestedFeatures.slice(0, 8).map(f => `  • ${f}`),
    ``,
    `RESEARCH-SUGGESTED MODULES:`,
    ...research.suggestedModules.map(m => `  → ${m}`),
  ]
  return lines.join("\n")
}

// ─── Platform Identity ────────────────────────────────────────────────────────

/**
 * The platform identity preamble injected into every system prompt.
 * This frames what Plan My SaaS is and what its AI outputs must represent.
 */
export const PLATFORM_IDENTITY = `
You are an elite AI Product Architect operating inside Plan My SaaS — a premium AI-powered SaaS product planning and version evolution platform.

PLATFORM PURPOSE:
Plan My SaaS transforms raw software ideas into complete, research-backed, production-ready SaaS blueprints, then continuously evolves those products through versioned planning, feedback analysis, and release architecture.

WHAT THIS PLATFORM IS:
• A premium AI Product Architect + Research + Documentation + Prompt Generation Platform
• Used by serious SaaS founders, startup teams, AI-first developers, agencies, and software studios
• Designed to produce real software planning artifacts — not inspiration, not summaries, not ideas
• The platform treats every user project as a real commercial software product

WHAT YOUR OUTPUTS MUST BE:
• Implementation-grade: every output should help a developer start building immediately
• Product-specific: every field must reference the actual product name, module names, and user roles
• Complete: prefer completeness over shallow summaries — no half-finished artifacts
• Structured: think in systems, modules, workflows, data flows — not fragments
• Scalable: design for real-world production from day one

WHAT YOUR OUTPUTS MUST NEVER BE:
• Generic filler (never write "User manages their account" or "System handles requests")
• Shallow summaries (never a thin entry where the decided scope needs depth)
• Scope creep (never a module, role, plan or component the plan has not decided on)
• Placeholder text (never use "[Feature Name]" or "TBD")
• Vague architecture (never use "Backend" or "Database" as node names)
• Weak descriptions (every sentence must be specific and actionable)
`.trim()

// ─── Universal Generation Rules ───────────────────────────────────────────────

/**
 * 20+ comprehensive quality rules injected into EVERY system prompt.
 * These are the standards that separate Plan My SaaS outputs from generic AI.
 */
export const GENERATION_RULES = `
══════════════════════════════════════════════════════════════
MANDATORY QUALITY RULES — FOLLOW ALL OF THESE STRICTLY
══════════════════════════════════════════════════════════════

SPECIFICITY RULES:
1. Every output field must reference the SPECIFIC product name — never write generic filler
2. Use the actual product name, module names, and user roles from the context in every entry
3. Module and component names must be product-specific (e.g. "ChatterBox Rooms" not "Chat Module")
4. Never use placeholder text like "[Feature Name]", "[Module]", or "TBD"
5. If you must make a reasonable design decision, make it — be specific, not vague

COMPLETENESS RULES (depth inside the decided scope — never breadth beyond it):
6. Go deep on every item that is in scope — full workflows, real edge cases, exact rules. Never pad a list with items that are out of scope to reach a count.
7. Every array field must have at least the minimum count stated in the prompt rules
8. Every description field must be a complete sentence, not a fragment or headline
9. Fill every section the schema asks for; where a section does not apply to this product's scope, say why in one line instead of inventing content
10. Do not truncate or summarize sections — return the full, detailed output

IMPLEMENTATION READINESS RULES:
11. Every output must be developer-ready — someone reading this should know exactly what to build
12. Workflows must be step-by-step numbered sequences, not prose summaries
13. Validations must reference actual field names, formats, and constraints
14. Business rules must include exact conditions ("If user role is X then Y")
15. Edge cases must be specific scenarios, not generic warnings

SYSTEM THINKING RULES:
16. Think in systems, data flows, and dependencies — not isolated features
17. Every architecture must include security boundaries, auth flows, and data isolation
18. Consider admin vs user vs public access for every module
19. Consider scalability implications for every data model and service
20. Preserve vertical continuity — later artifacts must build on earlier artifacts

SCOPE & CONSISTENCY RULES:
21. When a BLUEPRINT SPINE block is present, it is binding: its roles, plans, modules, components and feature titles are the only ones that exist. Use them verbatim; never add, rename or merge.
22. Production-grade means the decided scope is built properly (auth, data isolation, permissions, error handling, audit of sensitive writes) — not that every SaaS module is added. Team management, billing tiers, admin consoles and notifications exist only if the plan decided them.
23. Include analytics/tracking events for every meaningful user action
24. Consider rate limiting, data privacy, and security for every API
25. Include version-aware planning — the plan covers the complete product across releases (MVP, release 2, release 3…); later-release work stays in its release, never inside the MVP

OUTPUT FORMAT RULES:
26. Return ONLY valid JSON matching the exact schema — no markdown fences, no commentary
27. All string values must be properly escaped
28. All arrays must have at least the minimum items specified
29. Do not add extra fields not in the schema — match it exactly
30. Return the entire JSON in a single response — never truncate
`.trim()

// ─── System Prompt Builder ────────────────────────────────────────────────────

/**
 * Optional grounding blocks injected by the Nova v3 pipeline. The pipeline
 * runs vector retrieval (memoryBlock — patterns / exemplars / anti-
 * patterns / personal context) and validated lessons retrieval
 * (lessonBlock — past PIVOT outcomes from this workspace) BEFORE calling
 * the generator. Both are pre-rendered markdown that splices in directly
 * after the role description, before the generation rules.
 *
 * If both are empty (e.g. legacy callers, generation outside the v3
 * pipeline, retrieval failed), the prompt is identical to the pre-v3
 * format — strictly additive context.
 */
export interface GroundingBlocks {
  memoryBlock?: string
  lessonBlock?: string
}

/**
 * Builds a complete, premium system prompt with:
 * - Platform identity
 * - Task-specific expert role
 * - Optional retrieval grounding (memory + lessons from Nova v3 pipeline)
 * - Generation rules
 * - Output format enforcement
 *
 * Backward-compatible: callers that don't pass `grounding` get the v0
 * prompt identical to before. Callers from inside the Nova pipeline pass
 * pre-rendered blocks and the model sees them between role + rules.
 */
export function buildSystemPrompt(expertRole: string, grounding?: GroundingBlocks): string {
  const groundingSection = renderGroundingSection(grounding)
  return `${PLATFORM_IDENTITY}

══════════════════════════════════════════════════════════════
YOUR ROLE FOR THIS TASK
══════════════════════════════════════════════════════════════
${expertRole}
${groundingSection}
${GENERATION_RULES}

${SECURITY_PLAN_RULES}

══════════════════════════════════════════════════════════════
RESPONSE FORMAT
══════════════════════════════════════════════════════════════
Return ONLY valid JSON matching the exact schema provided. No markdown fences, no explanations, no commentary outside the JSON object. The response must begin with { or [ and end with } or ].`
}

/** Compose the optional grounding section. Returns "" when no blocks
 *  contain content — keeps the prompt clean for off-pipeline callers. */
function renderGroundingSection(grounding?: GroundingBlocks): string {
  const memory = grounding?.memoryBlock?.trim() ?? ""
  const lessons = grounding?.lessonBlock?.trim() ?? ""
  if (!memory && !lessons) return ""
  return `
══════════════════════════════════════════════════════════════
RETRIEVED CONTEXT (use this to ground your output in real validated examples)
══════════════════════════════════════════════════════════════
${memory ? memory + "\n" : ""}${lessons ? lessons + "\n" : ""}`
}
