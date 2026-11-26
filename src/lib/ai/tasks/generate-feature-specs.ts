/**
 * generate-feature-specs.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * STEP 3 OF THE GENERATION PIPELINE
 *
 * Generates complete, implementation-grade feature specifications for EVERY
 * module of the complete product — the MVP release and every later release
 * (owner rule, 2026-10-02: the blueprint is always of the whole app). Each spec
 * is detailed enough that a developer can build the feature without asking
 * any follow-up questions; "scope" says whether it ships in the MVP or later.
 *
 * The ONE feature-spec generator. The Features studio, "Generate All" and the
 * legacy one-shot /generate all call this; there used to be a second, thin
 * prompt in the studio route that never saw the architecture and specced the
 * founder's wishlist instead of the decided scope.
 *
 * Shape of a run:
 *   - one focused call per module (MVP and later releases), in parallel, each
 *     with its own critique → refine pass and the module-scoped consistency
 *     checks as must-fix issues. One giant call for every module used to hit
 *     the token ceiling and silently drop the last modules' specs.
 *   - merge, then deterministic repair against the spine.
 *
 * Expert Role: Senior Product Manager at a SaaS-focused product studio
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { rethrowByoSignal } from "../byo-script"
import { generate, safeParseJSON } from "../router"
import { critiqueAndRefine, type CritiqueIssue } from "./critique-refine"
import { buildProjectContext, buildSystemPrompt, type GroundingBlocks } from "../build-project-context"
import type { ProductDefinitionOutput } from "./generate-product-definition"
import type { ArchitectureOutput, ChangeMode } from "./generate-architecture"
import { MODELS } from "@/lib/ai/models"
import type { ExistingAppFacts } from "@/lib/upgrade-mode/existing-app-facts"
import { formatExistingAppForPrompt } from "@/lib/upgrade-mode/existing-app-facts"
import type { InformalSource } from "@/lib/informal-sources/types"
import { formatInformalSourcesForPrompt } from "@/lib/informal-sources/format-for-prompt"
import type { BlueprintSpine } from "@/lib/blueprint/spine"
import { checkFeatureSpecs, repairFeatureSpecs, resolveName, toRefineIssues } from "@/lib/blueprint/consistency"
import { BASELINE_MODULES } from "@/lib/blueprint/baseline"
import { mustObligations } from "@/lib/blueprint/spine"
import type { ServiceObligation } from "@/lib/services/types"

export interface FeatureSpecOutput {
  title: string
  priority: "critical" | "high" | "medium" | "low"
  /** "mvp" ships in the first release; "later" ships in a later release of the
   *  complete product (fully specced either way). Legacy rows say "deferred". */
  scope?: "mvp" | "later" | "deferred"
  module: string
  actor: string
  purpose: string
  businessImpact: string
  workflow: string[]
  inputs: { field: string; type: string; description: string; required: boolean; validation: string }[]
  outputs: string[]
  validations: string[]
  businessRules: string[]
  states: { state: string; description: string; transitions: string[] }[]
  edgeCases: string[]
  errorHandling: string[]
  adminControls: string[]
  analyticsEvents: { event: string; trigger: string; properties: string[] }[]
  notificationsTriggered: string[]
  permissionsNeeded: string[]
  dataPrivacyNotes: string[]
  performanceExpectations: string
  acceptanceCriteria: string[]
  estimatedComplexity: "low" | "medium" | "high" | "very-high"

  /** Ids of third-party service obligations this spec implements
   *  ("google-signin/account-deletion"). See lib/services. */
  satisfiesObligations?: string[]

  // Upgrade-Mode metadata. Greenfield outputs leave these null so existing
  // FeatureSpec consumers (admin, exports, prompt-pack) keep working.
  changeMode?: ChangeMode | null
  changeRationale?: string | null
  existingFileHints?: string[] | null    // e.g. ["src/app/billing/page.tsx", "src/lib/billing.ts"]
}

