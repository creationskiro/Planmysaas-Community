/**
 * The one loader every blueprint stage reads its upstream from.
 *
 * Before this, each of the fourteen generation routes assembled its own
 * context with its own query, and most passed the model only NAMES of what
 * came before: phases saw feature titles and node labels; technical design saw
 * eight of the feature titles and none of the roles, plans or scope; feature
 * specs saw no architecture at all (a `type === "module"` filter that no node
 * ever matched). Research reached product definition with its pain points and
 * market gaps blank (`c.cluster` / `g.gap` on rows whose fields are `theme` /
 * `feature`). A model that is never shown a decision cannot keep it.
 *
 * loadBlueprintContext() reads every upstream artifact ONCE, by the single
 * current-version rule (current.ts), with full content, and derives the spine
 * (spine.ts). renderUpstream() turns it into the block a given stage needs:
 * the binding spine first, then the detail of the stages directly above it.
 */

import { db } from "@/lib/db"
import { SECURITY_PLAN_RULES } from "@/lib/blueprint/security-baseline"
import type {
  ProjectIdea, ProductDefinition, ResearchInsight, ProblemCluster, Competitor,
  FeatureGap, SuggestedFeature, SuggestedModule,
} from "@/generated/prisma/client"
import { CURRENT } from "./current"
import { deriveSpine, renderSpine, type BlueprintSpine, type SpineReader } from "./spine"
import { ensurePlatformBaseline } from "./baseline"
import { servicesFromPlan } from "@/lib/services/plan"
import { loadDigests, serviceKeys } from "@/lib/services/store"
import type { ServiceDigest } from "@/lib/services/types"
import type { ResearchContext } from "@/lib/ai/build-project-context"
import type { ProductDefinitionOutput } from "@/lib/ai/tasks/generate-product-definition"
import type { ArchitectureOutput, ArchNode } from "@/lib/ai/tasks/generate-architecture"
import type { ExistingAppFacts } from "@/lib/upgrade-mode/existing-app-facts"
import type { InformalSource } from "@/lib/informal-sources/types"

// ── Snapshots ────────────────────────────────────────────────────────────────

export interface ArchitectureSnapshot {
  versionId:  string
  versionTag: string
  createdAt:  Date
  nodes: Array<{
    label:            string
    type:             string
    description:      string
    tech:             string | null
    layer:            string | null
    responsibilities: string[]
    servesModules:    string[]
  }>
  edges: Array<{ from: string; to: string; label: string | null }>
  meta:  Record<string, unknown> | null
}

export interface FeatureSnapshot {
  versionId:  string
  versionTag: string
  createdAt:  Date
  specs: Array<{
    title:              string
    module:             string | null
    actor:              string | null
    priority:           string | null
    scope:              string | null
    purpose:            string | null
    workflow:           string | null
    inputs:             string[]
    outputs:            string[]
    rules:              string[]
    states:             string[]
    permissions:        string[]
    acceptanceCriteria: string[]
    serviceObligations: string[]
  }>
}

export interface TechDesignSnapshot {
  versionId:  string
  versionTag: string
  createdAt:  Date
  dataModels: Array<{ name: string; fields: string[]; relations: string[]; notes: string | null }>
  services:   Array<{ name: string; responsibility: string | null; dependencies: string[] }>
  endpoints:  Array<{ group: string; method: string; path: string; description: string | null; roles: string[] }>
  jobs:       Array<{ name: string; trigger: string | null; description: string | null }>
}

export interface PhaseSnapshot {
  versionId:  string
  versionTag: string
  createdAt:  Date
  phases: Array<{
    phaseNumber:    number
    name:           string
    description:    string | null
    estimatedWeeks: number | null
    milestones:     string[]
    featureRefs:    string[]
    moduleRefs:     string[]
  }>
}

