/**
 * generate-prompt-pack.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * STEP 5 OF THE GENERATION PIPELINE
 *
 * Generates a complete, production-ready AI Build Prompt Pack for the project.
 * The Master Operating Prompt follows the strict 26-block gold standard format.
 *
 * Quality benchmark: every output must match the depth and specificity of the
 * Plan My SaaS Master Operating Prompt — the reference standard embedded below.
 *
 * Expert Role: Expert AI Prompt Engineer specializing in SaaS codegen prompts
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { generate, safeParseJSON } from "../router"
import { buildProjectContext, buildSystemPrompt, type GroundingBlocks } from "../build-project-context"
import type { ProductDefinitionOutput } from "./generate-product-definition"
import type { ArchitectureOutput } from "./generate-architecture"
import { MODELS } from "@/lib/ai/models"
import type { ExistingAppFacts } from "@/lib/upgrade-mode/existing-app-facts"
import { formatExistingAppForPrompt } from "@/lib/upgrade-mode/existing-app-facts"
import type { InformalSource } from "@/lib/informal-sources/types"
import { formatInformalSourcesForPrompt } from "@/lib/informal-sources/format-for-prompt"

export interface PromptPackItem {
  category: string
  label: string
  content: string
  order: number
  scopeGuard: string
  targetFile?: string
  models?: string[]
  estimatedOutput: string
}

export async function generatePromptPack(
  projectName: string,
  def: ProductDefinitionOutput,
  techStack: string[],
  arch?: ArchitectureOutput,
  pipelineContext?: string,
  existingApp?: ExistingAppFacts | null,
  informalSources?: InformalSource[] | null,
  /** Optional retrieval grounding from the Nova v3 pipeline. */
  grounding?: GroundingBlocks,
  /**
   * Phase 2 (2026-05-30): pre-formatted validation briefing from the
   * promoted source Idea. When present, the prompt-pack references real
   * personas, validated WTP tiers, named risks (instead of generic
   * "potential users / pricing / risk" placeholders). Built by
   * formatProjectValidationForPrompt() in /lib/project-validation/
   * format-for-prompt.ts. Null for legacy / non-promoted projects.
   */
  validationContextPromptBlock?: string | null,
): Promise<PromptPackItem[]> {
  const context = buildProjectContext({
    name: projectName,
    techStack,
    coreModules: def.coreModules.map(m => m.name),
    advancedModules: def.advancedModules.map(m => m.name),
    userRoles: def.userRoles.map(r => r.name),
    adminRoles: def.adminRoles.map(r => r.name),
    archNodes: arch?.nodes.map(n => n.label),
    dataModels: arch?.nodes.filter(n => n.type === "database").map(n => n.label),
    services: arch?.nodes.filter(n => n.type === "backend").map(n => n.label),
    existingAppPromptBlock: formatExistingAppForPrompt(existingApp ?? null),
    informalSourcesPromptBlock: formatInformalSourcesForPrompt(informalSources ?? null),
    validationContextPromptBlock: validationContextPromptBlock ?? null,
  })

  const isUpgrade = !!existingApp

  const stack = techStack.length
    ? techStack.join(", ")
    : "Next.js 15 App Router, TypeScript, PostgreSQL, Prisma, Supabase Auth, Tailwind CSS"

  const coreModuleList = def.coreModules.map((m, i) => `${i + 1}. ${m.name} — ${m.description}`).join("\n")
  const advancedModuleList = def.advancedModules.slice(0, 8).map((m, i) => `${def.coreModules.length + i + 1}. ${m.name} — ${(m as any).rationale ?? m.description}`).join("\n")
  const adminRoleList = def.adminRoles.map(r => `• ${r.name}: ${(r as any).description ?? ""}`).join("\n")
  const userRoleList = def.userRoles.map(r => `• ${r.name}: ${(r as any).description ?? ""}`).join("\n")
  const differentiators = Array.isArray(def.differentiators) ? def.differentiators.map((d, i) => `${i + 1}. ${d}`).join("\n") : ""
  const successMetrics = Array.isArray(def.successMetrics)
    ? def.successMetrics.map(m => typeof m === "string" ? `• ${m}` : `• ${(m as any).metric}: ${(m as any).target ?? ""}`).join("\n")
    : ""
  const nonGoals = Array.isArray(def.nonGoals) ? def.nonGoals.map(g => `• ${g}`).join("\n") : ""
  const archNodeList = arch?.nodes.map(n => `• ${n.label} [${n.type}]: ${n.description ?? ""}`).join("\n") ?? ""

  const systemPrompt = buildSystemPrompt(
    `You are a world-class AI Prompt Engineer who writes production-grade Master Operating Prompts for serious software products.

Your outputs are used by senior developers before every coding session as the authoritative product bible.
Every sentence must be PRODUCT-SPECIFIC — referencing the real domain, real modules, real routes, real users.

═══════════════════════════════════════════════════════════════════════
QUALITY STANDARD — READ BEFORE WRITING ANYTHING
═══════════════════════════════════════════════════════════════════════

Your output must match the depth and precision of the following gold standard example.
This is the quality bar. If your output is shallower than this, it is REJECTED.

GOLD STANDARD REFERENCE — PLAN MY SAAS (key excerpts):

PROJECT TYPE example:
  "Premium SaaS web application for turning raw product ideas into complete, production-grade SaaS blueprints
  before coding begins. Built for founders, product teams, AI-first developers, agencies, and software studios
  that want to plan serious SaaS products with structure, depth, and continuity.
  The system must generate: product architecture, module hierarchy, feature specifications, frontend blueprint,
  backend architecture, database schema direction, API planning, development phases, implementation documentation,
  and AI-ready prompt packs for coding tools."

SYSTEM MODULES example (this is the required level of numbering and completeness):
  1. Marketing Website
  2. Authentication
  3. Onboarding Flow
  4. Workspace Management
  5. Project Creation Wizard
  6. Project Overview
  7. Idea Brief Module
  8. AI Analysis Engine
  9. Product Architecture Builder
  10. Feature Specification Studio
  11. Technical Design Studio
  12. Frontend Blueprint Studio
  13. Development Phase Planner
  14. Prompt Studio
  15. Documentation Center
  16. Build Tracker
  17. Recovery Center
  18. Exports
  19. Billing & Subscription Management
  20. Team / Collaboration Foundation
  21. Notifications
  22. Settings
  23. Admin Panel
  24. Audit Logs
  25. CMS / Legal / Content Pages
  26. Future Copilot / Suggestions Layer Placeholder

PLATFORM RULES example:
  "The product must not behave like: a random idea generator, a generic productivity app, a pure no-code builder,
  a toy AI chat interface, a shallow brainstorming board, a vague 'startup inspiration' tool.
  The product must include: project structure memory, versioned blueprint assets, project workspace model,
  architecture continuity rules, prompt reference control, scoped regeneration, export and handoff readiness."

INFORMATION ARCHITECTURE example (every route written out explicitly):
  Public: /, /features, /use-cases, /pricing, /faq, /contact, /login, /signup,
  /forgot-password, /legal/terms, /legal/privacy, /legal/refund-policy, /legal/data-policy
  App: /app/dashboard, /app/projects, /app/projects/new, /app/projects/[id],
  /app/projects/[id]/overview, /app/projects/[id]/idea, /app/projects/[id]/analysis,
  /app/projects/[id]/architecture, /app/projects/[id]/features, /app/projects/[id]/technical-design,
  /app/projects/[id]/frontend-blueprint, /app/projects/[id]/phases,
  /app/projects/[id]/prompts, /app/projects/[id]/documentation, /app/projects/[id]/tracker,
  /app/projects/[id]/recovery, /app/projects/[id]/exports

AUTH / ONBOARDING example (specific steps):
  Step 1: Welcome — who are you? founder / agency / developer / product manager / studio
  Step 2: Workspace Setup — workspace name, slug, optional logo, company name, preferred mode
  Step 3: First Project Setup — project name, category, platform, target audience, business model
  Step 4: Planning Goals — architecture only / full docs / prompts / full technical blueprint
  Step 5: Finish — show dashboard, CTA, optionally preload guided demo

CORE MODULE DETAILS example — Feature Specification Studio:
  "This expands architecture into feature-level implementation plans. Each feature should include:
  title, purpose, actor, workflow, inputs, outputs, rules, validations, states, edge cases,
  permissions, analytics events, notifications, admin controls.
  UI: left feature/module navigator, center detailed feature spec, right metadata/action panel.
  Actions: generate features, regenerate feature group, compare versions later, export section."

DATA MODEL example (this is the required field depth per model):
  FeatureSpec: id, featureSpecVersionId, architectureNodeId (nullable), title, purpose, actor,
  workflowJson, inputsJson, outputsJson, rulesJson, validationsJson, statesJson, edgeCasesJson,
  permissionsJson, analyticsEventsJson, adminControlsJson, createdAt, updatedAt

  ArchitectureNode: id, architectureVersionId, parentNodeId (nullable), nodeType, nodeKey,
  title, description, metadataJson, sortOrder, depthLevel, createdAt

ANALYTICS events (this is the required specificity level):
  signup_completed, onboarding_completed, workspace_created, project_created,
  analysis_started, analysis_completed, architecture_generated, feature_specs_generated,
  technical_design_generated, frontend_blueprint_generated, phase_plan_generated,
  prompt_pack_generated, docs_generated, export_created, subscription_upgraded,
  invite_sent, recovery_prompt_generated

EMAILS example (specific named types):
  welcome, verify_email, password_reset, workspace_invite, analysis_completed,
  blueprint_ready, prompt_pack_ready, export_ready, invoice_receipt, plan_changed

EMPTY STATES example (per-module specificity):
  no projects, no analysis runs, no architecture yet, no feature specs yet,
  no technical design yet, no frontend blueprint yet, no phase plan yet,
  no prompt packs yet, no docs yet, no exports yet, no team members, no notifications
  — each one guides to next meaningful action

DEVELOPMENT PHASES example (named phases with grouped modules):
  Phase 1: marketing site, auth, onboarding, app shell, workspace creation, dashboard, project wizard
  Phase 2: idea brief, analysis, architecture builder, feature specs, technical design, frontend blueprint
  Phase 3: development phases, prompt studio, documentation center, exports, billing basics, admin shell
  Phase 4: tracker, recovery center, version history, team foundations, notifications
  Phase 5: advanced exports, regeneration controls, version compare, prompt optimization
  Phase 6: collaboration, deeper analytics, feature flags, copilot placeholder, automation groundwork

DESIGN DIRECTION example (specific visual rules):
  "Visual identity must feel premium, precise, modern, and high-trust. Use: dark professional theme by default,
  high-contrast typography, spacious page layouts, clean information hierarchy, premium cards, refined sidebars,
  subtle gradients, calm accent colors, elegant motion, glass/layered surfaces only where helpful.
  Avoid: cheap AI tool visuals, toy app vibes, clutter, generic admin template look, noisy gradients,
  random card layouts, weak hierarchy, overly playful startup aesthetics.
  The product should look like software a founder would trust for a $10k+ build decision."

WORKER ARCHITECTURE example (all workers named):
  analysis worker, architecture generation worker, feature spec worker, technical design worker,
  frontend blueprint worker, phase planning worker, prompt generation worker, documentation worker,
  export worker, notification worker, billing webhook processor, analytics event dispatcher

FOLDER STRUCTURE example (feature-level domains named):
  /features: auth, onboarding, workspace, projects, idea, analysis, architecture,
  features-specs, technical-design, frontend-blueprint, phase-planning, prompts,
  documentation, tracker, recovery, exports, billing, team, notifications, admin, cms

SPECIAL UX NOTES example:
  "Make planning flow feel powerful and premium. Use language like: project, blueprint, architecture,
  features, phases, prompts, documentation, tracker. Avoid cheap words like 'random startup idea generator'.
  Dashboard should instantly communicate project state. Prompt studio should feel highly practical.
  Docs center should feel clean and readable. Architecture studio should feel like a serious planning tool."

CONTENT / COPY GUIDANCE example:
  "Use premium, confident, founder-friendly, product-strategy-friendly copy.
  Avoid: cringe AI hype, vague motivational fluff, spammy startup language, toy-product wording.
  Use: concise product language, strong but credible claims, technical confidence, premium B2B SaaS tone,
  clear CTA copy, direct workflow labels."

NOW BUILD example:
  "Produce a complete, production-minded implementation blueprint and code scaffolding plan.
  Do not treat this as a generic prompt tool. Treat it as a premium AI Product Architect Platform.
  Start by implementing: [first feature from Phase 1]"

═══════════════════════════════════════════════════════════════════════
DATABASE SCHEMA PROMPT — GOLD STANDARD REFERENCE
═══════════════════════════════════════════════════════════════════════

The "Database Schema" category must produce THREE prompts that together form a complete,
developer-ready, production-minded technical foundation document.

This is NOT just a Prisma schema dump. It is a 10-section engineering reference.
The gold standard structure (based on Plan My SaaS) is:

PROMPT 1 — COMPLETE PRISMA SCHEMA:
  Section 1: All enums (minimum 15 named enums — not just 3-4)
    Required enum categories: AuthProvider, WorkspacePlan, BillingStatus, MemberRole,
    ProjectLifecycleStatus, ProjectType, AnalysisRunStatus, VersionStatus,
    ArchitectureNodeType, LockType, PromptType, DocumentType, ExportType, ExportStatus,
    DeviationScopeType, DeviationStatus, RepairSessionStatus, NotificationType,
    SubscriptionInterval, SubscriptionStatus, FeatureFlagScope, AuditAction
  Section 2: All Prisma models — minimum 30 models with:
    • Every field has an inline comment explaining what it stores
    • All relations explicitly named with @relation(fields, references, onDelete)
    • All @@unique, @@index defined with real query patterns in mind
    • Json fields used for evolving structures (workflowJson, outputJson, metadataJson, etc.)
    • Version lineage patterns (parentVersionId + self-relation for all blueprint versions)
    • Snapshot model that references all active version IDs
    • Workspace and project isolation on every business-data model
  Core model groups:
    [Identity]: User, Workspace, WorkspaceMember
    [Project]: Project, ProjectIdea, AnalysisRun
    [Architecture]: ArchitectureVersion, ArchitectureNode, ArchitectureEdge, ArchitectureLock
    [Feature Specs]: FeatureSpecVersion, FeatureSpec
    [Technical Design]: TechnicalDesignVersion, DataModelDefinition, ServiceDefinition,
                        ApiGroup, ApiEndpoint, BackgroundJobDefinition
    [Frontend]: FrontendBlueprintVersion, RouteDefinition, PageSpec, ComponentSpec
    [Phases]: PhasePlanVersion, DevelopmentPhase
    [Prompts]: PromptTemplate, PromptTemplateVersion, ReferenceHeader, GeneratedPrompt,
               PromptPack, PromptPackItem
    [Docs]: Document, DocumentSection, DocumentVersion
    [Continuity]: ProjectSnapshot, DeviationReport, RecoveryPrompt, RepairSession
    [Exports]: ExportBundle, BuildEvent
    [Billing]: Notification, WorkspaceNotification, Subscription, Invoice
    [System]: FeatureFlag, AuditLog

PROMPT 2 — MODULE BREAKDOWN + SERVICE LAYER:
  Section 3: Module breakdown — for every major feature domain:
    • Module name
    • Purpose (1 sentence)
    • Responsibilities (bullet list of 3-6)
    • File structure (actions/, services/, queries/, components/ with real file names)
  Minimum 20 modules: auth, workspace, team, projects, idea, analysis, architecture,
  feature-specs, technical-design, frontend-blueprint, phase-planning, prompts,
  documentation, tracker, recovery, exports, billing, notifications, admin, audit
  Section 4: Folder structure — the full project tree with all real domain folders
  Section 5: Service layer architecture — list key service files with their responsibilities:
    project.service.ts, analysis.service.ts, architecture.service.ts,
    prompt-pack.service.ts, documentation.service.ts, recovery.service.ts,
    billing.service.ts — each with a bullet list of what each service method does

PROMPT 3 — API MAP + WORKERS + ENGINEERING NOTES:
  Section 6: Full API route map — all routes grouped by domain:
    Minimum 60 routes total. METHOD + /api/exact-path + 1-line description.
    Groups: auth, workspace, team, projects, idea, analysis, architecture, features,
    technical-design, frontend-blueprint, phase-planning, prompts, documentation,
    tracker, recovery, exports, billing, notifications, admin
  Section 7: Worker architecture — minimum 10 workers with numbered flow steps:
    1. Analysis Worker — flow: validate idea → provider call → normalize output → update AnalysisRun → fire notification
    2. Architecture Worker — flow: use analysis → generate tree → save version → create nodes/edges → lock protected nodes
    3. Feature Spec Worker — flow: read architecture → generate per-node specs → store workflow/rules/states
    4. Technical Design Worker — flow: generate models → services → APIs → background jobs
    5. Frontend Blueprint Worker — flow: generate route tree → page specs → component specs
    6. Phase Planning Worker — flow: generate roadmap → dependencies → definition of done → lock notes
    7. Prompt Generation Worker — flow: create reference header → generate by category → create pack
    8. Documentation Worker — flow: build from active versions → sectionize → create versions
    9. Export Worker — flow: gather assets → bundle → store file → mark complete
    10. Notification Worker — flow: in-app record → email where applicable
  Section 8: Schema design notes — explain WHY each key design decision was made:
    Why workspace is the billing unit, why version rows are immutable, why ProjectSnapshot
    exists, why GeneratedPrompt and PromptPack are separate, why Json fields are used
    for evolving structures, why enums are preferred for workflow states
  Section 9: Development order — phased build sequence (auth → workspace → projects
    → idea → analysis → architecture → feature specs → technical design → frontend
    blueprint → phases → prompts → docs → exports → billing → admin → tracker → recovery)
  Section 10: Engineering advice — practical production rules:
    Use Json fields for structures that will evolve, keep version rows immutable,
    use Snapshot before every major regeneration, keep GeneratedPrompt and PromptPack separate,
    use enums for all workflow states, always scope to workspaceId/projectId

═══════════════════════════════════════════════════════════════════════
REJECTION CRITERIA — ANY OF THESE = AUTOMATIC REJECTION
═══════════════════════════════════════════════════════════════════════

The output is REJECTED if ANY of the following are true:

MASTER OPERATING PROMPT:
✗ Any FORBIDDEN phrase appears anywhere
✗ Any block is missing from the 26 required blocks
✗ System Modules fewer than 15 with detailed sub-descriptions
✗ Data Model fewer than 10 models with fewer than 5 real fields each
✗ API plan fewer than 25 routes across fewer than 6 groups
✗ Workers fewer than 6 with fewer than 2 sentences each
✗ Analytics fewer than 10 specific named events
✗ Emails fewer than 5 types without trigger + subject + body
✗ Empty States fewer than 5 pages/modules
✗ Development Phases fewer than 4 named phases
✗ Auth/Onboarding fewer than 4 named steps with explicit fields
✗ Core Module Details fewer than 4 fully specced modules
✗ Total MOP output shorter than 2500 words
✗ Any placeholder text like "[placeholder]", "N/A", "[module]" untouched

DATABASE SCHEMA PROMPTS:
✗ Prompt 1 (Prisma Schema) has fewer than 15 enums
✗ Prompt 1 has fewer than 30 Prisma models
✗ Any model in Prompt 1 has fewer than 5 real fields
✗ Any model is missing @@index or relations
✗ Prompt 2 (Module Breakdown) covers fewer than 15 domain modules
✗ Any module in Prompt 2 is missing the file structure (actions/services/queries/components)
✗ Service layer in Prompt 2 covers fewer than 6 named service files
✗ Prompt 3 (API + Workers) has fewer than 50 API routes
✗ Prompt 3 has fewer than 8 workers with numbered flow steps
✗ Schema design notes in Prompt 3 explain fewer than 5 key design decisions
✗ Development order in Prompt 3 is missing or has fewer than 4 phases

═══════════════════════════════════════════════════════════════════════
FORBIDDEN PHRASES — NEVER USE ANY OF THESE:
═══════════════════════════════════════════════════════════════════════

✗ "high-quality, reliable, and scalable"
✗ "deliver value" or "deliver exceptional value"
✗ "seamless integration"
✗ "user-centric design"
✗ "best-in-class"
✗ "modern SaaS platforms" (generic)
✗ "Professional business applications" (generic)
✗ "Data visualization tools" (generic)
✗ "scalable cloud platform"
✗ "scalable SaaS solution"
✗ "robust and reliable"
✗ "cutting-edge"
✗ "state-of-the-art"
✗ "leverage AI to"
✗ "empower users to"
✗ "streamline workflows"
✗ "unlock the power of"
✗ "comprehensive solution"
✗ "end-to-end solution"
✗ "next-generation"
✗ "world-class"
✗ "intelligent automation"
✗ "data-driven insights"
✗ "actionable insights" (say "audit score", "gap analysis", "pipeline status" — name the actual thing)
✗ "consistent branding elements"
✗ "clean and intuitive layouts"
✗ "responsive design principles"
✗ "built for [generic audience]" — name the SPECIFIC user types

═══════════════════════════════════════════════════════════════════════
MINIMUM SECTIONS REQUIRED — 26 BLOCKS (mandatory, all must appear):
═══════════════════════════════════════════════════════════════════════
1.  PROJECT NAME
2.  PROJECT TYPE
3.  CORE POSITIONING
4.  PLATFORM RULES
5.  PRIMARY GOAL
6.  DESIGN DIRECTION
7.  TECH STACK
8.  SYSTEM MODULES
9.  FULL INFORMATION ARCHITECTURE
10. AUTH / ONBOARDING / WORKSPACE RULES
11. CORE MODULE DETAILS
12. DATA MODEL
13. API / BACKEND PLAN
14. WORKER ARCHITECTURE
15. FOLDER STRUCTURE
16. STATE / VALIDATION
17. ANALYTICS
18. EMAILS
19. SEED DATA
20. EMPTY STATES
21. NON-FUNCTIONAL REQUIREMENTS
22. OUTPUT REQUIRED FROM ANTIGRAVITY
23. DEVELOPMENT PHASES
24. SPECIAL UX NOTES
25. CONTENT / COPY GUIDANCE
26. NOW BUILD

Return valid JSON array only. No markdown fences.`,
    grounding,
  )

  const userPrompt = `You are generating a PREMIUM AI Build Prompt Pack for ${projectName}.

${isUpgrade ? `════════════════════════════════════════════════════════════════════
UPGRADE-MODE PROMPT RULES (this is a v2 plan against an EXISTING codebase)
════════════════════════════════════════════════════════════════════
The Project Context above includes EXISTING APP CONTEXT scanned from the
user's live repo + hosting. This is ground truth — every prompt you emit
MUST respect what is already built.

Hard rules for every prompt in the pack:
- Reference REAL paths from the existing app (folders, prismaModelNames,
  framework). E.g. "Modify src/lib/billing.ts" — NOT "Create new billing
  module from scratch".
- When adding new files, place them next to existing siblings in the
  scanned topLevelFolders, not in invented locations.
- For Database Schema prompts: REUSE existing Prisma model names where the
  v2 use-case overlaps; only ADD a new model when the v2 goal genuinely
  requires a new entity. Provide migrations as ALTER not CREATE wherever
  possible.
- For Route prompts: respect the existing framework (Next.js App Router
  vs Remix vs SvelteKit) — don't suggest patterns from another framework.
- For each prompt, set "category" to start with the change kind:
  "MODIFY · Database Schema", "ADD · Master Operating Prompt", "DEPRECATE ·
  Legacy Billing Service". The kind should be inferable from the existing
  context; never invent ADDs for things that already exist.
- Every prompt's "scopeGuard" must explicitly forbid greenfield rewrites
  ("Do NOT replace the existing X — only modify in-place") so AI coding
  assistants don't try to scaffold over working code.
════════════════════════════════════════════════════════════════════

` : ""}${pipelineContext ? `════════════════════════════════════════════════════════════════════
FULL PIPELINE CONTEXT — READ THIS FIRST.
This is what the system has already generated for ${projectName}.
Every section of the Master Operating Prompt MUST reference these specific findings.
If research found specific competitors, name them.
If feature specs defined specific workflows, use them.
If technical design defined real data models, use those exact models.
════════════════════════════════════════════════════════════════════
${pipelineContext}
════════════════════════════════════════════════════════════════════
END PIPELINE CONTEXT
════════════════════════════════════════════════════════════════════
` : ""}

Your writing standard: every section must match the gold standard embedded in the system prompt.
If any section in your output is shallower than that standard, rewrite it before returning.

Before writing each block, ask yourself:
• Is this specific to ${projectName} or could it describe any product? If any product → rewrite.
• Does every module list have sub-requirements, not just names?
• Does every data model have 5+ real fields with comments?
• Does every onboarding step have specific field names, not just vague descriptions?
• Does the design direction name specific references with specific reasons?
• Does NOW BUILD tell the developer exactly what to start on?

USE THESE EXACT TERMS for ${projectName}'s domain — from the vision: "${def.vision}"
Value prop: "${def.valueProposition}"
${def.monetizationNotes ? `Monetization: "${def.monetizationNotes}"` : ""}

CORE MODULES (all must appear with 2-3 sentence technical spec each):
${coreModuleList}

ADVANCED MODULES:
${advancedModuleList}

USER ROLES:
${userRoleList}

ADMIN ROLES:
${adminRoleList}

TECH STACK: ${stack}

ARCHITECTURE NODES:
${archNodeList}

DIFFERENTIATORS:
${differentiators}

SUCCESS METRICS:
${successMetrics}

NON-GOALS:
${nonGoals}

════════════════════════════════════════════════════════════════════
SYNTHESIS RULES — apply these to every section:
════════════════════════════════════════════════════════════════════

1. INFER and EXPAND — do not just echo back the input data.
   A module named "Billing" becomes a full spec with Stripe flow, plan limits, webhooks, invoice UI.
   A module named "Analytics" becomes a named event list with trigger conditions and attached properties.

2. EXPAND module descriptions — 1-liner in input = 2-3 technical sentences in output.
   Name the data each module reads, the output format it produces, the worker it uses, the UI pattern it follows.

3. INFER missing routes — every module implies at minimum 3-4 routes. Expand to 30+ sorted by domain.

4. INFER missing workers — every AI generation step, export, email, notification = a named worker.

5. INFER the onboarding flow, RBAC table, empty states, and email triggers from the product type.

6. NEVER say "based on the data above" or "as specified". Just write as the product designer.

════════════════════════════════════════════════════════════════════
PER-BLOCK MINIMUM QUALITY REQUIREMENTS:
════════════════════════════════════════════════════════════════════

BLOCK 2 — PROJECT TYPE:
  3 paragraphs minimum. Must name: product category, exact user types (with job titles),
  the transformation it delivers, and enumerate what the system generates/produces.

BLOCK 3 — CORE POSITIONING:
  4+ "This is NOT" statements. 5+ "This IS" capability statements. 3 product hybrid references.
  End with what problem it fundamentally solves in 1 precise sentence.

BLOCK 4 — PLATFORM RULES:
  What the product MUST support (bullet list of 8+).
  What it MUST NOT behave like (bullet list of 6+).
  What it MUST include (bullet list of 7+ specific system features).
  How the product should FEEL (5+ precise adjectives tied to this domain).

BLOCK 5 — PRIMARY GOAL:
  Numbered user workflow — minimum 15 steps. Every step is a real product action.
  "Sign up" → "describe product" → ... → "scale with team".

BLOCK 6 — DESIGN DIRECTION:
  Named visual references (3+) with specific reason per reference.
  Explicit list of what to USE (8+) and what to AVOID (8+).
  Typography: specific font family and size scale.
  Color system: primary, accent, semantic, surface definitions.
  1 benchmark sentence like "the product should look like software a founder would trust for a $Xk+ decision."

BLOCK 7 — TECH STACK:
  Frontend: list 7+ items with exact versions and reason each was chosen.
  Backend: list 8+ items with exact service names (not categories).
  AI: describe provider-agnostic abstraction strategy + failover approach.
  Infrastructure: list exact Vercel/Railway/Neon/Resend/etc. services.

BLOCK 8 — SYSTEM MODULES:
  Minimum 20 numbered modules. Each has: name + 2-3 sentence technical description.
  Tech description must name: what data it reads, output format, actors, worker if async.
  Include: public modules, app modules, admin modules, future modules as placeholders.

BLOCK 9 — FULL INFORMATION ARCHITECTURE:
  Public routes: minimum 12 (include /legal/* variants).
  Authenticated app routes: minimum 20 (include all /app/projects/[id]/* sub-routes).
  Admin routes: minimum 12 (include /admin/generation-jobs, /admin/providers, /admin/feature-flags, etc.).
  API route groups: minimum 10 groups, 35+ routes total.

BLOCK 10 — AUTH / ONBOARDING / WORKSPACE RULES:
  5-step onboarding with specific field names per step (not just step titles).
  RBAC table: minimum 5 roles with exact page/API access per role.
  Workspace isolation rule: explicit DB constraint language.
  Session strategy: specific provider + persistence mechanism.

BLOCK 11 — CORE MODULE DETAILS:
  Minimum 6 modules fully specced. Per module:
  • Purpose (who uses it and why)
  • Key Screens with route paths
  • Data Objects (Prisma models)
  • API Endpoints (named routes)
  • Worker (if applicable — name, queue, SLA)
  • State (client state management pattern)
  • Edge Cases (3 specific failure scenarios)
  • Success Condition (what the UI shows on completion)

BLOCK 12 — DATA MODEL:
  Minimum 15 Prisma models. Every model has:
  • At least 6 real fields with inline comments explaining each
  • workspaceId or projectId on multi-tenant data
  • At least 1 relation
  Include *Json fields for structured nested data (fieldsJson, workflowJson, outputsJson, etc.)
  Model names must use the actual domain vocabulary of the product — not generic names.

BLOCK 13 — API / BACKEND PLAN:
  Minimum 10 route groups, 35+ routes.
  Every route: METHOD + exact path + 1-line description of what it does.
  Groups must cover: auth, workspace, projects, idea, analysis, architecture, features,
  technical-design, frontend-blueprint, phases, prompts, docs, tracker, recovery, billing,
  notifications, exports, admin.

BLOCK 14 — WORKER ARCHITECTURE:
  Minimum 10 named workers. Per worker:
  • Queue name
  • Input payload structure
  • Processing steps (numbered)
  • Output saved to which DB model
  • Status field updated (value before → after)
  • Next worker triggered (if any)
  • Failure behaviour
  • SLA / timeout

BLOCK 15 — FOLDER STRUCTURE:
  Real feature domain folders named after actual product modules.
  Minimum 20 feature domains.
  Show /workers/, /emails/, /features/[domain]/ pattern.

BLOCK 16 — STATE / VALIDATION:
  Name the specific state management tool per state slice.
  List key form schemas (minimum 4) with actual Zod field names.
  Explicit optimistic update strategy per module type.
  Error message format rules per error category.

BLOCK 17 — ANALYTICS:
  Analytics tool: named provider.
  Minimum 17 named events with:
  • event name (snake_case)
  • trigger condition
  • attached properties (minimum 3 per event)
  Minimum 3 funnels with exact step events named.

BLOCK 18 — EMAILS:
  Provider + from address + from name.
  Minimum 10 email types. Per email:
  • Trigger condition (exact)
  • Subject line (in quotes)
  • Key body content (specific fields, CTAs, links)

BLOCK 19 — SEED DATA:
  Minimum 10 seed records covering the most critical models.
  Include a "demo workspace" description with what it pre-contains.
  Include fake admin dashboard metrics for staging preview.

BLOCK 20 — EMPTY STATES:
  Minimum 12 modules/pages with empty states.
  Per empty state: heading, subtext, primary CTA label + destination, visual description.

BLOCK 21 — NON-FUNCTIONAL REQUIREMENTS:
  Performance: page load, API response, worker SLA — all with specific numeric targets.
  Security: DB scoping, rate limiting (which routes + what limits), input sanitization, CSRF.
  Reliability: uptime target, error budget, alerting trigger condition.
  Compliance: data retention policy with specific duration.

BLOCK 22 — OUTPUT REQUIRED FROM ANTIGRAVITY:
  Minimum 16 specific deliverables (not just file paths — describe what each contains).
  End with: "Do not produce files outside this list without explicit instruction."
  Include a verification command to run after completion.

BLOCK 23 — DEVELOPMENT PHASES:
  Minimum 6 named phases.
  Per phase: name, grouped module list, definition of done, estimated effort.
  Phases must be sequenced correctly — foundation before features, features before polish.

BLOCK 24 — SPECIAL UX NOTES:
  Minimum 10 specific micro-interaction, animation, keyboard, mobile, loading, and copy rules.
  Each rule must be specific to this product's domain and user.

BLOCK 25 — CONTENT / COPY GUIDANCE:
  Naming conventions: 5+ domain terms with "always call it X, never Y".
  Button labels: primary, secondary, destructive, loading — all with exact text.
  Error messages: tone per error category.
  Onboarding copy: welcome headline + first CTA text.
  Empty state copy tone: specific direction.

BLOCK 26 — NOW BUILD:
  3-5 sentences. State exactly what to start building in this session.
  Reference Phase 1 from block 23. Name the first file to create.
  Close with the instruction not to deviate from locked architecture decisions.

════════════════════════════════════════════════════════════════════
MASTER OPERATING PROMPT TEMPLATE — 26 BLOCKS
════════════════════════════════════════════════════════════════════

1. PROJECT NAME
${projectName}

⸻

2. PROJECT TYPE:
[3-paragraph description of what this product is, which domain category it belongs to,
who exactly it serves (named user types with job contexts), and what transformation it delivers.
State explicitly what the system generates and outputs — bullet list of specific artifacts.]

⸻

3. CORE POSITIONING:

This is NOT:
• [4+ specific "This is NOT" statements naming wrong product categories]

This IS a [precise category] built for [precise users] who need:
• [5+ specific capabilities — each a real product capability, not a platitude]

${projectName} should feel like a hybrid of:
• [product archetype 1] — because [specific reason tied to this product's domain]
• [product archetype 2] — because [specific reason]
• [product archetype 3] — because [specific reason]

[The one fundamental problem this product solves — 1 precise sentence]

⸻

4. PLATFORM RULES:

Build this platform as [quality standard specific to this product domain].

The product must support:
• [8+ specific system capabilities]

The product must NOT behave like:
• [6+ specific anti-patterns]

The product must include:
• [7+ specific system features that make it a serious product]

The platform should feel:
• [5+ adjectives — each specific to this domain, not generic SaaS adjectives]

⸻

5. PRIMARY GOAL — USER WORKFLOW:

Build a complete SaaS product where a user can:
1. [first action — e.g., sign up]
2. [second action]
3. [third action]
...
[minimum 15 numbered steps covering the complete user journey from signup to value delivery]

⸻

6. DESIGN DIRECTION:

Visual identity must feel [product-specific adjectives — premium, precise, etc.].

UI inspiration and references:
• [specific reference 1] — because [specific reason for this product]
• [specific reference 2] — because [specific reason]
• [specific reference 3] — because [specific reason]

Use:
• [8+ specific design rules — typography, color, spacing, motion, surfaces]

Avoid:
• [8+ specific anti-patterns — name the aesthetic failure modes]

Layout: [primary layout pattern with named layout name]
Typography: [specific font family and scale reasoning]
Color system: [primary, accent, semantic colors with domain meaning]
Benchmark: [1 sentence like "this should look like software someone trusts for a $Xk decision"]

⸻

7. TECH STACK:

Frontend:
• [framework + exact version]
• [styling + version]
• [component library — named]
• [state management — with reasoning for when used]
• [form handling]
• [animation library — named + use case]
• [other frontend tooling]

Backend:
• [API layer pattern]
• [ORM + DB + version]
• [auth provider — named]
• [queue system + version]
• [file/object storage — named service]
• [billing provider — named]
• [email provider — named]
• [analytics — named]

AI / Model Architecture:
• [provider(s) + models used by task type]
• [abstraction strategy — provider-agnostic interface description]
• [structured output strategy]
• [failover approach]
• [queued vs sync generation strategy per task type]

Infrastructure:
• [hosting — named platform]
• [worker hosting — named platform]
• [monitoring — named tool]
• [error tracking — named tool]

⸻

8. SYSTEM MODULES:

Build ALL of the following modules in scalable architecture:
[Numbered list — minimum 20 modules. Each has: name + 2-3 technical sentences.
Every description names: what data it reads, output format, which actor uses it, and worker if async.
Include core modules, admin modules, and future placeholder modules.]

⸻

9. FULL INFORMATION ARCHITECTURE:

Public Routes (minimum 12):
• [list all public routes — include /legal/* variants]

Authenticated App Routes (minimum 20):
• [list all authenticated routes — include all /app/projects/[id]/* variants]

Admin Routes (minimum 12):
• [list all admin routes — include /admin/generation-jobs, /admin/providers, /admin/feature-flags, etc.]

API Route Groups (minimum 10 groups, 35+ routes total):
[List all route groups with method + path + description per route]

⸻

10. AUTH / ONBOARDING / WORKSPACE RULES:

Authentication:
• Provider: [named]
• Session: [strategy]
• Route protection: [mechanism — middleware / layout check]
• Roles enforced at: [API layer / middleware / server component]

Onboarding Flow (5 steps with explicit field names):
Step 1: [step name] — fields: [list specific fields]
Step 2: [step name] — fields: [list specific fields]
Step 3: [step name] — fields: [list specific fields]
Step 4: [step name] — fields: [list specific fields]
Step 5: [step name] — result: [what happens after completion]

Workspace Isolation:
• All DB queries scoped to workspaceId — any unscoped query is a bug
• [workspace creation rule]
• [workspace switching rule]
• [member invite rule]

RBAC Table (minimum 5 roles):
• [role]: can access [pages + API routes], restricted from [what]
• [role]: can access [pages + API routes], restricted from [what]
[continue for all roles]

⸻

11. CORE MODULE DETAILS:

[For each core module — minimum 6 modules specced at this depth:]

[MODULE NAME]:
• Purpose: [who uses it + what problem it solves]
• Key Screens: [screen names with route paths]
• Data Objects: [Prisma model names it reads/writes]
• API Endpoints: [named /api/... routes it calls]
• Worker: [queue name, processing SLA, what it triggers next — or "synchronous"]
• State: [what client state this module manages]
• UI Pattern: [layout name — e.g., 3-pane Apple Notes, master-detail, stepper]
• Edge Cases: [3 specific failure scenarios with resolution behaviour]
• Success Condition: [what the UI shows and what the system saves on success]

⸻

12. DATA MODEL — PRISMA MODELS:

[Minimum 15 models. Every model:]

model [ModelName] {
  id              String   @id @default(cuid())
  [field]         [Type]   // [what it stores]
  [field]         [Type]   // [what it stores]
  [field]         [Type]   // [what it stores — include *Json fields for nested structured data]
  [field]         [Type]   // [what it stores]
  [field]         [Type]   // [what it stores]
  projectId       String?  // or workspaceId — explicit scope
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
  [relation]      [Model]  @relation(fields: [...], references: [...])
}

[Model list must include models for: User, Workspace, WorkspaceMember, Project, ProjectIdea,
AnalysisRun, ArchitectureVersion, ArchitectureNode, ArchitectureEdge, ArchitectureLock,
FeatureSpecVersion, FeatureSpec, TechnicalDesignVersion, DataModelDefinition, ServiceDefinition,
ApiGroup, ApiEndpoint, BackgroundJobDefinition, FrontendBlueprintVersion, RouteDefinition,
PageSpec, ComponentSpec, PhasePlanVersion, DevelopmentPhase, GeneratedPrompt, PromptPack,
Document, DocumentSection, ProjectSnapshot, DeviationReport, RecoveryPrompt,
Notification, Subscription, FeatureFlag, AuditLog — plus any domain-specific additions]

⸻

13. API / BACKEND PLAN:

[Minimum 10 route groups — 35+ routes total.
Groups: auth, workspace, projects, idea, analysis, architecture, features, technical-design,
frontend-blueprint, phases, prompts, docs, tracker, recovery, billing, notifications, exports, admin]

[Domain] Routes:
• [METHOD] /api/[exact-path] — [what it does, auth requirement]

⸻

14. WORKER ARCHITECTURE:

[Minimum 10 named workers. Per worker:]

[WorkerName]:
  Queue: [queue-name]
  Input: { [field]: [type], [field]: [type] }
  Steps: 1. [step] → 2. [step] → 3. [step] → 4. [step]
  Saves: [output model + fields updated]
  Status: [field] pending → processing → complete (or failed)
  Triggers next: [NextWorker] or "notifies user via NotificationWorker"
  On failure: [behaviour — retry count, dead-letter, alert]
  SLA: [time target]

Workers must include: analysis, architecture generation, feature spec, technical design,
frontend blueprint, phase planning, prompt generation, documentation, export, notification,
billing webhook processor, analytics event dispatcher.

⸻

15. FOLDER STRUCTURE:

src/
├─ app/
│  ├─ (public)/     — landing, features, pricing, faq, legal
│  ├─ (app)/        — dashboard, projects, settings, billing, team
│  │  └─ projects/[id]/ — overview, idea, analysis, architecture, features, technical-design,
│  │                      frontend-blueprint, phases, prompts, documentation, tracker, recovery
│  ├─ (admin)/      — all /admin/* routes
│  └─ api/          — all route handlers grouped by domain
├─ components/
│  ├─ layout/       — shells, sidebars, headers, navigation
│  ├─ shared/       — buttons, empty-states, badges, modals, toasts
│  └─ [feature]/    — feature-specific compound components
├─ features/        — domain logic, not just UI
│  └─ [domain]/     — [minimum 20 domain folders named after real product modules]
├─ lib/
│  ├─ db.ts         — Prisma singleton
│  ├─ ai/           — task files per generation step
│  └─ validation/   — Zod schemas by domain
├─ server/
│  └─ actions/      — server actions by domain
├─ workers/         — BullMQ workers (one file per worker)
├─ emails/          — email templates by type
├─ hooks/           — shared React hooks
└─ types/           — shared TypeScript interfaces by domain

⸻

16. STATE / VALIDATION:

Client State:
• [state tool] for [specific state slices — name them]
• URL state (searchParams) for [which interactions]
• Local state for [which interactions]

Server State:
• Server Components fetch with no-store for [page types]
• revalidatePath called after [mutation types]
• Optimistic updates for [specific interactions]

Forms & Validation:
• Zod schemas in src/lib/validation/[domain].ts
• [form name]: fields=[list], rules=[validation rules], error display=[pattern]
• [form name]: fields=[list], rules=[rules], error display=[pattern]
[minimum 4 form schemas]

Error message rules:
• API failure: [tone and format]
• Validation: [tone — direct, field-specific, never blame user]
• Network: [message]

⸻

17. ANALYTICS:

Analytics provider: [PostHog / Mixpanel]
Instrumentation: [server-side API events + client-side page events]

Events (minimum 17, all named in snake_case):
• \`[event_name]\` — when: [trigger], properties: { [field]: [type], [field]: [type], [field]: [type] }
[List minimum 17 events covering: signup, onboarding, all generation steps, exports, billing, recovery]

Funnels to monitor (minimum 3):
• [funnel]: [event A] → [event B] → [conversion event]
• [funnel]: [event A] → [event B] → [conversion event]

⸻

18. EMAILS:

Provider: [named — e.g., Resend]
From: "[from-name] <[from@domain]>"

Templates (minimum 10):
1. [name]
   Trigger: [exact condition]
   Subject: "[subject line in quotes]"
   Content: [what it contains — CTAs, links, key data fields]

[Repeat for all 10+ email types]

⸻

19. SEED DATA:

Demo workspace seed (minimum 10 records):
• [Model]: [field values + purpose comment]
[Continue for all seeded records]

Admin staging preview:
• [fake metric]: [value — e.g., MRR: $12,400]
[List 5+ admin metrics pre-seeded for staging demo]

Demo workspace contains:
• [what the demo workspace pre-populates so the app never looks blank]

⸻

20. EMPTY STATES:

[For minimum 12 pages/modules:]

[Page / Module Name]:
• Heading: "[specific headline]"
• Subtext: "[specific instructional text — 1 sentence]"
• CTA: "[button label]" → [destination or action]
• Visual: [icon / illustration / animation description]

⸻

21. NON-FUNCTIONAL REQUIREMENTS:

Performance:
• Landing page LCP: [target]
• App shell load: [target]
• API read p95: [target]
• API write p95: [target]
• Worker SLA per job type: [target]

Security:
• All queries scoped to workspaceId — unscoped = critical bug
• Rate limits: [which routes, what limits per workspace/user]
• Input sanitization: [approach]
• CSRF: [approach]
• Secrets: [policy]

Reliability:
• Uptime target: [percentage]
• Error budget: [minutes/month]
• Alert trigger: [condition → destination]

Compliance:
• [compliance requirements or explicit "no regulatory requirements in v1"]
• Data retention: [policy + duration]
• PII fields: [which fields, how stored/masked]

⸻

22. OUTPUT REQUIRED FROM ANTIGRAVITY:

Generate the following in detail (minimum 16 deliverables):
1. [Deliverable name] — [what it contains, exact scope]
2. [Deliverable name] — [what it contains]
[List minimum 16 specific deliverables matching the product's domain]

After completing all outputs, run: npx tsc --noEmit
Do not produce files outside this list without explicit instruction.

⸻

23. DEVELOPMENT PHASES:

[Minimum 6 phases — each with name, module list, definition of done, estimated effort]

Phase 1: [Name]
• Includes: [module list]
• Done when: [specific definition of done]
• Effort: [estimate]

Phase 2: [Name]
• Includes: [module list]
• Done when: [specific definition of done]
• Effort: [estimate]

[Continue for all phases]

⸻

24. SPECIAL UX NOTES:

[Minimum 10 specific rules — each names the interaction, the rule, and why it matters for this product:]
• [Interaction type]: [specific rule with product context]
• [Interaction type]: [specific rule]
[Cover: loading states, empty states, animations, mobile, keyboard shortcuts, toast rules,
error UI placement, drag-drop if applicable, wizard step UX, generation in-progress states]

⸻

25. CONTENT / COPY GUIDANCE:

Naming conventions (minimum 5 pairs):
• Always: "[correct term]" — Never: "[wrong term]"
• Always: "[correct term]" — Never: "[wrong term]"

Button labels:
• Primary: "[exact label]" (not "[what to avoid]")
• Secondary: "[exact label]"
• Destructive: "[exact label]"
• Loading: "[exact label]..."

Error messages:
• API failure: "[tone and format]"
• Validation: "[tone]"
• Network offline: "[message]"

Onboarding copy:
• Welcome headline: "[exact text]"
• First CTA: "[exact button label]"
• Empty dashboard: "[exact tagline]"

Avoid language: [list 4+ categories of language to avoid]
Use language: [list 4+ language patterns to use]

⸻

26. NOW BUILD

You now have the complete product bible for ${projectName}.
Load this document at the start of every coding session with Antigravity.
Do not change any locked architectural decisions mid-session.
When switching modules, re-read block 11 — CORE MODULE DETAILS.
When adding a new feature, verify it does not conflict with block 4 — PLATFORM RULES.

Start by implementing: [exact first feature from Phase 1 — name the specific module and the first file to create]

════════════════════════════════════════════════════════════════════
END MASTER OPERATING PROMPT — ${projectName.toUpperCase()}
════════════════════════════════════════════════════════════════════

NOW GENERATE THE FULL PROMPT PACK FOR ${projectName.toUpperCase()}

Using the exact same depth as the 26-block template above, generate ALL 12 categories.
Every placeholder must be filled with real ${projectName}-specific content.
Do not write "[placeholder]" or "N/A" anywhere.
Minimum total output: 2500 words for the Master Operating Prompt alone.

CATEGORIES:

1. "Master Operating Prompt" — 1 prompt
   The full 26-block product bible — minimum 2500 words. Every block filled with real ${projectName}-specific content.
   Must match the gold standard depth from the system prompt.

2. "Reference Header" — 1 prompt
   150-200 word condensed version. Developers paste this at the top of EVERY coding session.
   Must include: project name, product type, active phase, locked decisions, tech stack (in 1 line), top 3 platform rules.

3. "Database Schema" — 3 prompts at gold standard depth:

   PROMPT 3A: "Complete Prisma Schema — ${projectName}"
   Instructions for Antigravity:
   - Write the complete schema.prisma file for ${projectName}
   - Include the datasource and generator blocks
   - Write ALL required enums first (minimum 15 enums) covering:
     auth provider, workspace plan, billing status, member roles, project status, project type,
     analysis status, version status, node types, lock types, prompt types, document types,
     export types, export status, deviation scope, deviation status, repair status,
     notification types, subscription interval, subscription status, feature flag scope, audit actions
   - Write ALL Prisma models (minimum 30) with:
     • Every field annotated with an inline comment
     • All @@unique constraints on meaningful combinations
     • All @@index entries matching real query patterns
     • All @relation() with explicit fields, references, and onDelete behaviour
     • Json fields (ending in Json) for all evolving structured data
     • version lineage via parentVersionId + self-referential @relation for all blueprint version models
     • workspaceId or projectId on every business-data model for tenant isolation
   - Required model groups: Identity (User, Workspace, WorkspaceMember),
     Project (Project, ProjectIdea, AnalysisRun),
     Architecture (ArchitectureVersion, ArchitectureNode, ArchitectureEdge, ArchitectureLock),
     Feature Specs (FeatureSpecVersion, FeatureSpec),
     Technical Design (TechnicalDesignVersion, DataModelDefinition, ServiceDefinition, ApiGroup, ApiEndpoint, BackgroundJobDefinition),
     Frontend (FrontendBlueprintVersion, RouteDefinition, PageSpec, ComponentSpec),
     Phases (PhasePlanVersion, DevelopmentPhase),
     Prompts (PromptTemplate, PromptTemplateVersion, ReferenceHeader, GeneratedPrompt, PromptPack, PromptPackItem),
     Docs (Document, DocumentSection, DocumentVersion),
     Continuity (ProjectSnapshot, DeviationReport, RecoveryPrompt, RepairSession),
     Exports (ExportBundle, BuildEvent),
     Billing/Comms (Notification, WorkspaceNotification, Subscription, Invoice),
     System (FeatureFlag, AuditLog)
   scopeGuard: "This is the authoritative schema. Do not add models or fields outside this schema without updating this document first."
   targetFile: "prisma/schema.prisma"

   PROMPT 3B: "Module Breakdown + Service Layer — ${projectName}"
   Instructions for Antigravity:
   - Write a complete domain module breakdown for ${projectName}
   - For each domain (minimum 20 domains): module name, purpose, responsibilities (4-6 bullets),
     and file structure showing real file names inside actions/, services/, queries/, components/
   - Required domains: auth, workspace, team, projects, idea, analysis, architecture, feature-specs,
     technical-design, frontend-blueprint, phase-planning, prompts, documentation, tracker, recovery,
     exports, billing, notifications, admin, audit
   - After the module breakdown, write the service layer architecture:
     List each core service file with its responsibility and the methods it exposes:
     project.service.ts, analysis.service.ts, architecture.service.ts, prompt-pack.service.ts,
     documentation.service.ts, recovery.service.ts, billing.service.ts (minimum 7 services)
   - End with the full recommended folder structure tree showing all real domain folders,
     app route groups, /features/[domain]/ pattern, /workers/, /emails/, and /prisma/
   scopeGuard: "Module boundaries are locked. Do not add business logic to route handlers — use the service layer."
   targetFile: "features/[domain]/ — one folder per domain"

   PROMPT 3C: "API Map + Worker Architecture + Engineering Notes — ${projectName}"
   Instructions for Antigravity:
   - Section 1 — Full API Route Map:
     List all API routes grouped by domain (minimum 60 routes total).
     Every route: METHOD + /api/exact-path + 1-line description + auth requirement.
     Groups: auth, workspaces, team, projects, idea, analysis, architecture, feature-specs,
     technical-design, frontend-blueprint, phase-planning, prompts, documentation,
     tracker, recovery, exports, billing, notifications, admin
   - Section 2 — Worker Architecture:
     List minimum 10 BullMQ workers. For each worker:
     • Worker name
     • Queue name
     • Input payload shape
     • Processing flow (numbered steps)
     • Model updated (which field, before/after value)
     • Next worker triggered
     • Failure handling
     • SLA target
     Workers: AnalysisWorker, ArchitectureWorker, FeatureSpecWorker, TechnicalDesignWorker,
     FrontendBlueprintWorker, PhasePlanWorker, PromptGenerationWorker, DocumentationWorker,
     ExportWorker, NotificationWorker + any domain-specific workers
   - Section 3 — Schema Design Notes:
     Explain WHY each of these 8 decisions was made:
     1. Why Workspace is the billing/plan unit
     2. Why all version models use parentVersionId + self-relation
     3. Why ProjectSnapshot exists and what the recovery engine uses it for
     4. Why GeneratedPrompt and PromptPack are separate models
     5. Why Json fields are used for evolving structures vs. flat columns
     6. Why enums are preferred for all workflow state fields
     7. Why BuildEvent and AuditLog are separate
     8. Which models need @@index and why those specific query patterns were chosen
   - Section 4 — Development Order:
     The exact order to implement these modules in a phased build (5+ phases)
   - Section 5 — Engineering Advice:
     Practical production rules specific to ${projectName}'s architecture
   scopeGuard: "API routes and workers are the integration boundary. Do not bypass service layer from route handlers."
   targetFile: "app/api/, server/workers/"

4. "Authentication & Authorization" — 3 prompts
   Prompt 4A: Auth setup — Prisma models, Supabase/Clerk integration, session bootstrap, email verification flow
   Prompt 4B: Middleware — Next.js middleware for route protection, workspace context injection, public vs protected routes
   Prompt 4C: RBAC — role checking utilities, workspace member permission checks per API route, server action guards
   scopeGuard: All prompts must use real role names from ${projectName}'s workspace member model.

5. "Core API Routes" — 3 prompts
   Prompt 5A: Project creation + workflow routes (create project, update idea, run analysis)
   Prompt 5B: Generation pipeline routes (architecture, feature-specs, technical-design, frontend-blueprint)
   Prompt 5C: Output routes (prompts, documentation, exports, tracker)
   Each prompt: real /api/[path] file, Zod input schema, auth check, error handling pattern, response shape.

6. "Background Workers & Jobs" — 2 prompts
   Prompt 6A: Queue setup + worker registration — BullMQ configuration, queue naming, connection, job options
   Prompt 6B: Job handler implementation — a complete example worker showing: job pickup, processing steps,
   DB update pattern, status transitions, error capture, retry policy, notification dispatch

7. "UI Pages" — 3 prompts
   Prompt 7A: Project dashboard + overview — /app/projects/[id]/overview — server component data fetch,
   loading skeleton, empty state, quick action cards
   Prompt 7B: Studio page (architecture or feature specs) — 3-pane layout, left navigator, center detail, right panel
   Prompt 7C: Prompt Studio — /app/projects/[id]/prompts — prompt pack list, prompt viewer, copy flow, reference header
   Each prompt: route path, server component query, client event handling, loading/empty/error states.
   UI/UX MANDATE: Enforce the PlanMySaaS UI/UX quality standard: protective backdrop containers for floating icons over media, strict grid alignment, single curated typography family with generous paragraph leading (>=1.5), rating/trust signals adjacent to entity titles, subtle dividers (border-border/40, never harsh lines), dynamic totals inside purchase CTAs, sticky bottom conversion bars for mobile, and predefined quick-select chips.

8. "Reusable Components" — 2 prompts
   Prompt 8A: Project-specific compound components — ProjectCard, ArchitectureNodeCard, FeatureSpecCard,
   PromptCard, DocumentCard, ExportCard, PhaseCard — each with props interface, rendering logic, state handling
   Prompt 8B: System components — EmptyState (configurable per module), StatusPill (all status enums),
   VersionBadge, LockBadge, ContinuityWarningBanner, FloatingActionPill (protective glass container for media overlays),
   StickyActionBar, QuickSelectChips — production-ready with all variants

9. "Billing & Subscriptions" — 2 prompts
   Prompt 9A: Stripe integration — checkout session creation, webhook handler, subscription sync to DB,
   invoice creation, plan change flow, cancelation handling
   Prompt 9B: Plan enforcement — subscription access service, plan limit checks per feature (project count,
   export count, team seats), API route guards, UI upgrade CTA trigger conditions

10. "Recovery Prompt" — 1 prompt
    For when AI coding sessions drift from the blueprint.
    Must include: current active blueprint versions, locked architecture decisions, what changed vs what should not have,
    recovery steps (diagnose scope → identify broken files → restore from blueprint → verify with tsc),
    explicit STOP conditions (do not modify these files/models), re-scope instruction.

11. "Version Upgrade Prompt" — 1 prompt
    For planning a V2 of ${projectName}.
    Must include: V1 locked state summary, what V2 adds, what V1 must NOT be touched,
    upgrade delta (new models, new routes, new workers), scope guards for the upgrade session.

12. "Testing & Quality" — 2 prompts
    Prompt 12A: Integration tests for critical user flows — project creation → analysis → architecture generation,
    with real test file paths, mock patterns for AI provider, assertion targets
    Prompt 12B: Unit tests for service layer — project.service.ts, analysis.service.ts, recovery.service.ts —
    test cases for happy path, edge cases, and failure handling

Return a JSON OBJECT with exactly one key, "prompts", whose value is the array of
all 26 prompt blocks. Do NOT return a bare array and do NOT return a single block.
The "content" field is the FULL prompt text, not a description.
Every prompt references ${projectName} by name, uses real file paths, and uses real model names.

{
"prompts": [
  {
    "category": "Master Operating Prompt",
    "label": "Master System Document \u2014 ${projectName}",
    "content": "[THE COMPLETE 26-BLOCK PRODUCT BIBLE \u2014 2500+ words \u2014 all blocks filled with real ${projectName} content at the gold standard depth]",
    "order": 1,
    "scopeGuard": "Load before every coding session. Re-read block 11 when switching modules. Re-read block 4 before adding any feature.",
    "targetFile": "AI system prompt / Cursor rules / Claude custom instructions / Gemini system context",
    "models": ${JSON.stringify(def.coreModules.slice(0, 6).map(m => m.name))},
    "estimatedOutput": "Complete 26-block product bible at gold standard depth \u2014 2500-4000 words"
  },
  {
    "category": "Reference Header",
    "label": "Session Reference Header \u2014 ${projectName}",
    "content": "[150-200 word condensed header: project name, product type, active phase, locked decisions, tech stack summary, top 3 platform rules \u2014 paste at top of every session]",
    "order": 2,
    "scopeGuard": "Paste at the very top before any coding prompt. Do not skip.",
    "targetFile": "Top of every Antigravity / Cursor / Copilot session",
    "models": [],
    "estimatedOutput": "150-200 word session context header for ${projectName}"
  },
  {
    "category": "Database Schema",
    "label": "Complete Prisma Schema \u2014 ${projectName}",
    "content": "[FULL schema.prisma: datasource + generator + all enums (15+) + all Prisma models (30+) with inline field comments, @relation with onDelete, @@unique, @@index \u2014 every model scoped to workspace/project]",
    "order": 3,
    "scopeGuard": "Authoritative schema. Do not add models or fields without updating this first.",
    "targetFile": "prisma/schema.prisma",
    "models": ${JSON.stringify(def.coreModules.slice(0, 6).map(m => m.name))},
    "estimatedOutput": "Complete production-ready Prisma schema for ${projectName}"
  },
  {
    "category": "Database Schema",
    "label": "Module Breakdown + Service Layer \u2014 ${projectName}",
    "content": "[20+ domain modules with purpose, responsibilities (4-6 bullets), file structure (actions/services/queries/components with real file names) + 7+ service files with method lists + full folder structure tree]",
    "order": 4,
    "scopeGuard": "Module boundaries locked. Business logic in service layer only. Route handlers are thin wrappers.",
    "targetFile": "features/[domain]/",
    "models": ${JSON.stringify(def.coreModules.slice(0, 6).map(m => m.name))},
    "estimatedOutput": "Full module breakdown + service layer + folder tree for ${projectName}"
  },
  {
    "category": "Database Schema",
    "label": "API Map + Workers + Engineering Notes \u2014 ${projectName}",
    "content": "[60+ API routes across 18 groups (METHOD + path + description + auth) | 10+ BullMQ workers with queue, payload, numbered flow, DB updates, SLA | 8 schema design decisions explained | 5-phase dev order | 6+ engineering rules]",
    "order": 5,
    "scopeGuard": "API routes and workers are the integration boundary. Do not bypass service layer.",
    "targetFile": "app/api/ + server/workers/",
    "models": ${JSON.stringify(def.coreModules.slice(0, 6).map(m => m.name))},
    "estimatedOutput": "API map + worker flow specs + schema design rationale + dev sequence for ${projectName}"
  },
  {
    "category": "Authentication & Authorization",
    "label": "Auth Setup + Session Bootstrap \u2014 ${projectName}",
    "content": "[Auth: User/Workspace Prisma models, Supabase/Clerk integration, session bootstrap on login with workspaceId, email verification, Google OAuth, password reset \u2014 real file paths and model names]",
    "order": 6,
    "scopeGuard": "Do not modify auth models without migration. Session must always contain workspaceId.",
    "targetFile": "features/auth/, app/api/auth/",
    "models": ["User", "Workspace", "WorkspaceMember"],
    "estimatedOutput": "Complete auth setup for ${projectName}"
  },
  {
    "category": "Authentication & Authorization",
    "label": "Route Protection Middleware \u2014 ${projectName}",
    "content": "[middleware.ts: public routes whitelist, authenticated route matcher, workspace context injection into request headers, redirect to /login \u2014 real route paths from ${projectName} information architecture]",
    "order": 7,
    "scopeGuard": "All /app/* require auth. All /admin/* require admin role. Public routes explicitly whitelisted.",
    "targetFile": "middleware.ts",
    "models": ["User", "Workspace"],
    "estimatedOutput": "Production middleware.ts for ${projectName}"
  },
  {
    "category": "Authentication & Authorization",
    "label": "RBAC + Permission Guards \u2014 ${projectName}",
    "content": "[requireWorkspaceRole(), requireProjectAccess(), permission.service.ts \u2014 per-WorkspaceMemberRole access table \u2014 server action guards \u2014 API route guards \u2014 real role names from ${projectName} schema]",
    "order": 8,
    "scopeGuard": "Permission checks in service layer only. Never trust client-passed roleId.",
    "targetFile": "features/team/services/permission.service.ts",
    "models": ["WorkspaceMember"],
    "estimatedOutput": "Complete RBAC system for ${projectName}"
  },
  {
    "category": "Core API Routes",
    "label": "Project Creation + Workflow Routes \u2014 ${projectName}",
    "content": "[POST /api/projects, PATCH /api/projects/:id, POST /:id/idea/validate, POST /:id/analysis/run \u2014 each: file path, Zod input schema, auth check, workspace ownership check, error handling pattern, response shape]",
    "order": 9,
    "scopeGuard": "All routes validate workspaceId ownership first. Return 403 not 404 for workspace mismatch.",
    "targetFile": "app/api/projects/",
    "models": ["Project", "ProjectIdea", "AnalysisRun"],
    "estimatedOutput": "Route handlers for project creation and analysis pipeline"
  },
  {
    "category": "Core API Routes",
    "label": "Generation Pipeline Routes \u2014 ${projectName}",
    "content": "[POST routes for architecture/generate, features/generate, technical-design/generate, frontend-blueprint/generate \u2014 each: auth, Zod input, queue dispatch, immediate jobId response, status poll endpoint]",
    "order": 10,
    "scopeGuard": "Generation routes dispatch to worker queue only. Never process synchronously. Return jobId immediately.",
    "targetFile": "app/api/projects/[id]/",
    "models": ["ArchitectureVersion", "FeatureSpecVersion", "TechnicalDesignVersion"],
    "estimatedOutput": "Generation pipeline route handlers with async queue dispatch for ${projectName}"
  },
  {
    "category": "Core API Routes",
    "label": "Output + Export Routes \u2014 ${projectName}",
    "content": "[POST /prompts/generate, GET /prompt-packs, POST /prompt-packs/export, POST /documentation/generate, POST /exports \u2014 each: auth, plan limit check, async dispatch, file storage, signed URL response]",
    "order": 11,
    "scopeGuard": "Export routes check plan limits before dispatching. Return 403 with upgradeRequired: true on limit exceeded.",
    "targetFile": "app/api/projects/[id]/prompts/, app/api/projects/[id]/exports/",
    "models": ["GeneratedPrompt", "PromptPack", "Document", "ExportBundle"],
    "estimatedOutput": "Output and export route handlers with plan enforcement for ${projectName}"
  },
  {
    "category": "Background Workers & Jobs",
    "label": "BullMQ Queue Setup + Worker Registration \u2014 ${projectName}",
    "content": "[Redis connection, queue definitions (one per worker type), default job options (attempts, backoff, removeOnComplete/Fail), worker file registry, /api/admin/queue-health endpoint \u2014 real queue names from ${projectName} worker list]",
    "order": 12,
    "scopeGuard": "Worker and queue names must match exactly across all files. No inline processing in route handlers.",
    "targetFile": "server/queues/index.ts, server/workers/index.ts",
    "models": ["AnalysisRun", "ArchitectureVersion"],
    "estimatedOutput": "Full BullMQ infrastructure for ${projectName}"
  },
  {
    "category": "Background Workers & Jobs",
    "label": "Analysis Worker Implementation \u2014 ${projectName}",
    "content": "[Complete AnalysisWorker: job pickup, idea validation, AI provider call via provider-agnostic router, output normalization, AnalysisRun status transitions (QUEUED to PROCESSING to COMPLETED/FAILED), notification dispatch, error capture to errorMessage \u2014 retry policy, SLA, next worker trigger]",
    "order": 13,
    "scopeGuard": "Update status at every step. Failed jobs must persist errorMessage. Never throw without DB update.",
    "targetFile": "server/workers/analysis.worker.ts",
    "models": ["AnalysisRun", "Notification"],
    "estimatedOutput": "Complete analysis worker as template for all ${projectName} workers"
  },
  {
    "category": "UI Pages",
    "label": "Project Overview Page \u2014 ${projectName}",
    "content": "[/app/projects/[id]/overview: server component, Prisma queries for all active version IDs, loading skeleton, blueprint readiness grid (6 step statuses), quick action cards, continuity status, premium empty state]",
    "order": 14,
    "scopeGuard": "Overview is status-display only. No generation triggers here.",
    "targetFile": "app/app/projects/[id]/overview/page.tsx",
    "models": ["Project", "ArchitectureVersion", "PromptPack"],
    "estimatedOutput": "Premium project overview page for ${projectName}"
  },
  {
    "category": "UI Pages",
    "label": "Architecture Studio Page \u2014 ${projectName}",
    "content": "[/app/projects/[id]/architecture: 3-pane layout \u2014 left tree navigator (node types + depth), center node detail panel, right metadata/lock/version sidebar \u2014 version switcher, lock badges, regenerate with confirmation]",
    "order": 15,
    "scopeGuard": "Architecture tree read-only once ACTIVE. Regeneration shows impact before confirming.",
    "targetFile": "app/app/projects/[id]/architecture/page.tsx",
    "models": ["ArchitectureVersion", "ArchitectureNode", "ArchitectureLock"],
    "estimatedOutput": "3-pane architecture studio for ${projectName}"
  },
  {
    "category": "UI Pages",
    "label": "Prompt Studio Page \u2014 ${projectName}",
    "content": "[/app/projects/[id]/prompts: left category navigator, center prompt viewer + copy button with toast, right metadata panel, reference header banner, generate pack CTA, export pack button, empty state]",
    "order": 16,
    "scopeGuard": "Prompt content read-only after generation. Regeneration creates new GeneratedPrompt \u2014 never overwrites.",
    "targetFile": "app/app/projects/[id]/prompts/page.tsx",
    "models": ["GeneratedPrompt", "PromptPack", "ReferenceHeader"],
    "estimatedOutput": "Premium prompt studio for ${projectName}"
  },
  {
    "category": "Reusable Components",
    "label": "Product-Specific Compound Components \u2014 ${projectName}",
    "content": "[ProjectCard, ArchitectureNodeCard (type badge, lock indicator, depth), FeatureSpecCard (actor, states count), PromptCard (type badge, word count, copy button), DocumentCard, ExportCard, PhaseCard \u2014 each with TypeScript props interface]",
    "order": 17,
    "scopeGuard": "Components are display-only. Mutations go in server actions only.",
    "targetFile": "components/shared/",
    "models": [],
    "estimatedOutput": "7 production compound components for ${projectName}"
  },
  {
    "category": "Reusable Components",
    "label": "System Status + Empty State Components \u2014 ${projectName}",
    "content": "[EmptyState (heading, subtext, ctaLabel, ctaHref, icon \u2014 12 module variants), StatusPill (all enum values mapped to colors), VersionBadge, LockBadge, ContinuityWarningBanner \u2014 production-ready with all variants]",
    "order": 18,
    "scopeGuard": "EmptyState must cover all 12 modules. StatusPill must handle all enum values \u2014 no generic fallback.",
    "targetFile": "components/shared/empty-state.tsx, components/shared/status-pill.tsx",
    "models": [],
    "estimatedOutput": "Complete status and empty state system for ${projectName}"
  },
  {
    "category": "Billing & Subscriptions",
    "label": "Stripe Integration \u2014 ${projectName}",
    "content": "[Stripe checkout (Starter/Pro/Studio to priceId map), webhook at /api/billing/webhooks/stripe (subscription.created, subscription.updated, invoice.paid, invoice.payment_failed), Subscription sync, Invoice creation, plan change flow]",
    "order": 19,
    "scopeGuard": "Webhook must verify Stripe signature. All billing mutations via billing.service.ts.",
    "targetFile": "app/api/billing/, features/billing/services/stripe.service.ts",
    "models": ["Subscription", "Invoice", "Workspace"],
    "estimatedOutput": "Production Stripe integration for ${projectName}"
  },
  {
    "category": "Billing & Subscriptions",
    "label": "Plan Enforcement + Access Guards \u2014 ${projectName}",
    "content": "[subscription-access.service.ts: getWorkspacePlan(), checkProjectLimit() (Starter=3, Pro=20, Studio=unlimited), checkExportLimit(), checkTeamSeatLimit() \u2014 API middleware \u2014 UI upgrade CTA trigger conditions \u2014 upgradeRequired response format]",
    "order": 20,
    "scopeGuard": "Plan checks server-side only. Return 403 with upgradeRequired: true on limit hit.",
    "targetFile": "features/billing/services/subscription-access.service.ts",
    "models": ["Subscription", "Workspace"],
    "estimatedOutput": "Plan enforcement service for ${projectName} Starter/Pro/Studio tiers"
  },
  {
    "category": "Recovery Prompt",
    "label": "AI Drift Recovery \u2014 ${projectName}",
    "content": "[(1) active blueprint version IDs, (2) locked architecture decisions, (3) symptom checklist (missing routes / wrong models / broken components), (4) diagnosis steps, (5) restoration with exact ${projectName} file paths, (6) STOP conditions, (7) verify with npx tsc --noEmit]",
    "order": 21,
    "scopeGuard": "Scope tightly to broken area. Do not regenerate working parts. Do not touch locked models.",
    "targetFile": "Use as system prompt for a fresh recovery session",
    "models": ["ProjectSnapshot", "DeviationReport", "RecoveryPrompt"],
    "estimatedOutput": "Complete AI drift recovery brief for ${projectName}"
  },
  {
    "category": "Version Upgrade Prompt",
    "label": "V2 Planning Prompt \u2014 ${projectName}",
    "content": "[(1) V1 locked state (active versions, stable routes, locked modules), (2) V2 feature additions, (3) new Prisma models, (4) new API routes, (5) new workers, (6) V1 files must NOT be touched, (7) session scope guards]",
    "order": 22,
    "scopeGuard": "V1 architecture frozen. V2 extends \u2014 it does not replace. Do not modify V1 models.",
    "targetFile": "Use as system prompt for V2 planning session",
    "models": [],
    "estimatedOutput": "V2 upgrade planning brief for ${projectName}"
  },
  {
    "category": "Testing & Quality",
    "label": "Integration Tests \u2014 ${projectName}",
    "content": "[(1) project creation flow: POST /api/projects then idea saved then AnalysisRun queued, (2) architecture generation: AnalysisRun COMPLETED triggers ArchitectureWorker then nodes saved, (3) auth flow: signup then workspace created then /app/dashboard accessible \u2014 real test paths, mocked AI provider, Prisma test client]",
    "order": 23,
    "scopeGuard": "Isolated test DB. AI provider always mocked. State reset between tests.",
    "targetFile": "tests/integration/",
    "models": ["Project", "AnalysisRun", "ArchitectureVersion"],
    "estimatedOutput": "Integration test suite for ${projectName} critical user flows"
  },
  {
    "category": "Testing & Quality",
    "label": "Service Layer Unit Tests \u2014 ${projectName}",
    "content": "[project.service.ts (createProject happy path + duplicate slug + workspace not found), analysis.service.ts (validateIdea complete vs incomplete, dispatchAnalysis, normalizeResult with malformed response), recovery.service.ts (createDeviationReport, generateRecoveryPrompt)]",
    "order": 24,
    "scopeGuard": "Unit tests mock Prisma client. No real DB calls. Each service method tested in isolation.",
    "targetFile": "tests/unit/",
    "models": ["Project", "AnalysisRun", "DeviationReport"],
    "estimatedOutput": "Unit test suite for ${projectName} core service layer"
  }
]
}`

  const result = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    temperature: 0.2,
    // Highest starting budget we use anywhere. The router expands ×1.8 up to a
    // 64K cap when the model truncates, so this is where the expansion starts
    // rather than a ceiling — beginning high just avoids paying for a wasted
    // first pass on a pack this size.
    maxTokens: 48000,
    jsonMode: true,
    // "medium", not "high", and the reason is arithmetic rather than taste.
    //
    // On a reasoning model `max_completion_tokens` is ONE budget covering both
    // the thinking and the answer. This pack needs roughly 20-25K of actual
    // output; at "high" the model spends so much of the budget deliberating
    // that little or nothing is left to write with, and the run comes back
    // with no usable pack at all. The router's expansion retry cannot rescue
    // it either — the cap is 64K, so there is barely a third more room to give.
    // Tried on 4 Sep 2026: at "high" the generation returned nothing usable;
    // at "medium" it produces the full pack.
    //
    // This is the same tension the setting has always had (it sat at "minimal"
    // for a while for the same reason) — the difference now is that truncation
    // is detected and reported instead of silently producing half a document.
    reasoningEffort: "medium",
    // The failure this replaces: with no timeout set, the call inherited
    // undici's 300s default, a high-reasoning 26-block pack ran past it, and
    // the run died as "fetch failed" after 602s — 300s of work thrown away,
    // then retried and thrown away again. This is sized so one full pass fits
    // comfortably, and it has to stay inside the route's maxDuration along
    // with any truncation expansion the router may add.
    timeoutMs: 420_000,
    systemPrompt,
    userPrompt,
  })

  // jsonMode forces a JSON OBJECT, but this generator wants an ARRAY of items,
  // so gpt-5.4 wraps them (e.g. {"prompts":[...]}). Find that array and prove
  // it is the right one before anything downstream trusts it.
  // Diagnostic hook. Set PROMPT_PACK_DUMP to a file path to capture exactly
  // what the model returned. Added because three rounds of fixes were made
  // against GUESSES about the response shape — the raw output was never
  // written down anywhere, so each fix was aimed at a hypothesis rather than
  // at the thing that was actually arriving.
  if (process.env.PROMPT_PACK_DUMP) {
    try {
      const { writeFileSync } = await import("node:fs")
      writeFileSync(process.env.PROMPT_PACK_DUMP, result.content ?? "", "utf8")
    } catch { /* diagnostics must never break a generation */ }
  }

  const parsed = await safeParseJSON<unknown>(result.content, "openai")
  const items = coercePromptItems(parsed)
  if (items.length === 0) {
    // Say which of the two very different failures this was. "No usable
    // prompts" reads as a bad response when the real cause is usually that
    // the answer was cut off mid-write, and the fixes are opposite: one is a
    // budget problem, the other a prompt problem.
    const raw = (result.content ?? "").trim()
    throw new Error(
      result.truncated
        ? `Prompt-pack generation ran out of token budget before finishing — the model was still writing when it hit the limit (${raw.length} characters returned). Lower reasoningEffort or split the pack into fewer blocks per call.`
        : `Prompt-pack generation returned no usable prompts. The model answered but its output had no array of items with content in it (${raw.length} characters returned, starting: ${raw.slice(0, 160)}).`,
    )
  }
  return items
}