export interface FeatureSpecInput {
  projectName:      string
  productDefinition: ProductDefinitionOutput
  architecture?:    ArchitectureOutput
  existingApp?:     ExistingAppFacts | null
  informalSources?: InformalSource[] | null
  /** Optional retrieval grounding from the Nova v3 pipeline. */
  grounding?:       GroundingBlocks
  /** Validation-findings briefing (Sprint 7 handoff). When present, MVP
   *  priorities are anchored to the validated experiments + top risks. */
  validationContextPromptBlock?: string | null
  /** The spine and the rendered upstream block (spine + architecture detail +
   *  founder notes) from lib/blueprint/context.ts → renderUpstream(ctx, "features"). */
  spine?:           { block: string; spine: BlueprintSpine } | null
}

/** Parallel module calls at once — a typical 4-7 module MVP finishes in one
 *  wave; a larger scope queues rather than tripping provider rate limits. */
const MODULE_CONCURRENCY = 8

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  })
  await Promise.all(workers)
  return out
}

const SYSTEM_ROLE = `You are a Senior Product Manager with expertise in SaaS product design at a premium product studio. You have written feature specifications for 100+ SaaS products that have gone from planning to production.

Your feature specs are legendary for their completeness. Developers love working with them because:
- Every workflow step is explicit and numbered
- Every input field has type, validation, and description
- Every edge case is anticipated and handled
- Every state transition is mapped
- Every admin control is defined
- Every analytics event is specified

You write specs that eliminate all ambiguity — developers never need to ask "what should happen when..." because you've already answered it.

You also respect decisions already made. The plan's scope, roles, plans and architecture were decided by earlier stages; you specify INSIDE them. Depth goes into the decided scope — it never widens it.

You understand:
- Role-based access control patterns
- Optimistic UI vs server-confirmed state patterns
- Real-time vs polling vs webhook patterns
- Data validation at field, form, and business rule levels
- Analytics event instrumentation patterns
- GDPR and data privacy requirements for SaaS`

const SPEC_RULES = `FEATURE SPEC RULES:

TITLE & PRIORITY:
- "title" must be a specific action verb phrase: "Create Research Run", "Lock Product Version", "Generate Architecture Blueprint"
- NOT: "Manage Research", "Handle Versioning", "Architecture Feature"
- "priority" is relative to the spec's own release: "critical" for what that release cannot ship without, "high" for work that can slip a week, "medium" for polish
- "scope": "mvp" for an MVP module, "later" for a later-release module (as stated for the module below)

BUSINESS IMPACT:
- "businessImpact" must explain how this feature directly generates value, reduces churn, or enables monetization

WORKFLOW (minimum 7 steps):
- Numbered string array: "1. User navigates to...", "2. System loads...", "3. User selects..."
- Must cover: trigger → UI state → user action → validation → system processing → success state → error state
- Name the architecture component that does the work where one is listed ("4. <Product> Offer Ranking Engine scores…")
- Include loading states, empty states, and confirmation dialogs where relevant

INPUTS (every significant field):
Each input must have: field name, type (string/number/boolean/enum/file), description, required (true/false), validation rule
- Validation must be specific: "min 3 chars, max 100 chars, alphanumeric + spaces only"

VALIDATIONS (minimum 5):
- Field-level, form-level, business-level ("cannot create if the plan limit is reached"), async ("name must be unique within workspace")

BUSINESS RULES (minimum 3):
- Exact conditional logic using the plan's real roles: "If the actor is <Role>, hide all edit controls"
- Plan-gating rules use the plan's real tier names only — and only when tiers are decided

STATES (minimum 3):
Define all states an entity can be in with transitions between them

EDGE CASES (minimum 4):
- Specific scenarios, at least one drawn from a validated competitor weakness or a top risk when those are present

ERROR HANDLING (minimum 3):
- Specific error messages the user sees, recovery behaviour, retry logic if applicable

ADMIN CONTROLS:
- Only what an operator of THIS version can do. If the plan has no internal/admin roles, describe what the founder-operator can do, or return [].

ANALYTICS EVENTS (minimum 2):
- snake_case event name, trigger, properties

NOTIFICATIONS TRIGGERED:
- In-app or email notifications this feature triggers

PERMISSIONS:
- "role:action" using the plan's role names in snake_case (e.g. "creator_founder:create")

DATA PRIVACY:
- Any PII involved (especially third-party data such as audience comments or DMs), GDPR considerations, retention and deletion

PERFORMANCE EXPECTATIONS:
- One sentence with a measurable budget

ACCEPTANCE CRITERIA (minimum 5, Given/When/Then format):
- Include negative cases with the plan's real roles

ESTIMATED COMPLEXITY:
- "low" (1-2 days), "medium" (3-5 days), "high" (1-2 weeks), "very-high" (3+ weeks)`