export interface BlueprintContext {
  projectId:         string
  workspaceId:       string
  name:              string
  category:          string | null
  projectType:       string | null
  idea:              ProjectIdea | null
  productDefinition: ProductDefinitionOutput | null
  productDefinitionUpdatedAt: Date | null
  research:          ResearchContext | undefined
  architecture:      ArchitectureSnapshot | null
  features:          FeatureSnapshot | null
  techDesign:        TechDesignSnapshot | null
  phases:            PhaseSnapshot | null
  /** Deep validation findings (or the promoted snapshot), plus the upgrade
   *  briefing for kind="upgrade" projects. "" when the project has neither. */
  validationBlock:   string
  /** Project.founderNotes, formatted. "" when blank. */
  founderBlock:      string
  existingApp:       ExistingAppFacts | null
  informalSources:   InformalSource[] | null
  /** What the official docs of each third-party service the plan uses
   *  oblige it to do (lib/services). Read from the store, never researched
   *  here — the architecture and features stages do the reading. */
  services:          ServiceDigest[]
  spine:             BlueprintSpine
}

// ── Json helpers ─────────────────────────────────────────────────────────────

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
const text = (v: unknown): string => (typeof v === "string" ? v : "")

/** A Json list column as readable lines, whatever shape a writer stored. */
export function asLines(v: unknown): string[] {
  return arr(v).map(item => {
    if (typeof item === "string") return item
    if (item && typeof item === "object") {
      const o = item as Record<string, unknown>
      return Object.values(o).filter(x => typeof x === "string" || typeof x === "number").join(" — ")
    }
    return String(item ?? "")
  }).filter(Boolean)
}

/** ProductDefinition row → the generator's output type, with safe defaults. */
export function productDefinitionFromRow(row: ProductDefinition | null, productName: string): ProductDefinitionOutput | null {
  if (!row) return null
  // The platform baseline is guaranteed on read too, so a definition written
  // before it existed binds later stages the same way (baseline.ts).
  return ensurePlatformBaseline({
    vision:                  row.vision ?? "",
    missionStatement:        row.missionStatement ?? "",
    valueProposition:        row.valueProposition ?? "",
    userRoles:               arr(row.userRoles) as ProductDefinitionOutput["userRoles"],
    adminRoles:              arr(row.adminRoles) as ProductDefinitionOutput["adminRoles"],
    coreModules:             arr(row.coreModules) as ProductDefinitionOutput["coreModules"],
    advancedModules:         arr(row.advancedModules) as ProductDefinitionOutput["advancedModules"],
    successMetrics:          arr(row.successMetrics) as ProductDefinitionOutput["successMetrics"],
    nonGoals:                arr(row.nonGoals).filter((x): x is string => typeof x === "string"),
    differentiators:         arr(row.differentiators).filter((x): x is string => typeof x === "string"),
    monetizationNotes:       row.monetizationNotes ?? "",
    pricingTiers:            arr(row.pricingTiers) as ProductDefinitionOutput["pricingTiers"],
    scalabilityNotes:        row.scalabilityNotes ?? "",
    suggestedPremiumModules: [],
    completenessScore:       0,
  }, productName).pd
}

/** Research run with relations → the generators' ResearchContext. Reads the
 *  fields the rows actually have (theme, feature/opportunity, insight). */
interface ResearchRunWithFindings {
  insights:          ResearchInsight[]
  clusters:          ProblemCluster[]
  competitors:       Competitor[]
  gaps:              FeatureGap[]
  suggestedFeatures: SuggestedFeature[]
  suggestedModules:  SuggestedModule[]
}

