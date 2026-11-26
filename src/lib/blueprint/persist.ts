/**
 * Writing generated blueprint artifacts — one implementation per artifact.
 *
 * The same artifact used to be saved by three code paths (the studio route,
 * the one-shot /generate route, the dead legacy autopilot) with three field
 * mappings. The studio saved inputs as strings and dropped priority; /generate
 * saved inputs as raw objects (rendered in the UI as JSON) and dropped
 * priority, acceptance criteria and states; architecture extras (tech stack,
 * security boundaries, workers, integrations) were generated and thrown away.
 * Downstream stages then read whichever shape they found.
 */

import { db } from "@/lib/db"
import type { Prisma } from "@/generated/prisma/client"
import type { ProductDefinitionOutput } from "@/lib/ai/tasks/generate-product-definition"
import type { ArchitectureOutput } from "@/lib/ai/tasks/generate-architecture"
import type { FeatureSpecOutput } from "@/lib/ai/tasks/generate-feature-specs"
import type { PhasePlanOutput } from "@/lib/ai/tasks/generate-phase-plan"
import type { ConsistencyIssue } from "./consistency"
import type { BlueprintContext } from "./context"

const json = (v: unknown) => v as Prisma.InputJsonValue
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

// ── Product definition ───────────────────────────────────────────────────────

/** The idea fields generateProductDefinition takes, from a loaded context. */
export function productDefinitionInput(ctx: BlueprintContext) {
  const idea = ctx.idea
  const strings = (v: unknown) => arr(v).filter((x): x is string => typeof x === "string")
  return {
    name:             ctx.name,
    category:         ctx.category ?? "SaaS",
    projectType:      ctx.projectType ?? "MVP",
    problemStatement: idea?.problemStatement ?? "",
    targetAudience:   idea?.targetAudience ?? "",
    businessModel:    idea?.businessModel ?? undefined,
    keyFeatures:      strings(idea?.keyFeatures),
    advancedFeatures: strings(idea?.advancedFeatures),
    targetPlatform:   strings(idea?.targetPlatform),
    techPrefs:        idea?.techPrefs ?? undefined,
    designDirection:  idea?.designDirection ?? undefined,
    constraints:      idea?.constraints ?? undefined,
    notes:            idea?.notes ?? undefined,
    founderRules:     idea?.founderRules ?? undefined,
    antiGoals:        idea?.antiGoals ?? undefined,
    founderRoles:     idea?.userRoles ?? undefined,
  }
}

export async function saveProductDefinition(projectId: string, pd: ProductDefinitionOutput): Promise<void> {
  const data = {
    vision:            pd.vision,
    valueProposition:  pd.valueProposition,
    userRoles:         json(pd.userRoles ?? []),
    adminRoles:        json(pd.adminRoles ?? []),
    coreModules:       json(pd.coreModules ?? []),
    advancedModules:   json(pd.advancedModules ?? []),
    successMetrics:    json(pd.successMetrics ?? []),
    nonGoals:          json(pd.nonGoals ?? []),
    differentiators:   json(pd.differentiators ?? []),
    missionStatement:  pd.missionStatement ?? null,
    monetizationNotes: pd.monetizationNotes ?? null,
    pricingTiers:      json(pd.pricingTiers ?? []),
    scalabilityNotes:  pd.scalabilityNotes ?? null,
  }
  await db.productDefinition.upsert({
    where:  { projectId },
    update: data,
    create: { projectId, ...data },
  })
}

// ── Architecture ─────────────────────────────────────────────────────────────

/** Nodes, edges and the version-level decisions for one architecture version. */
export async function saveArchitecture(versionId: string, arch: ArchitectureOutput): Promise<{ nodeCount: number; edgeCount: number }> {
  const nodes = Array.isArray(arch.nodes) ? arch.nodes : []
  const labelToId: Record<string, string> = {}
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    if (!n?.label) continue
    const created = await db.architectureNode.create({
      data: {
        architectureVersionId: versionId,
        label:       n.label,
        type:        n.type,
        description: n.description,
        order:       i,
        meta: json({
          tech:             n.tech ?? null,
          layer:            n.layer ?? null,
          responsibilities: n.responsibilities ?? [],
          scalingStrategy:  n.scalingStrategy ?? null,
          servesModules:    n.servesModules ?? [],
          changeMode:       n.changeMode ?? null,
          changeRationale:  n.changeRationale ?? null,
        }),
      },
    })
    labelToId[n.label] = created.id
  }

  let edgeCount = 0
  for (const e of Array.isArray(arch.edges) ? arch.edges : []) {
    const fromId = labelToId[e.fromLabel]
    const toId   = labelToId[e.toLabel]
    if (!fromId || !toId) continue
    await db.architectureEdge.create({
      data: {
        architectureVersionId: versionId,
        fromNodeId: fromId,
        toNodeId:   toId,
        label: e.label ? `${e.label}${e.protocol ? ` (${e.protocol})` : ""}` : e.protocol ?? null,
      },
    })
    edgeCount++
  }

  await db.architectureVersion.update({
    where: { id: versionId },
    data: {
      meta: json({
        summary:            arch.summary ?? "",
        techStack:          arch.techStack ?? [],
        securityBoundaries: arch.securityBoundaries ?? [],
        workerTopology:     arch.workerTopology ?? { workers: [], queueSystem: "" },
        cacheStrategy:      arch.cacheStrategy ?? { layers: [] },
        infraStack:         arch.infraStack ?? [],
        scalabilityNotes:   arch.scalabilityNotes ?? [],
        integrationMap:     arch.integrationMap ?? [],
      }),
    },
  })
  return { nodeCount: Object.keys(labelToId).length, edgeCount }
}

