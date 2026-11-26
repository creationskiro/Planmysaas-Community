/**
 * generate-phase-plan.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * STEP 4 OF THE GENERATION PIPELINE
 *
 * Generates a realistic, team-aware phased development plan that sequences
 * module delivery, identifies critical path, defines go-live criteria, and
 * provides infrastructure checkpoints across all phases.
 *
 * Expert Role: Seasoned CTO + Technical Project Manager for SaaS launches
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { generate, safeParseJSON } from "../router"
import { critiqueAndRefine } from "./critique-refine"
import { buildProjectContext, buildSystemPrompt, type GroundingBlocks } from "../build-project-context"
import type { ProductDefinitionOutput } from "./generate-product-definition"
import type { ArchitectureOutput } from "./generate-architecture"
import { MODELS } from "@/lib/ai/models"
import type { BlueprintSpine } from "@/lib/blueprint/spine"
import { checkPhasePlan, repairPhasePlan, toRefineIssues } from "@/lib/blueprint/consistency"

export interface PhaseDeliverable {
  name: string
  description: string
  demoable: boolean
}

export interface PhaseRisk {
  risk: string
  probability: "low" | "medium" | "high"
  impact: "low" | "medium" | "high"
  mitigation: string
  contingency: string
}

export interface PhaseInfraCheckpoint {
  task: string
  owner: "frontend" | "backend" | "devops" | "fullstack"
  description: string
}

export interface Phase {
  phaseNumber: number
  name: string
  goal: string
  description: string
  milestones: string[]
  deliverables: PhaseDeliverable[]
  risks: PhaseRisk[]
  estimatedWeeks: number
  definitionOfDone: string[]
  featuresIncluded: string[]
  modulesUnlocked: string[]
  dependsOn: string[]
  teamFocus: string
  parallelWorkstreams: { stream: string; tasks: string[] }[]
  infraCheckpoints: PhaseInfraCheckpoint[]
  qualityGates: string[]
  demoMoment: string
}

export interface PhasePlanOutput {
  phases: Phase[]
  totalEstimatedWeeks: number
  criticalPath: string
  recommendation: string
  teamComposition: { role: string; count: number; phasesActive: number[] }[]
  goLiveCriteria: string[]
  postLaunchPhase: string
  velocityAssumptions: string
}

/** One release's slice of the plan — the MVP, or one later release. */
interface ReleaseGroup {
  /** "MVP" or "Release N". */
  label:    string
  isMvp:    boolean
  release:  number
  modules:  string[]
  features: Array<{ title: string; module: string | null; priority: string | null; scope: string | null }>
  /** Labels of the releases that ship before this one. */
  before:   string[]
}