export function researchContextFromRun(run: ResearchRunWithFindings | null | undefined): ResearchContext | undefined {
  if (!run) return undefined
  return {
    insights: run.insights.map(i => i.insight).filter(Boolean).slice(0, 10),
    competitors: run.competitors.map(c => ({
      name:       c.name,
      strengths:  asLines(c.strengths).slice(0, 3),
      weaknesses: asLines(c.weaknesses).slice(0, 3),
    })),
    problemClusters: run.clusters.map(c => ({ cluster: c.theme, frequency: c.frequency ?? 1 })).filter(c => c.cluster),
    marketGaps: run.gaps
      .map(g => [g.feature, g.opportunity].filter(Boolean).join(" — "))
      .filter(Boolean)
      .slice(0, 8),
    suggestedFeatures: run.suggestedFeatures.map(f => f.name).filter(Boolean).slice(0, 10),
    suggestedModules:  run.suggestedModules.map(m => m.name).filter(Boolean),
  }
}

/** The include fragment for "the latest finished research run, with what the
 *  generators read". Research writes status "completed"; "complete" is kept
 *  for older rows. */
export const RESEARCH_INCLUDE = {
  where:   { status: { in: ["completed", "complete"] } },
  orderBy: { createdAt: "desc" as const },
  take:    1,
  // Every child list is ordered: the generators' prompts are built from these
  // rows, and the founder's-own-AI mode (lib/ai/byo-script.ts) recognises an
  // answered prompt by its exact text — an unordered read reshuffled it.
  include: {
    insights:          { orderBy: { id: "asc" as const } },
    clusters:          { orderBy: { id: "asc" as const } },
    competitors:       { take: 10, orderBy: { id: "asc" as const } },
    gaps:              { take: 10, orderBy: { id: "asc" as const } },
    suggestedFeatures: { take: 10, orderBy: { id: "asc" as const } },
    suggestedModules:  { orderBy: { id: "asc" as const } },
  },
}

// ── Loader ───────────────────────────────────────────────────────────────────