function specJsonShape(projectName: string, isUpgrade: boolean, scope: "mvp" | "later" = "mvp"): string {
  return `[
  {
    "title": "Specific action title",
    "priority": "critical|high|medium",
    "scope": "${scope}",
    "module": "The exact module name given above",
    "actor": "Exact role name from the spine",
    "purpose": "One sentence: what business problem this solves for ${projectName} users",
    "businessImpact": "How this feature generates value or prevents churn",
    "workflow": ["1. User navigates to...", "2. System loads...", "..."],
    "inputs": [
      { "field": "fieldName", "type": "string|number|boolean|enum|file", "description": "What this captures", "required": true, "validation": "Specific validation rule" }
    ],
    "outputs": ["What the system returns or creates"],
    "validations": ["Specific validation rule 1", "..."],
    "businessRules": ["If condition X then action Y", "..."],
    "states": [
      { "state": "StateName", "description": "What this state means", "transitions": ["→ NextState1 when...", "→ NextState2 when..."] }
    ],
    "edgeCases": ["Specific edge case scenario 1", "..."],
    "errorHandling": ["Error scenario: user sees 'Message' and system does X", "..."],
    "adminControls": ["What the operator can do"],
    "analyticsEvents": [
      { "event": "snake_case_event_name", "trigger": "When this fires", "properties": ["prop1", "prop2"] }
    ],
    "notificationsTriggered": ["In-app: 'X completed' shown to user"],
    "permissionsNeeded": ["role_slug:action"],
    "dataPrivacyNotes": ["What personal data is involved and how it is protected"],
    "performanceExpectations": "Operation completes in under X seconds",
    "acceptanceCriteria": ["Given X, When Y, Then Z", "..."],
    "estimatedComplexity": "low|medium|high|very-high",
    "satisfiesObligations": ["service/obligation-id from THIRD-PARTY SERVICES, if this spec implements one — otherwise []"]${isUpgrade ? `,
    "changeMode": "KEEP|MODIFY|ADD|DEPRECATE",
    "changeRationale": "For MODIFY/DEPRECATE: cite the v1 pain + the existing module being changed",
    "existingFileHints": ["src/app/path/page.tsx", "src/lib/file.ts", "prisma/schema.prisma:ModelName"]` : ""}
  }
]`
}

const UPGRADE_RULES = `UPGRADE-MODE FEATURE RULES (override greenfield defaults below):
- Every spec MUST have a "changeMode" field: "KEEP" | "MODIFY" | "ADD" | "DEPRECATE"
- "KEEP" = the v1 already implements this acceptably for the v2 goal — describe exactly as-is so the developer can confirm
- "MODIFY" = the v1 has this but it must change for v2 — "changeRationale" cites the SPECIFIC v1 pain (from problem statement) AND lists "existingFileHints" with the routes/files the developer will edit (use Existing App Context: framework + topLevelFolders + prismaModelNames to derive realistic paths e.g. "src/app/billing/page.tsx", "src/lib/billing.ts", "prisma/schema.prisma:Subscription")
- "ADD" = genuinely new for v2 — propose only when the v1 demonstrably lacks this. "existingFileHints" lists the NEW paths to create.
- "DEPRECATE" = remove before v2 ships — "changeRationale" must justify ("v1's separate billing flow conflicts with v2's unified Stripe Customer Portal")
- For MODIFY/DEPRECATE on prismaModelNames: every recommendation MUST reference the EXACT model name from the existing app context — never invent a model name that already exists under a different label
- Aim for distribution: 30-50% KEEP, 25-40% MODIFY, 15-25% ADD, ≤10% DEPRECATE. A v2 plan that's 100% ADD signals the model didn't read the existing context.
- The "workflow" steps for MODIFY items must reference the existing flow first ("Today: ...; v2 changes: ...") so the developer sees the diff, not just the new behavior.

`