async function planRelease(
  group: ReleaseGroup,
  projectName: string,
  def: ProductDefinitionOutput,
  projectType: string,
  arch?: ArchitectureOutput,
  /** Optional retrieval grounding from the Nova v3 pipeline. */
  grounding?: GroundingBlocks,
  /** Validation-findings briefing (Sprint 7 handoff). When present, the
   *  plan inserts a "Phase 0: Validation Experiments" prefix so the
   *  founder de-risks BEFORE writing the bulk of the code, and orders
   *  remaining phases around top risks + experiment success metrics. */
  validationContextPromptBlock?: string | null,
  /** The feature specs to schedule and the spine (with components) — from
   *  lib/blueprint/context.ts. Without them the plan can only schedule module
   *  names, and it used to invent component names to fill milestones. */
  opts?: {
    features?: Array<{ title: string; module: string | null; priority: string | null; scope: string | null }>
    spine?:    { block: string; spine: BlueprintSpine } | null
  },
): Promise<PhasePlanOutput> {
  const context = buildProjectContext({
    name: projectName,
    coreModules: def.coreModules.map(m => m.name),
    advancedModules: def.advancedModules.map(m => m.name),
    userRoles: def.userRoles.map(r => r.name),
    successMetrics: def.successMetrics.map(s => `${s.metric}: ${s.target}`),
    techStack: arch?.techStack,
    archNodes: opts?.spine ? undefined : arch?.nodes.map(n => n.label),
    services: arch?.workerTopology?.workers?.map(w => w.name),
    validationContextPromptBlock,
  }) + (opts?.spine?.block ? `\n\n${opts.spine.block}` : "")

  const systemPrompt = buildSystemPrompt(
    `You are a seasoned CTO who has launched 20+ SaaS products from MVP to production, with direct experience managing cross-functional engineering teams of 2-15 people.

You specialize in:
- Breaking complex products into logical, shippable phases
- Identifying critical path dependencies that control project timelines
- Balancing speed-to-market with technical debt
- Structuring parallel workstreams to maximize team throughput
- Defining infrastructure checkpoints that prevent costly rewrites later

Your phase plans are used by engineering managers to:
- Hire the right people at the right time
- Set realistic investor expectations
- Prioritize ruthlessly on the MVP scope
- Identify and mitigate blockers before they hit

You know that the biggest planning mistakes are:
1. Underestimating auth and billing complexity (always phase 1)
2. Skipping infrastructure setup until it's an emergency
3. Not defining go-live criteria in advance
4. Ignoring post-launch operational needs
5. Treating "done" as "feature complete" instead of "production-ready"

You plan for the team, budget and timeline the PROJECT BRIEF states — a solo founder building with AI coding tools, freelancers, or an in-house team each get a different plan — with realistic velocity and real-world complexity. Only when the brief says NOT DECIDED do you assume 2-4 engineers, and you say so in velocityAssumptions.`,
    grounding,
  )

  const userPrompt = `${context}

Generate the DEVELOPMENT PHASE PLAN for the ${group.isMvp ? "MVP release" : group.label} of ${projectName} (type: ${projectType}).

This is STEP 4 of the pipeline. The blueprint covers the complete product; this call plans ONE release of it: ${group.label}. ${group.isMvp
  ? "The MVP ships first."
  : `It starts after ${group.before.join(", ")} ${group.before.length > 1 ? "have" : "has"} shipped — everything in ${group.before.length > 1 ? "them" : "it"} already exists and is live. Do NOT plan any of it again (no validation, MVP, storefront or launch-safeguard phases for work already shipped): plan ONLY the ${group.label} features listed below, and every phase ships at least one of them.`} The plan must be realistic for the team, budget and timeline in the PROJECT BRIEF (2-4 engineers only if the brief leaves the team NOT DECIDED) and specific to ${projectName}'s module set.
${validationContextPromptBlock && group.isMvp ? `
VALIDATION-GROUNDED PHASE STRUCTURE (priority directive):
- INSERT a "Phase 0: Validation Experiments" as phaseNumber 0 BEFORE all build phases. Its deliverables are the experiments listed in the VALIDATION CONTEXT (each with hypothesis, runtime, cost, success metric). Phase 0 estimatedWeeks = sum of experiment runtimeDays / 5 (rounded up). definitionOfDone = "every experiment has a pass/fail decision recorded".
- Validation experiments that pass become acceptance criteria for build phases. Validation experiments that FAIL trigger an explicit pivot before any build phase starts — call this out in the recommendation field.
- Order build phases by RISK descent: tackle the top validated risks (topRisks list) in early phases when sunk cost is low. Each phase's risks[] field MUST cite the validated risk it mitigates.
- Phase 1 should ship something a validated PERSONA can actually USE (not just an internal demo). demoMoment must reference the persona by name.
- goLiveCriteria MUST include hitting the success metrics from the validation experiments AND the SAM/SOM thresholds from the market section.
` : ""}

MODULES IN ${group.label.toUpperCase()}:
${group.modules.map(name => {
  const m = [...def.coreModules, ...def.advancedModules].find(x => x.name === name) as { name: string; description?: string; rationale?: string } | undefined
  return `  • ${name}${m?.description ? `: ${m.description}` : m?.rationale ? `: ${m.rationale}` : ""}`
}).join("\n")}
${group.features.length ? `
FEATURES TO SCHEDULE IN ${group.label.toUpperCase()} — every one of these exact titles appears in exactly one phase's "featuresIncluded", and no other feature does:
${group.features.map(f => `  • ${f.title}${f.priority ? ` [${f.priority}]` : ""}${f.module ? ` — ${f.module}` : ""}`).join("\n")}
` : ""}

Success metrics we need to hit:
${def.successMetrics.map(s => `  • ${s.metric}: ${s.target} — ${s.rationale}`).join("\n")}

PHASE PLAN RULES:

PHASE COUNT & NAMING:
- ${group.isMvp ? "Usually 2-4 phases (1-4 weeks each), the last ending in the MVP launch." : "Usually 1-3 phases (1-6 weeks each), the last ending in this release's launch."}
- Every phase name starts with "${group.isMvp ? "MVP" : group.label} — ".
- Every phase, later releases included, has a numeric "estimatedWeeks" — your best estimate. "Not decided" does not apply to estimates.
- Each feature title appears in exactly ONE phase — the one that ships it.
- Phase names must be specific to ${projectName}: "Research Engine MVP" not "Phase 2"
- NEVER use generic names like "Foundation", "Core Features", "Polish"
- Each phase must have a clear BEGIN state (what exists before) and END state (what is newly unlocked)

SEQUENCE RULES:
${group.isMvp ? `- Phase 1 is a thin vertical slice a real user can hit: just enough auth, data and shell to run the riskiest MVP module end to end. Never a setup-only phase.
- "Access & Permissions" and "Activity & Audit Trail" ship in the same phase as the first product feature or earlier — every later feature enforces the permission matrix and writes activity events from day one. The Staff Console and Customer 360 ship before launch (before the first paying customer), not after.
- Each later phase adds the next MVP module(s) in order of validated risk and dependency.
- Payments land before launch only if a decided plan charges money at launch.` : `- Order this release's phases by dependency and customer value; each phase ships something a customer can use.
- Every feature here enforces the permission matrix and writes activity events, like everything before it.`}
- A feature's phase must come after every phase that builds a component it depends on.
- Third-party "review" obligations (OAuth app verification, app-store review, sender registration, security assessments) gate a launch: schedule each in the phase before the launch that needs it, with its lead time, and name it in a milestone.

FEATURES & COMPONENTS (cross-stage links — use exact names):
- "featuresIncluded": the exact feature titles from the list above that this phase ships. Every listed feature appears in exactly one phase.
- "modulesUnlocked": the exact architecture component labels this phase builds or extends (from ARCHITECTURE COMPONENTS in the spine).
- Milestones, descriptions and names may only mention components by those exact labels. Never coin a new "${projectName} <Something> Service/Console/Layer" — if it is not in the architecture, it does not exist.

MILESTONES (minimum 4 per phase):
- Reference the exact feature titles and component labels
- Each milestone is a shippable, demonstrable moment
- Last milestone of each phase = demoMoment ready

DELIVERABLES (minimum 3 per phase):
- Tangible outputs: "Working Google OAuth login", "Admin user management table with pagination"
- "demoable" = can this be shown to a stakeholder?

RISKS (minimum 2 per phase):
- "probability" and "impact" rated: low/medium/high
- "mitigation" is the proactive action BEFORE risk hits
- "contingency" is the fallback IF risk hits

PARALLEL WORKSTREAMS:
- Define what the frontend and backend teams work on concurrently
- Helps maximize throughput for teams with 2+ engineers

INFRASTRUCTURE CHECKPOINTS (minimum 2 per phase):
- Tasks that must be done for this phase's infrastructure needs
- Owner: frontend/backend/devops/fullstack
- E.g., "Set up BullMQ workers on Railway" or "Configure R2 storage bucket"

QUALITY GATES (minimum 3 per phase):
- Testable criteria that must pass BEFORE moving to next phase
- E.g., "All auth flows tested on mobile", "Database migrations reversible tested"

DEFINITION OF DONE (minimum 4 per phase):
- Specific, testable completion criteria
- E.g., "User can create workspace, invite member, and switch between workspaces"

TEAM COMPOSITION:
- What roles are active in each phase (phase numbers as array)
- E.g., { role: "Backend Engineer", count: 1, phasesActive: [1, 2, 3, 4] }

GO-LIVE CRITERIA (minimum 6):
- What must be true before ${projectName} is ready for real users
- Include: security audit, performance benchmarks, error monitoring, billing tested, support docs

POST-LAUNCH PHASE:
- One paragraph on what steady-state looks like post-launch (monitoring, iteration, support)

VELOCITY ASSUMPTIONS:
- One sentence on what team size and capacity the estimates assume

Return this JSON schema:
{
  "phases": [
    {
      "phaseNumber": 1,
      "name": "Specific phase name for ${projectName}",
      "goal": "One sentence on what this phase proves or unlocks",
      "description": "2-3 sentences on what the team focuses on",
      "milestones": ["Specific milestone with module name", "..."],
      "deliverables": [
        { "name": "What ships", "description": "What user/dev sees", "demoable": true }
      ],
      "risks": [
        { "risk": "Specific risk", "probability": "low|medium|high", "impact": "low|medium|high", "mitigation": "Proactive action", "contingency": "Fallback if risk hits" }
      ],
      "estimatedWeeks": 3,
      "definitionOfDone": ["Users can do X", "Y is testable", "..."],
      "featuresIncluded": ["Exact feature title shipped in this phase", "..."],
      "modulesUnlocked": ["Exact architecture component label built or extended in this phase", "..."],
      "dependsOn": ["Phase N completion", "External service setup"],
      "teamFocus": "Backend lead on auth + schema; Frontend on shell + routing",
      "parallelWorkstreams": [
        { "stream": "Backend", "tasks": ["Task 1", "Task 2"] },
        { "stream": "Frontend", "tasks": ["Task 1", "Task 2"] }
      ],
      "infraCheckpoints": [
        { "task": "Infrastructure task", "owner": "devops", "description": "Why this is needed in this phase" }
      ],
      "qualityGates": ["Gate 1 that must pass", "Gate 2", "Gate 3"],
      "demoMoment": "The specific moment at end of phase that can be demoed to stakeholders"
    }
  ],
  "totalEstimatedWeeks": 18,
  "criticalPath": "Auth → Workspace → Project Creation → Research Engine → Generation Pipeline — any delay in Research Engine blocks 3 subsequent features",
  "recommendation": "One specific, actionable piece of advice for the ${projectName} team",
  "teamComposition": [
    { "role": "Role name", "count": 1, "phasesActive": [1, 2, 3] }
  ],
  "goLiveCriteria": ["Criterion 1", "Criterion 2", "Criterion 3", "..."],
  "postLaunchPhase": "Description of steady-state operations and iteration cadence post-launch",
  "velocityAssumptions": "Estimates assume X engineers at Y hours/week with Z experience level"
}`

  const result = await generate({
    provider: "openai",
    model: MODELS.openai.chat,
    temperature: 0.25,
    // The complete product spans the MVP and every later release — 8-12
    // phases with full detail. Sized up front: a truncation costs a full retry.
    maxTokens: 20000,
    // Structured output: JSON mode stops the occasional malformed array that
    // failed a whole release on a live run.
    jsonMode: true,
    systemPrompt,
    userPrompt,
  })

  const draft = await safeParseJSON<PhasePlanOutput>(result.content, "openai")
  // Checked against this release only: its own features must all be
  // scheduled here; the other releases are planned by their own calls.
  const fullSpine = opts?.spine?.spine ?? null
  const spine = fullSpine ? { ...fullSpine, features: group.features } : null

  return critiqueAndRefine<PhasePlanOutput>({
    artifactName: "Phase Plan",
    artifact: draft,
    contextBlock: context,
    critiqueFocus: `PHASE-PLAN SPECIFIC:
- Phase 1 MUST ship the validated riskiest-assumption test or first-revenue path — flag if Phase 1 is scaffolding/setup instead of something users hit.
- Sequencing must follow real dependencies + validated priority, not feature size or arbitrary order. Flag ordering with no rationale.
- Each phase needs a concrete exit criterion tied to a validated success metric or experiment. Flag vague "MVP done" / "launch".
- Flag any phase that builds beyond the validated MVP before the core hypothesis is proven.
- Flag any milestone that names a component or feature not in the spine, any listed feature missing from featuresIncluded, any feature in two phases, and any feature from another release.`,
    schemaHint: `the same PhasePlanOutput JSON object (phases[] with phaseNumber/name/goal/description/milestones/deliverables/risks/estimatedWeeks/definitionOfDone/featuresIncluded/modulesUnlocked/dependsOn, and any other fields present in the draft)`,
    refineMaxTokens: 22000,
    mustFix: spine
      ? (plan) => toRefineIssues(checkPhasePlan(Array.isArray(plan?.phases) ? plan.phases : [], spine))
      : undefined,
  })
}