export async function loadBlueprintContext(projectId: string): Promise<BlueprintContext> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    include: {
      idea:                    true,
      productDefinition:       true,
      researchRuns:            RESEARCH_INCLUDE,
      architectureVersions:    { ...CURRENT.architecture, include: { nodes: { orderBy: { order: "asc" } }, edges: { orderBy: { id: "asc" } } } },
      featureSpecVersions:     { ...CURRENT.features, include: { specs: { orderBy: { order: "asc" } } } },
      technicalDesignVersions: { ...CURRENT.techDesign, include: {
        dataModels: { orderBy: { id: "asc" } },
        services:   { orderBy: { id: "asc" } },
        apiGroups:  { orderBy: { id: "asc" }, include: { endpoints: { orderBy: { id: "asc" } } } },
        jobs:       { orderBy: { id: "asc" } },
      } },
      phasePlanVersions:       { ...CURRENT.phases, include: { phases: { orderBy: { phaseNumber: "asc" } } } },
    },
  })
  if (!project) throw new Error(`Project ${projectId} not found`)

  const [{ getValidationPromptBlock }, { readUpgradeContext, formatUpgradeContextForPrompt }, { founderContextBlock }, { getLatestExistingAppFacts }] =
    await Promise.all([
      import("@/lib/project-validation/validation-block"),
      import("@/lib/idea-validation/promotion-context"),
      import("@/lib/ai/founder-context"),
      import("@/lib/upgrade-mode/existing-app-facts"),
    ])

  const [validation, founderBlock, existingApp] = await Promise.all([
    getValidationPromptBlock(projectId).catch(() => ""),
    founderContextBlock(projectId).catch(() => ""),
    getLatestExistingAppFacts(projectId).catch(() => null),
  ])
  const upgrade = readUpgradeContext(project.upgradeContextJson)
  const validationBlock = [validation, upgrade ? formatUpgradeContextForPrompt(upgrade) : ""].filter(Boolean).join("\n\n")

  const archRow = project.architectureVersions[0] ?? null
  const architecture: ArchitectureSnapshot | null = archRow ? (() => {
    const byId = new Map(archRow.nodes.map(n => [n.id, n.label]))
    return {
      versionId:  archRow.id,
      versionTag: archRow.versionTag,
      createdAt:  archRow.createdAt,
      meta:       (archRow.meta as Record<string, unknown> | null) ?? null,
      nodes: archRow.nodes.map(n => {
        const m = obj(n.meta)
        return {
          label:            n.label,
          type:             n.type,
          description:      n.description ?? "",
          tech:             typeof m.tech === "string" ? m.tech : null,
          layer:            typeof m.layer === "string" ? m.layer : null,
          responsibilities: asLines(m.responsibilities),
          servesModules:    asLines(m.servesModules),
        }
      }),
      edges: archRow.edges
        .map(e => ({ from: byId.get(e.fromNodeId) ?? "", to: byId.get(e.toNodeId) ?? "", label: e.label }))
        .filter(e => e.from && e.to),
    }
  })() : null

  const featRow = project.featureSpecVersions[0] ?? null
  const features: FeatureSnapshot | null = featRow ? {
    versionId:  featRow.id,
    versionTag: featRow.versionTag,
    createdAt:  featRow.createdAt,
    specs: featRow.specs.map(s => ({
      title:              s.title,
      module:             s.module,
      actor:              s.actor,
      priority:           s.priority,
      scope:              s.scope,
      purpose:            s.purpose,
      workflow:           s.workflow,
      inputs:             asLines(s.inputs),
      outputs:            asLines(s.outputs),
      rules:              asLines(s.rules),
      states:             asLines(s.states),
      permissions:        asLines(s.permissions),
      acceptanceCriteria: asLines(s.acceptanceCriteria),
      serviceObligations: asLines(s.serviceObligations),
    })),
  } : null

  const tdRow = project.technicalDesignVersions[0] ?? null
  const techDesign: TechDesignSnapshot | null = tdRow ? {
    versionId:  tdRow.id,
    versionTag: tdRow.versionTag,
    createdAt:  tdRow.createdAt,
    dataModels: tdRow.dataModels.map(m => ({ name: m.name, fields: asLines(m.fields), relations: asLines(m.relations), notes: m.notes })),
    services:   tdRow.services.map(s => ({ name: s.name, responsibility: s.responsibility, dependencies: asLines(s.dependencies) })),
    endpoints:  tdRow.apiGroups.flatMap(g => g.endpoints.map(e => ({
      group: g.name, method: e.method, path: e.path, description: e.description, roles: asLines(e.roles),
    }))),
    jobs:       tdRow.jobs.map(j => ({ name: j.name, trigger: j.trigger, description: j.description })),
  } : null

  const phRow = project.phasePlanVersions[0] ?? null
  const phases: PhaseSnapshot | null = phRow ? {
    versionId:  phRow.id,
    versionTag: phRow.versionTag,
    createdAt:  phRow.createdAt,
    phases: phRow.phases.map(p => ({
      phaseNumber:    p.phaseNumber,
      name:           p.name,
      description:    p.description,
      estimatedWeeks: p.estimatedWeeks,
      milestones:     asLines(p.milestones),
      featureRefs:    asLines(p.featureRefs),
      moduleRefs:     asLines(p.moduleRefs),
    })),
  } : null

  const productDefinition = productDefinitionFromRow(project.productDefinition, project.name)
  const detected = servicesFromPlan({ architecture, idea: project.idea, productDefinition })
  const services = await loadDigests(serviceKeys(detected.known, detected.unknown))

  const spine = deriveSpine({
    projectName:       project.name,
    projectType:       project.projectType,
    idea:              project.idea,
    platforms:         { targetPlatform: project.targetPlatform, techStack: project.techStack },
    productDefinition: project.productDefinition,
    architecture:      archRow ? { nodes: archRow.nodes, meta: archRow.meta } : null,
    features:          featRow ? { specs: featRow.specs } : null,
    services,
  })

  return {
    projectId,
    workspaceId:       project.workspaceId,
    name:              project.name,
    category:          project.category,
    projectType:       project.projectType,
    idea:              project.idea,
    productDefinition,
    productDefinitionUpdatedAt: project.productDefinition?.updatedAt ?? null,
    research:          researchContextFromRun(project.researchRuns[0]),
    architecture,
    features,
    techDesign,
    phases,
    validationBlock,
    founderBlock,
    existingApp,
    informalSources:   (project.informalSources as InformalSource[] | null) ?? null,
    services,
    spine,
  }
}