const VALIDATION_DIRECTIVE = `
VALIDATION-GROUNDED FEATURE SCOPE (priority directive):
- Mark feature priority using the VALIDATION CONTEXT above as the bar:
  · "critical" = directly addresses primaryProblem OR a top risk's mitigation OR an experiment's success metric.
  · "high" = enables the primary channel or differentiator vs validated competitors.
  · "medium" = MVP polish.
- Persona-aware specs: when validated personas exist, the actor is the role that maps to that persona.
- Edge cases: include AT LEAST one edge case per feature drawn from competitor weaknesses or top risks.
- Compliance: when legalIndustries are set in validation, every feature touching user data MUST include relevant dataPrivacyNotes and permissionsNeeded entries.
`

/** Consistency issues for one module's call: only its own specs, only its own
 *  coverage — other modules are specced by their own calls. */
function moduleMustFix(spine: BlueprintSpine, moduleName: string) {
  return (specs: FeatureSpecOutput[]): CritiqueIssue[] => {
    const list = Array.isArray(specs) ? specs : []
    const issues = checkFeatureSpecs(list, spine).filter(i =>
      i.code !== "feature.module_unspecified" || i.location.includes(`"${moduleName}"`))
    const wrongModule: CritiqueIssue[] = list
      .filter(s => resolveName(s.module, [moduleName], spine.product) !== moduleName)
      .map(s => ({
        location: `spec "${s.title}"`,
        problem:  `[consistency] This call specifies module "${moduleName}" only, but the spec is filed under "${s.module}".`,
        fix:      `Set module to "${moduleName}", or drop the spec if it belongs to another module (that module is specced separately).`,
      }))
    const count: CritiqueIssue[] = list.length < 2 || list.length > 5
      ? [{ location: `module "${moduleName}"`, problem: `[consistency] ${list.length} specs — every module needs 2-4.`, fix: "Return 2-4 full specs for this module." }]
      : []
    return [...toRefineIssues(issues), ...wrongModule, ...count]
  }
}