// ── Feature specs ────────────────────────────────────────────────────────────

const lines = (v: unknown): string[] => arr(v).map(x => (typeof x === "string" ? x : "")).filter(Boolean)

/** Structured list items as the readable lines the Features studio shows and
 *  edits (it renders anything else as raw JSON). */
function inputLines(v: unknown): string[] {
  return arr(v).map(x => {
    if (typeof x === "string") return x
    const o = (x ?? {}) as Record<string, unknown>
    const flags = [o.type, o.required === false ? "optional" : o.required ? "required" : null].filter(Boolean).join(", ")
    return `${o.field ?? "field"}${flags ? ` (${flags})` : ""}: ${o.description ?? ""}${o.validation ? ` — ${o.validation}` : ""}`.trim()
  }).filter(Boolean)
}

function stateLines(v: unknown): string[] {
  return arr(v).map(x => {
    if (typeof x === "string") return x
    const o = (x ?? {}) as Record<string, unknown>
    const t = Array.isArray(o.transitions) && o.transitions.length ? ` ${o.transitions.join("; ")}` : ""
    return `${o.state ?? "State"}: ${o.description ?? ""}${t}`.trim()
  }).filter(Boolean)
}

function eventLines(v: unknown): string[] {
  return arr(v).map(x => {
    if (typeof x === "string") return x
    const o = (x ?? {}) as Record<string, unknown>
    const props = Array.isArray(o.properties) && o.properties.length ? ` [${o.properties.join(", ")}]` : ""
    return `${o.event ?? "event"} — ${o.trigger ?? ""}${props}`.trim()
  }).filter(Boolean)
}

export function featureSpecRows(versionId: string, specs: FeatureSpecOutput[]): Prisma.FeatureSpecCreateManyInput[] {
  return specs.map((s, i) => ({
    featureSpecVersionId: versionId,
    title:              s.title || `Feature ${i + 1}`,
    module:             s.module ?? null,
    actor:              s.actor ?? null,
    purpose:            [s.purpose, s.businessImpact].filter(Boolean).join(" ") || null,
    workflow:           Array.isArray(s.workflow) ? s.workflow.join("\n") : (s.workflow ?? null),
    inputs:             json(inputLines(s.inputs)),
    outputs:            json(lines(s.outputs)),
    validations:        json(lines(s.validations)),
    rules:              json(lines(s.businessRules ?? (s as { rules?: unknown }).rules)),
    states:             json(stateLines(s.states)),
    edgeCases:          json([...lines(s.edgeCases), ...lines(s.errorHandling)]),
    adminControls:      json(lines(s.adminControls)),
    analyticsEvents:    json(eventLines(s.analyticsEvents)),
    permissions:        json(lines(s.permissionsNeeded ?? (s as { permissions?: unknown }).permissions)),
    priority:           s.priority ?? null,
    scope:              s.scope ?? "mvp",
    acceptanceCriteria: json(lines(s.acceptanceCriteria)),
    serviceObligations: json(lines(s.satisfiesObligations)),
    order:              i,
  }))
}

// ── Phase plan ───────────────────────────────────────────────────────────────

export function phaseRows(versionId: string, plan: PhasePlanOutput): Prisma.DevelopmentPhaseCreateManyInput[] {
  return (plan.phases ?? []).map((p, i) => ({
    phasePlanVersionId: versionId,
    phaseNumber:        typeof p.phaseNumber === "number" ? p.phaseNumber : i + 1,
    name:               p.name,
    description:        [p.goal, p.description].filter(Boolean).join(" ") || null,
    milestones:         json(lines(p.milestones)),
    dependencies:       json(lines(p.dependsOn ?? (p as { dependencies?: unknown }).dependencies)),
    risks: json(arr(p.risks).map(r => {
      if (typeof r === "string") return r
      const o = (r ?? {}) as { risk?: string; mitigation?: string }
      return `${o.risk ?? ""}${o.mitigation ? ` → Mitigation: ${o.mitigation}` : ""}`
    }).filter(Boolean)),
    definitionOfDone:   json(lines(p.definitionOfDone)),
    estimatedWeeks:     typeof p.estimatedWeeks === "number" ? Math.round(p.estimatedWeeks) : null,
    featureRefs:        json(lines(p.featuresIncluded)),
    moduleRefs:         json(lines(p.modulesUnlocked)),
  }))
}

// ── Consistency record ───────────────────────────────────────────────────────

/**
 * What the consistency gate found on the version that was saved, and what it
 * repaired. A BuildEvent, so it appears in the project's build history and the
 * admin can see which stages needed correcting — and which still carry a
 * warning a founder should look at.
 */
export async function recordConsistency(args: {
  projectId: string
  stage:     string
  versionId: string
  issues:    ConsistencyIssue[]
  changes?:  string[]
}): Promise<void> {
  const errors   = args.issues.filter(i => i.severity === "error")
  const warnings = args.issues.filter(i => i.severity === "warning")
  await db.buildEvent.create({
    data: {
      projectId: args.projectId,
      type:      "blueprint_consistency",
      status:    errors.length ? "warning" : "success",
      meta: json({
        stage:     args.stage,
        versionId: args.versionId,
        errors:    errors.length,
        warnings:  warnings.length,
        issues:    args.issues.slice(0, 25).map(i => ({ severity: i.severity, code: i.code, location: i.location, problem: i.problem })),
        repaired:  (args.changes ?? []).slice(0, 40),
      }),
    },
  }).catch(err => console.warn("[blueprint] could not record consistency:", (err as Error)?.message))
}