/** The architecture snapshot in the shape the lib generators take. */
export function architectureOutputOf(arch: ArchitectureSnapshot | null): ArchitectureOutput | undefined {
  if (!arch) return undefined
  const m = obj(arch.meta)
  return {
    nodes: arch.nodes.map(n => ({
      label:            n.label,
      type:             n.type as ArchNode["type"],
      description:      n.description,
      tech:             n.tech ?? undefined,
      layer:            (n.layer ?? "application") as ArchNode["layer"],
      responsibilities: n.responsibilities,
      servesModules:    n.servesModules,
    })),
    edges:              arch.edges.map(e => ({ fromLabel: e.from, toLabel: e.to, label: e.label ?? undefined })),
    summary:            typeof m.summary === "string" ? m.summary : "",
    techStack:          asLines(m.techStack),
    securityBoundaries: arr(m.securityBoundaries) as ArchitectureOutput["securityBoundaries"],
    workerTopology:     (obj(m.workerTopology).workers ? m.workerTopology : { workers: [], queueSystem: "" }) as ArchitectureOutput["workerTopology"],
    cacheStrategy:      (obj(m.cacheStrategy).layers ? m.cacheStrategy : { layers: [] }) as ArchitectureOutput["cacheStrategy"],
    infraStack:         asLines(m.infraStack),
    scalabilityNotes:   asLines(m.scalabilityNotes),
    integrationMap:     arr(m.integrationMap) as ArchitectureOutput["integrationMap"],
  }
}

// ── Rendering ────────────────────────────────────────────────────────────────

const clip = (s: string | null | undefined, n: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim()
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t
}

/** Keep a section inside its share of the prompt; say so when it was cut. */
function budget(lines: string[], maxChars: number): string[] {
  const out: string[] = []
  let used = 0
  for (let i = 0; i < lines.length; i++) {
    used += lines[i].length + 1
    if (used > maxChars) { out.push(`  … ${lines.length - i} more not shown`); break }
    out.push(lines[i])
  }
  return out
}

export function renderArchitectureDetail(arch: ArchitectureSnapshot, maxChars = 9000): string {
  const m = obj(arch.meta)
  const lines = [`── ARCHITECTURE ${arch.versionTag} — components and decisions ──`]
  if (typeof m.summary === "string" && m.summary) lines.push(`Summary: ${clip(m.summary, 700)}`)
  const stack = asLines(m.techStack)
  if (stack.length) lines.push(`Tech stack: ${stack.join(", ")}`)
  const body: string[] = []
  for (const n of arch.nodes) {
    body.push(`• ${n.label} [${n.type}${n.tech ? ` · ${n.tech}` : ""}]${n.servesModules.length ? ` serves: ${n.servesModules.join(", ")}` : ""}`)
    if (n.description) body.push(`    ${clip(n.description, 260)}`)
    if (n.responsibilities.length) body.push(`    does: ${clip(n.responsibilities.join("; "), 220)}`)
  }
  const sec = arr(m.securityBoundaries).map(b => `${text(obj(b).name)}: ${text(obj(b).authMechanism)}`).filter(s => s.length > 3)
  if (sec.length) body.push(`Security boundaries: ${clip(sec.join(" | "), 500)}`)
  const workers = arr(obj(m.workerTopology).workers).map(w => `${text(obj(w).name)} (${text(obj(w).trigger) || "?"})`).filter(w => w.length > 4)
  if (workers.length) body.push(`Workers: ${clip(workers.join(", "), 500)}`)
  const integrations = arr(m.integrationMap).map(i => `${text(obj(i).service)}: ${text(obj(i).purpose)}`).filter(s => s.length > 2)
  if (integrations.length) body.push(`Integrations: ${clip(integrations.join(" | "), 600)}`)
  return [...lines, ...budget(body, maxChars)].join("\n")
}