export async function generateFeatureSpecs(input: FeatureSpecInput): Promise<FeatureSpecOutput[]> {
  const { projectName, productDefinition: def, architecture: arch, grounding, validationContextPromptBlock } = input
  const spine = input.spine?.spine ?? null
  const isUpgrade = !!input.existingApp

  const context = buildProjectContext({
    name: projectName,
    coreModules: def.coreModules.map(m => m.name),
    advancedModules: def.advancedModules.map(m => m.name),
    userRoles: def.userRoles.map(r => r.name),
    adminRoles: def.adminRoles.map(r => r.name),
    differentiators: def.differentiators,
    successMetrics: def.successMetrics.map(s => `${s.metric}: ${s.target}`),
    nonGoals: def.nonGoals,
    archNodes: input.spine ? undefined : arch?.nodes.map(n => n.label),
    techStack: arch?.techStack,
    existingAppPromptBlock: formatExistingAppForPrompt(input.existingApp ?? null),
    informalSourcesPromptBlock: formatInformalSourcesForPrompt(input.informalSources ?? null),
    validationContextPromptBlock,
  }) + (input.spine?.block ? `\n\n${input.spine.block}` : "")

  const systemPrompt = buildSystemPrompt(SYSTEM_ROLE, grounding)
  const roles = [...def.userRoles.map(r => r.name), ...def.adminRoles.map(r => r.name)]

  // Every module of the complete product, MVP first.
  interface PlannedModule {
    name: string; description: string; primaryActor?: string; keyOutputs?: string[]
    kind: "mvp" | "later"; release: number; rationale?: string
  }
  const planned: PlannedModule[] = [
    ...def.coreModules.map(m => ({ ...m, kind: "mvp" as const, release: 1 })),
    ...def.advancedModules.map(m => ({
      name: m.name, description: m.description || m.rationale, rationale: m.rationale,
      kind: "later" as const, release: m.release ?? 2,
    })),
  ]

  const specModule = async (m: PlannedModule): Promise<FeatureSpecOutput[]> => {
    const servedBy = (arch?.nodes ?? []).filter(n => (n.servesModules ?? []).some(s => resolveName(s, [m.name]) === m.name))
    const others = planned.filter(o => o.name !== m.name).map(o => `${o.name}${o.kind === "later" ? ` [release ${o.release}]` : ""}`)
    const baseline = BASELINE_MODULES.find(b => b.name === m.name)
    const staffRealm = m.name === "Staff Console" || m.name === "Customer 360"
    const actorRoles = staffRealm ? def.adminRoles.map(r => r.name) : roles
    const userPrompt = `${context}

Generate COMPLETE FEATURE SPECIFICATIONS for ONE module of ${projectName}: "${m.name}".

This is STEP 3 of the pipeline. These specs are used directly by developers to build features. They must be so complete that no follow-up questions are needed.

THE MODULE:
  Name:          ${m.name}   ← use this exact string as "module" on every spec
  Description:   ${m.description}
  Release:       ${m.kind === "mvp" ? "MVP — release 1, ships first" : `Release ${m.release} — after the MVP${m.rationale ? ` (${m.rationale})` : ""}`}
${m.primaryActor ? `  Primary actor: ${m.primaryActor}\n` : ""}${m.keyOutputs?.length ? `  Key outputs:   ${m.keyOutputs.join(", ")}\n` : ""}
${servedBy.length ? `  Built by:      ${servedBy.map(n => `${n.label} (${n.type}) — ${n.description}`).join("\n                 ")}` : ""}

Write 2-4 specs that together make "${m.name}" complete and shippable — each one deep. This is the blueprint of the complete product: a later-release module gets the same depth as an MVP module.${baseline ? `

PLATFORM BASELINE MODULE — every one of these requirements must be covered by the specs (workflows, rules, validations, acceptance criteria):
${baseline.requirements.map(r => `  - ${r}`).join("\n")}${staffRealm ? `
This module is the STAFF realm: actors are staff roles only (${def.adminRoles.map(r => r.name).join(", ")}); every action is permission-checked against the staff role and written to the audit trail with a reason where sensitive.` : ""}` : ""}
Other modules (${others.join(", ") || "none"}) are specified by separate calls: do not spec their features here, only reference them where this module hands off to them.
${m.kind === "mvp"
  ? "This module ships in the MVP: its specs may not depend on a later-release module."
  : `This module ships in release ${m.release}: it can build on every MVP module and on modules of earlier releases.`}
Actors must be exact role names: ${actorRoles.join(", ") || "the product's user"} (or "System" / "Visitor" for non-user actors).
Every spec's "permissionsNeeded" uses the PERMISSION MATRIX in the spine; every create/update/delete it describes is recorded as an activity event.
Third-party service rules: when a spec uses a service listed under THIRD-PARTY SERVICES, it follows that service's obligations (security, data, UI rules). If a "required_feature" obligation naturally belongs in this module (for example in-app account deletion in an account or access module), spec it here and put its id in "satisfiesObligations".
${validationContextPromptBlock ? VALIDATION_DIRECTIVE : ""}
${isUpgrade ? UPGRADE_RULES : ""}${SPEC_RULES}

Return a JSON array of 2-4 feature specs:
${specJsonShape(projectName, isUpgrade, m.kind)}`

    const result = await generate({
      provider: "openai",
      model: MODELS.openai.chat,
      temperature: 0.25,
      maxTokens: 12000,
      reasoningEffort: "low",
      timeoutMs: 180_000,
      systemPrompt,
      userPrompt,
    })
    const draft = await safeParseJSON<FeatureSpecOutput[]>(result.content, "openai")
    const list = Array.isArray(draft) ? draft : []
    if (!list.length) throw new Error(`No feature specs returned for module "${m.name}"`)

    // Deliberation pass — a Principal Reviewer critiques the draft and, if it's
    // not already strong (or breaks the spine), refines it. Fail-safe: returns
    // the draft on any error. See critique-refine.ts.
    return critiqueAndRefine<FeatureSpecOutput[]>({
      artifactName: `Feature Specifications — ${m.name}`,
      artifact: list,
      contextBlock: context,
      critiqueFocus: `FEATURE-SPEC SPECIFIC:
- Every "critical"/"high" priority MUST be justified by the validation evidence (primaryProblem, a top risk's mitigation, an experiment's success metric, or a validated differentiator). Flag any priority that isn't.
- Every workflow must be >= 7 concrete numbered steps covering trigger -> validation -> success -> error state. Flag prose or under 7 steps.
- Every feature needs >= 4 real edge cases; at least one drawn from a validated competitor weakness or a top risk. Flag generic edge cases.
- "actor" must be one of the plan's role names. Flag bare "User"/"Admin" and invented roles.
- Scope discipline: flag any spec that belongs to another module, ${m.kind === "mvp" ? "depends on a later-release module" : "depends on a module of a later release than its own"}, or widens "${m.name}" beyond its description.`,
      schemaHint: `a JSON array of 2-4 feature-spec objects, same fields as the draft (title, priority, scope, module, actor, purpose, businessImpact, workflow[], inputs[], outputs[], validations[], businessRules[], states[], edgeCases[], errorHandling[], adminControls[], analyticsEvents[], notificationsTriggered[], permissionsNeeded[], dataPrivacyNotes[], performanceExpectations, acceptanceCriteria[], estimatedComplexity, changeMode?, changeRationale?, existingFileHints?)`,
      refineMaxTokens: 13000,
      mustFix: spine ? moduleMustFix(spine, m.name) : undefined,
    })
  }

  // One retry for a module whose call failed outright — a single provider
  // hiccup should not cost the founder the whole stage.
  const moduleSpecs = await mapLimit(planned, MODULE_CONCURRENCY, m =>
    specModule(m).catch(() => specModule(m)))

  let all: FeatureSpecOutput[] = planned.flatMap((m, i) =>
    (moduleSpecs[i] ?? []).map(s => ({ ...s, module: s.module || m.name, scope: m.kind })))

  // Required features from third-party services' official docs that no module
  // call covered get specs of their own, filed under the module they belong to.
  if (spine) {
    const covered = new Set(all.flatMap(s => s.satisfiesObligations ?? []))
    const unmet = mustObligations(spine, "required_feature").filter(o => !covered.has(o.id))
    if (unmet.length) {
      const extra = await specObligations(unmet, planned, context, systemPrompt, projectName, isUpgrade).catch(err => {
        rethrowByoSignal(err)
        console.warn("[feature specs] obligation specs failed:", (err as Error)?.message)
        return [] as FeatureSpecOutput[]
      })
      const kindOf = new Map(planned.map(m => [m.name, m.kind]))
      all = [...all, ...extra.map(s => ({ ...s, scope: kindOf.get(s.module) ?? "mvp" }))]
    }
  }
  if (spine) all = repairFeatureSpecs(all, spine).specs as FeatureSpecOutput[]
  if (!all.length) throw new Error("AI generated no feature specs")
  return all
}