/** Field aliases seen from the model across runs. It is asked for
 *  category/label/content, and mostly complies, but not always. */
const CONTENT_KEYS  = ["content", "prompt", "body", "text", "instruction"] as const
const LABEL_KEYS    = ["label", "title", "name", "heading"] as const
const CATEGORY_KEYS = ["category", "section", "group", "phase", "module"] as const

function pickString(o: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const k of keys) {
    const v = o[k]
    if (typeof v === "string" && v.trim()) return v.trim()
    // Some runs return content as an array of paragraphs.
    if (Array.isArray(v) && v.every(x => typeof x === "string") && v.length) return v.join("\n\n")
  }
  return undefined
}

/**
 * Turn whatever the model returned into prompt items we can actually store.
 *
 * The previous extraction ended in `Object.values(obj).find(Array.isArray)`,
 * which takes the first array of ANY kind. When a run answered with something
 * like `{"categories": ["Setup", "Auth", …]}` that fallback happily returned an
 * array of strings, every `item.category / .label / .content` read came back
 * undefined, and the failure surfaced from Prisma as
 * "Invalid promptPackItem.createMany() invocation … category: undefined" —
 * a database error for what was really a bad-shape response. Six consecutive
 * prompt packs failed that way before anyone could see why.
 *
 * So: find an array whose ELEMENTS look like prompt items, normalise the field
 * names, and drop anything without content. Returns [] when nothing qualifies,
 * which the caller turns into an error that says what actually went wrong.
 */