export function renderFeaturesDetail(features: FeatureSnapshot, depth: "titles" | "summary" | "full", maxChars = 14000): string {
  const head = `── FEATURE SPECS ${features.versionTag} (${features.specs.length}) ──`
  const body: string[] = []
  for (const s of features.specs) {
    const tag = `[${s.scope === "later" || s.scope === "deferred" ? "LATER RELEASE" : "MVP"}${s.priority ? ` · ${s.priority}` : ""}]`
    body.push(`• ${tag} ${s.title}${s.module ? ` — module: ${s.module}` : ""}${s.actor ? ` — actor: ${s.actor}` : ""}`)
    if (depth === "titles") continue
    if (s.purpose) body.push(`    purpose: ${clip(s.purpose, 240)}`)
    if (s.serviceObligations.length) body.push(`    satisfies: ${s.serviceObligations.join(", ")}`)
    if (depth === "full") {
      if (s.inputs.length)      body.push(`    inputs: ${clip(s.inputs.join("; "), 300)}`)
      if (s.outputs.length)     body.push(`    outputs: ${clip(s.outputs.join("; "), 200)}`)
      if (s.rules.length)       body.push(`    rules: ${clip(s.rules.join("; "), 320)}`)
      if (s.states.length)      body.push(`    states: ${clip(s.states.join("; "), 220)}`)
      if (s.permissions.length) body.push(`    permissions: ${clip(s.permissions.join(", "), 160)}`)
    }
  }
  return [head, ...budget(body, maxChars)].join("\n")
}

export function renderTechDesignDetail(td: TechDesignSnapshot, maxChars = 7000): string {
  const body: string[] = []
  for (const m of td.dataModels) body.push(`• model ${m.name}: ${clip(m.fields.join("; "), 360)}`)
  for (const s of td.services) body.push(`• service ${s.name}: ${clip(s.responsibility, 160)}`)
  for (const e of td.endpoints) body.push(`• ${e.method} ${e.path} — ${clip(e.description, 100)}${e.roles.length ? ` [${e.roles.join(", ")}]` : ""}`)
  for (const j of td.jobs) body.push(`• job ${j.name} [${j.trigger ?? "?"}]: ${clip(j.description, 120)}`)
  return [`── TECHNICAL DESIGN ${td.versionTag} ──`, ...budget(body, maxChars)].join("\n")
}

export function renderPhasesDetail(ph: PhaseSnapshot, maxChars = 5000): string {
  const body = ph.phases.map(p =>
    `• Phase ${p.phaseNumber}: ${p.name}${p.estimatedWeeks ? ` (${p.estimatedWeeks}w)` : ""}${p.featureRefs.length ? ` — ships: ${p.featureRefs.join(", ")}` : ""}`)
  return [`── PHASE PLAN ${ph.versionTag} ──`, ...budget(body, maxChars)].join("\n")
}