/**
 * Specs for third-party obligations of kind "required_feature" that no module
 * call implemented — one call for all of them, each filed under the existing
 * module it belongs to.
 */
async function specObligations(
  unmet: ServiceObligation[],
  planned: Array<{ name: string; kind: "mvp" | "later"; release: number }>,
  context: string,
  systemPrompt: string,
  projectName: string,
  isUpgrade: boolean,
): Promise<FeatureSpecOutput[]> {
  const userPrompt = `${context}

These features are REQUIRED by the official documentation of third-party services ${projectName} uses, and no feature spec implements them yet:
${unmet.map(o => `  • ${o.id} — ${o.title}: ${o.requirement}${o.appliesWhen ? ` (when ${o.appliesWhen})` : ""} [source: ${o.sourceUrl} — "${o.quote}"]`).join("\n")}

Write one full feature spec for each (two obligations may share a spec when one feature satisfies both). File each under the EXISTING module it belongs to — exact name from: ${planned.map(m => `${m.name}${m.kind === "later" ? ` [release ${m.release}]` : " [MVP]"}`).join(", ")}. Put the obligation id(s) in "satisfiesObligations". Use the same depth as every other spec.

${SPEC_RULES}

Return a JSON array of feature specs:
${specJsonShape(projectName, isUpgrade)}`

  const result = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    temperature: 0.25,
    maxTokens: 14000,
    reasoningEffort: "low",
    timeoutMs: 180_000,
    systemPrompt,
    userPrompt,
  })
  const parsed = await safeParseJSON<FeatureSpecOutput[]>(result.content, "openai")
  return Array.isArray(parsed) ? parsed : []
}