/**
 * The phase plan of the COMPLETE product: the MVP release first, then every
 * later release in order — every module and every feature scheduled.
 *
 * Each release is planned by its own call, in parallel, and the phases are
 * joined and numbered here. One call for the whole product was unreliable: on
 * a live run it scheduled the MVP well once, and the next time packed every
 * later-release feature into the last MVP phase and left two MVP phases empty
 * — and its refine pass could not untangle it. Splitting by release makes
 * that mistake impossible by construction.
 */
export async function generatePhasePlan(
  projectName: string,
  def: ProductDefinitionOutput,
  projectType: string,
  arch?: ArchitectureOutput,
  grounding?: GroundingBlocks,
  validationContextPromptBlock?: string | null,
  opts?: {
    features?: Array<{ title: string; module: string | null; priority: string | null; scope: string | null }>
    spine?:    { block: string; spine: BlueprintSpine } | null
  },
): Promise<PhasePlanOutput> {
  const features = opts?.features ?? []
  const isLater = (scope: string | null) => scope === "later" || scope === "deferred"
  const releaseOf = new Map(def.advancedModules.map(m => [m.name, m.release ?? 2]))

  const groups: ReleaseGroup[] = [{
    label: "MVP", isMvp: true, release: 1,
    modules:  def.coreModules.map(m => m.name),
    features: features.filter(f => !isLater(f.scope)),
    before:   [],
  }]
  const releases = [...new Set(def.advancedModules.map(m => m.release ?? 2))].sort((a, b) => a - b)
  for (const r of releases) {
    const modules = def.advancedModules.filter(m => (m.release ?? 2) === r).map(m => m.name)
    groups.push({
      label: `Release ${r}`, isMvp: false, release: r, modules,
      features: features.filter(f => isLater(f.scope) && (releaseOf.get(f.module ?? "") ?? 2) === r),
      before:   groups.map(g => g.label),
    })
  }

  // One retry per release: a single bad response should not fail the plan.
  const plans = await Promise.all(groups.map(g => {
    const run = () => planRelease(g, projectName, def, projectType, arch, grounding, validationContextPromptBlock, opts)
    return run().catch(() => run())
  }))

  // Join in release order. The model's own release label is stripped and the
  // right one put on ("Release 1 — …" came back from a Release 3 call).
  const strip = (n: string) => n
    .replace(/^\s*(MVP|Release\s*\d+)(\s*,?\s*phase\s*\d+)?\s*[—–:-]\s*/i, "")
    .replace(/^\s*(MVP|Release\s*\d+)(\s*,?\s*phase\s*\d+)?\s*[—–:-]\s*/i, "")
  let joined: Array<{ ph: Phase; g: number }> = []
  plans.forEach((plan, i) => {
    for (const ph of [...(plan.phases ?? [])].sort((a, b) => a.phaseNumber - b.phaseNumber)) {
      joined.push({ ph: { ...ph, name: `${groups[i].label} — ${strip(ph.name ?? "")}`.trim() }, g: i })
    }
  })

  // Provisional numbering across releases first — each release's plan starts
  // at 1, and the repair below keeps a feature in its earliest phase.
  let provisional = 1
  joined = joined.map(j => ({ ...j, ph: { ...j.ph, phaseNumber: groups[j.g].isMvp && j.ph.phaseNumber === 0 ? 0 : provisional++ } }))

  // Deterministic finish — what each release's refine could not fix:
  //   1. canonical names, each feature in one phase only (repairPhasePlan);
  //   2. a feature no phase lists goes into its release's last phase;
  //   3. a build phase left with no feature is dropped, unless it closes its
  //      release (a launch gate).
  const fullSpine = opts?.spine?.spine
  if (fullSpine) {
    const repaired = repairPhasePlan(joined.map(j => j.ph), fullSpine).phases
    joined = joined.map((j, k) => ({ ...j, ph: repaired[k] }))
    groups.forEach((group, gi) => {
      const mine = joined.filter(j => j.g === gi && j.ph.phaseNumber !== 0)
      if (!mine.length) return
      const listed = new Set(joined.flatMap(j => j.ph.featuresIncluded ?? []))
      const missing = group.features.map(f => f.title).filter(t => !listed.has(t))
      if (missing.length) {
        const last = mine[mine.length - 1].ph
        last.featuresIncluded = [...(last.featuresIncluded ?? []), ...missing]
      }
    })
    joined = joined.filter((j, k) => {
      if (j.ph.phaseNumber === 0 && groups[j.g].isMvp) return true
      if ((j.ph.featuresIncluded ?? []).length > 0) return true
      const later = joined.slice(k + 1).some(x => x.g === j.g)
      return !later && joined.filter(x => x.g === j.g).length > 1   // closing launch gate
    })
  }

  // Number the phases 1..n; a Phase 0 of validation experiments keeps its 0.
  let next = 1
  const phases: Phase[] = joined.map(({ ph, g }) => ({
    ...ph,
    phaseNumber: groups[g].isMvp && ph.phaseNumber === 0 ? 0 : next++,
  }))

  const mvp = plans[0]
  const last = plans[plans.length - 1]
  return {
    ...mvp,
    phases,
    totalEstimatedWeeks: phases.reduce((n, p) => n + (typeof p.estimatedWeeks === "number" ? p.estimatedWeeks : 0), 0),
    postLaunchPhase: last.postLaunchPhase ?? mvp.postLaunchPhase,
    recommendation: [mvp.recommendation, ...plans.slice(1).map((p, i) => p.recommendation ? `${groups[i + 1].label}: ${p.recommendation}` : "")].filter(Boolean).join(" "),
  }
}