export function renderProductDefinitionDetail(pd: ProductDefinitionOutput, maxChars = 5000): string {
  const body: string[] = []
  if (pd.vision) body.push(`Vision: ${clip(pd.vision, 300)}`)
  if (pd.valueProposition) body.push(`Value proposition: ${clip(pd.valueProposition, 300)}`)
  for (const r of pd.userRoles ?? []) body.push(`Customer role ${r.name}: ${clip(r.description, 160)}${r.keyActions?.length ? ` — does: ${clip(r.keyActions.join("; "), 200)}` : ""}${r.permissions?.length ? ` — can: ${clip(r.permissions.join(", "), 240)}` : ""}`)
  for (const r of pd.adminRoles ?? []) body.push(`Staff role ${r.name} (separate realm): ${clip(r.description, 160)}${r.permissions?.length ? ` — can: ${clip(r.permissions.join(", "), 240)}` : ""}`)
  if (pd.monetizationNotes) body.push(`Monetization: ${clip(pd.monetizationNotes, 500)}`)
  for (const t of pd.pricingTiers ?? []) body.push(`Plan ${t.name}: ${[t.price, t.billing].filter(Boolean).join(" ")}${t.includes?.length ? ` — includes ${clip(t.includes.join("; "), 200)}` : ""}${t.limits?.length ? ` — limits ${clip(t.limits.join("; "), 160)}` : ""}`)
  for (const s of pd.successMetrics ?? []) body.push(`Metric ${s.metric}: ${s.target}`)
  if (pd.differentiators?.length) body.push(`Differentiators: ${clip(pd.differentiators.join("; "), 600)}`)
  return ["── PRODUCT DEFINITION ──", ...budget(body, maxChars)].join("\n")
}

/**
 * Everything a stage needs from above it, in authority order: the binding
 * spine, then founder notes, then validation, then the detail of the stages
 * directly upstream. Stages whose own generator already renders part of this
 * (product definition and architecture build their context from the product
 * definition) pass `skip` to avoid saying it twice.
 */
export function renderUpstream(
  ctx: BlueprintContext,
  reader: SpineReader,
  opts: { skip?: Array<"validation" | "productDefinition" | "architecture" | "features" | "techDesign" | "phases"> } = {},
): string {
  const skip = new Set(opts.skip ?? [])
  const parts: string[] = [renderSpine(ctx.spine, reader)]
  if (ctx.founderBlock) parts.push(ctx.founderBlock.trim())
  if (ctx.validationBlock && !skip.has("validation")) parts.push(ctx.validationBlock)

  const wantsPd = reader === "tech_design" || reader === "phases" || reader === "downstream" || reader === "features"
  if (wantsPd && ctx.productDefinition && !skip.has("productDefinition")) parts.push(renderProductDefinitionDetail(ctx.productDefinition))

  const wantsArch = reader !== "product_definition" && reader !== "architecture"
  if (wantsArch && ctx.architecture && !skip.has("architecture")) {
    parts.push(renderArchitectureDetail(ctx.architecture, reader === "downstream" ? 5000 : 9000))
  }

  if (ctx.features && !skip.has("features")) {
    // The complete product can run to 40+ specs; these budgets keep every one
    // visible rather than cutting the later releases off the end.
    if (reader === "tech_design") parts.push(renderFeaturesDetail(ctx.features, "full", 48000))
    else if (reader === "phases") parts.push(renderFeaturesDetail(ctx.features, "summary", 24000))
    else if (reader === "downstream") parts.push(renderFeaturesDetail(ctx.features, "summary", 9000))
  }

  if (reader === "downstream") {
    if (ctx.techDesign && !skip.has("techDesign")) parts.push(renderTechDesignDetail(ctx.techDesign, 5000))
    if (ctx.phases && !skip.has("phases")) parts.push(renderPhasesDetail(ctx.phases))
  }
  return parts.join("\n\n")
}

/** Spine + founder notes + validation — the short block for stages that
 *  already build their own artifact context but must still obey the spine. */
export async function blueprintGroundingBlock(projectId: string): Promise<string> {
  const ctx = await loadBlueprintContext(projectId)
  // Route-built stages (decisions, event flows, release planning, initiatives)
  // get the same security-by-design rules as buildSystemPrompt stages.
  return [renderSpine(ctx.spine, "downstream"), ctx.founderBlock.trim(), ctx.validationBlock, SECURITY_PLAN_RULES].filter(Boolean).join("\n\n")
}