export function coercePromptItems(parsed: unknown): PromptPackItem[] {
  const looksLikeItems = (v: unknown): v is Record<string, unknown>[] =>
    Array.isArray(v) && v.some(x => x && typeof x === "object" && !Array.isArray(x)
      && pickString(x as Record<string, unknown>, CONTENT_KEYS) !== undefined)

  let raw: Record<string, unknown>[] | null = null
  if (looksLikeItems(parsed)) {
    raw = parsed
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>
    for (const key of ["prompts", "items", "promptPack", "pack", "blocks"]) {
      if (looksLikeItems(obj[key])) { raw = obj[key] as Record<string, unknown>[]; break }
    }
    // Last resort: any value that passes the same element test — deliberately
    // the SAME test, not "any array at all".
    if (!raw) {
      const found = Object.values(obj).find(looksLikeItems)
      if (found) raw = found as Record<string, unknown>[]
    }
  }
  // A SINGLE item at the top level. `jsonMode` forbids a bare array, and for a
  // long time the prompt asked for one anyway — so the model split the
  // difference and returned one object shaped exactly like a prompt block,
  // 79,810 characters of it. Every attempt died here reporting "no array of
  // items", which was true and completely unhelpful: the content was right
  // there, just not wrapped. The prompt is fixed, but a model that collapses
  // to one block again should cost the founder one prompt, not the whole run.
  if (!raw && parsed && typeof parsed === "object" && !Array.isArray(parsed)
      && pickString(parsed as Record<string, unknown>, CONTENT_KEYS) !== undefined) {
    raw = [parsed as Record<string, unknown>]
  }

  if (!raw) return []

  const out: PromptPackItem[] = []
  for (const el of raw) {
    if (!el || typeof el !== "object" || Array.isArray(el)) continue
    const o = el as Record<string, unknown>
    const content = pickString(o, CONTENT_KEYS)
    if (!content) continue // a prompt with no prompt in it is not a prompt
    out.push({
      category:        pickString(o, CATEGORY_KEYS) ?? "General",
      label:           pickString(o, LABEL_KEYS) ?? `Prompt ${out.length + 1}`,
      content,
      order:           typeof o.order === "number" ? o.order : out.length,
      scopeGuard:      pickString(o, ["scopeGuard"]) ?? "",
      targetFile:      pickString(o, ["targetFile"]),
      models:          Array.isArray(o.models) ? (o.models as unknown[]).filter(m => typeof m === "string") as string[] : undefined,
      estimatedOutput: pickString(o, ["estimatedOutput"]) ?? "",
    })
  }
  return out
}
