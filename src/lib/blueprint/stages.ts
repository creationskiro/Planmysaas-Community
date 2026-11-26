/**
 * The core blueprint stages, each split into its two halves:
 *
 *   draft — the model work: build the stage's input from the context and run
 *           its generator (draft, consistency refines, one call per module…).
 *           No database writes.
 *   save  — everything after: canonical-name repair, the consistency check,
 *           the rows, the version going active, the build event, the
 *           notification. No model calls and no credit charge — the caller
 *           charges for whatever produced the draft.
 *
 * The stage routes run draft then save on our models. The founder's-own-AI
 * mode (lib/blueprint/byo) runs the same draft inside a script
 * (lib/ai/byo-script.ts), so the founder's AI answers the exact prompts our
 * models would have seen, and then the same save. One implementation, two
 * sources of answers.
 */

import { db } from "@/lib/db"
import type { GroundingBlocks } from "@/lib/ai/build-project-context"
import { buildResearchContext } from "@/lib/ai/build-project-context"
import { generateProductDefinition, type ProductDefinitionOutput } from "@/lib/ai/tasks/generate-product-definition"
import { generateArchitecture, type ArchitectureOutput } from "@/lib/ai/tasks/generate-architecture"
import { generateFeatureSpecs, type FeatureSpecOutput } from "@/lib/ai/tasks/generate-feature-specs"
import { generateTechnicalDesign, type TechDesignOutput } from "@/lib/ai/tasks/generate-technical-design"
import { generatePhasePlan, type PhasePlanOutput } from "@/lib/ai/tasks/generate-phase-plan"
import { renderUpstream, architectureOutputOf, asLines, type BlueprintContext } from "./context"
import {
  checkProductDefinition, checkArchitecture, repairArchitecture, checkFeatureSpecs,
  checkServiceObligations, checkTechDesign, checkPhasePlan, repairPhasePlan,
} from "./consistency"
import {
  productDefinitionInput, saveProductDefinition, saveArchitecture, featureSpecRows, phaseRows, recordConsistency,
} from "./persist"
import { servicesFromPlan } from "@/lib/services/plan"
import { ensureDigests } from "@/lib/services/store"
import {
  notifyArchitectureGenerated, notifyFeaturesGenerated, notifyTechDesignGenerated, notifyPhasesGenerated,
} from "@/lib/notifications/notify"

export interface StageProject {
  id: string
  name: string
  workspaceId: string
}

export interface SaveOpts {
  /** Who ran the stage — for the "ready" notification. */
  userId: string
  /** Start reading the docs of the services the plan uses (a background job
   *  on our models). Off for the founder's own AI. */
  warmServiceDocs?: boolean
}

// ── Product definition ───────────────────────────────────────────────────────

export async function draftProductDefinition(ctx: BlueprintContext, grounding?: GroundingBlocks): Promise<ProductDefinitionOutput> {
  if (!ctx.idea) throw new Error("Describe the idea first — the product definition is built from it.")
  const pd = await generateProductDefinition(productDefinitionInput(ctx), ctx.research, grounding, ctx.validationBlock || null)
  if (!pd?.coreModules?.length) throw new Error("Product definition came back without any modules")
  return pd
}

export async function saveProductDefinitionStage(project: StageProject, ctx: BlueprintContext, pd: ProductDefinitionOutput) {
  const input = productDefinitionInput(ctx)
  await saveProductDefinition(project.id, pd)
  await recordConsistency({
    projectId: project.id, stage: "product_definition", versionId: "current",
    issues: checkProductDefinition(pd, [...(input.keyFeatures ?? []), ...(input.advancedFeatures ?? [])]),
  })
  await db.buildEvent.create({
    data: {
      projectId: project.id,
      type:      "product_definition_generated",
      status:    "success",
      meta: {
        coreModules:  pd.coreModules.length,
        laterModules: pd.advancedModules?.length ?? 0,
        userRoles:    pd.userRoles?.length ?? 0,
        adminRoles:   pd.adminRoles?.length ?? 0,
        pricingTiers: pd.pricingTiers?.length ?? 0,
      },
    },
  })
  return {
    coreModules:  pd.coreModules.map(m => m.name),
    laterModules: (pd.advancedModules ?? []).map(m => m.name),
    pricingTiers: (pd.pricingTiers ?? []).map(t => t.name),
  }
}

// ── Architecture ─────────────────────────────────────────────────────────────

export async function draftArchitecture(ctx: BlueprintContext, grounding?: GroundingBlocks): Promise<ArchitectureOutput> {
  const productDef = ctx.productDefinition
  if (!productDef) throw new Error("Generate the product definition first — the architecture serves its modules.")
  const idea = ctx.idea
  // Validation goes in through the generator's own parameter (it toggles the
  // validation directive); the spine block carries scope, roles, plans,
  // founder rules and notes, plus the research summary.
  const upstream = [
    renderUpstream(ctx, "architecture", { skip: ["validation"] }),
    ctx.research ? buildResearchContext(ctx.research) : "",
  ].filter(Boolean).join("\n\n")
  return generateArchitecture(
    ctx.name,
    productDef,
    idea?.techPrefs ?? undefined,
    Array.isArray(idea?.targetPlatform) ? (idea.targetPlatform as string[]) : undefined,
    ctx.existingApp,
    ctx.informalSources,
    grounding,
    ctx.validationBlock || null,
    { block: upstream, spine: ctx.spine },
  )
}

export async function saveArchitectureStage(
  project: StageProject,
  ctx: BlueprintContext,
  draft: ArchitectureOutput,
  versionId: string,
  opts: SaveOpts & {
    /** The product definition was written during this run, after the version
     *  row — date the version from now so it does not read as stale. */
    touchCreatedAt?: boolean
  },
) {
  const { nodes, changes } = repairArchitecture(Array.isArray(draft.nodes) ? draft.nodes : [], ctx.spine)
  const arch = { ...draft, nodes }
  const issues = checkArchitecture(nodes, ctx.spine)

  const { nodeCount, edgeCount } = await saveArchitecture(versionId, arch)
  if (nodeCount === 0) throw new Error("Architecture came back without any components")

  await db.architectureVersion.update({
    where: { id: versionId },
    data:  { status: "active", ...(opts.touchCreatedAt ? { createdAt: new Date() } : {}) },
  })
  await recordConsistency({ projectId: project.id, stage: "architecture", versionId, issues, changes })

  // Start reading the official docs of the third-party services this
  // architecture uses, so they are ready when the feature specs need them.
  if (opts.warmServiceDocs !== false) {
    const detected = servicesFromPlan({
      architecture: { nodes: arch.nodes.map(n => ({ label: n.label, tech: n.tech, description: n.description, responsibilities: n.responsibilities })), meta: { techStack: arch.techStack, integrationMap: arch.integrationMap } },
      idea: ctx.idea, productDefinition: ctx.productDefinition,
    })
    if (detected.known.length || detected.unknown.length || detected.guides?.length) {
      void ensureDigests([...detected.known, ...detected.unknown, ...(detected.guides ?? [])], { budgetMs: 600_000 })
        .catch(err => console.warn("[architecture] service docs warm-up failed:", (err as Error)?.message))
    }
  }

  await db.buildEvent.create({
    data: {
      projectId: project.id,
      type: "architecture_generated",
      status: "success",
      meta: {
        versionId,
        nodeCount,
        edgeCount,
        extrasGenerated: {
          techStack:          arch.techStack?.length ?? 0,
          securityBoundaries: arch.securityBoundaries?.length ?? 0,
          workers:            arch.workerTopology?.workers?.length ?? 0,
          cacheLayers:        arch.cacheStrategy?.layers?.length ?? 0,
          integrations:       arch.integrationMap?.length ?? 0,
        },
      },
    },
  })

  notifyArchitectureGenerated(opts.userId, project.name, project.id)
  return { architectureVersionId: versionId, nodeCount, edgeCount }
}

// ── Feature specs ────────────────────────────────────────────────────────────

export async function draftFeatureSpecs(ctx: BlueprintContext, grounding?: GroundingBlocks): Promise<FeatureSpecOutput[]> {
  if (!ctx.productDefinition) {
    throw new Error("Generate the product definition first — feature specs are written for its MVP modules.")
  }
  // Spine (scope, roles, plans, components) + architecture detail + founder
  // notes. Validation and the product definition's modules are rendered by
  // the generator itself.
  const upstream = renderUpstream(ctx, "features", { skip: ["validation", "productDefinition"] })
  const specs = await generateFeatureSpecs({
    projectName:       ctx.name,
    productDefinition: ctx.productDefinition,
    architecture:      architectureOutputOf(ctx.architecture),
    existingApp:       ctx.existingApp,
    informalSources:   ctx.informalSources,
    grounding,
    validationContextPromptBlock: ctx.validationBlock || null,
    spine:             { block: upstream, spine: ctx.spine },
  })
  if (!specs.length) throw new Error("AI generated no feature specs")
  return specs
}

export async function saveFeatureSpecsStage(
  project: StageProject,
  ctx: BlueprintContext,
  specs: FeatureSpecOutput[],
  versionId: string,
  opts: SaveOpts,
) {
  const issues = [...checkFeatureSpecs(specs, ctx.spine), ...checkServiceObligations(specs, ctx.spine)]
  await db.featureSpec.createMany({ data: featureSpecRows(versionId, specs) })
  await db.featureSpecVersion.update({ where: { id: versionId }, data: { status: "active" } })
  await recordConsistency({ projectId: project.id, stage: "features", versionId, issues })
  await db.buildEvent.create({
    data: {
      projectId: project.id,
      type: "features_generated",
      status: "success",
      meta: {
        versionId,
        count: specs.length,
        mvp:   specs.filter(s => s.scope === "mvp").length,
        later: specs.filter(s => s.scope !== "mvp").length,
      },
    },
  })
  notifyFeaturesGenerated(opts.userId, project.name, project.id, specs.length)
  return { featureSpecVersionId: versionId, specCount: specs.length }
}

// ── Technical design ─────────────────────────────────────────────────────────

export async function draftTechnicalDesign(ctx: BlueprintContext, grounding?: GroundingBlocks): Promise<TechDesignOutput> {
  return generateTechnicalDesign({
    projectName: ctx.name,
    category:    ctx.category,
    idea:        ctx.idea,
    // Full upstream: spine (scope, roles, plans, components, feature titles),
    // product definition, architecture detail, every MVP feature's inputs /
    // outputs / rules / states, founder notes, validation.
    upstream:    renderUpstream(ctx, "tech_design"),
    spine:       ctx.spine,
    techStack:   asLines((ctx.architecture?.meta as Record<string, unknown> | null)?.techStack),
    grounding,
  })
}

export async function saveTechnicalDesignStage(
  project: StageProject,
  ctx: BlueprintContext,
  parsed: TechDesignOutput,
  versionId: string,
  opts: SaveOpts,
) {
  const issues = checkTechDesign(
    (parsed.dataModels ?? []).map(m => ({ name: m.name, fields: Array.isArray(m.fields) ? m.fields : [] })),
    ctx.spine,
  )

  /* eslint-disable @typescript-eslint/no-explicit-any */
  await db.$transaction(async (tx) => {
    if (parsed.dataModels?.length) {
      await tx.dataModelDefinition.createMany({
        data: parsed.dataModels.map((m: any) => ({
          technicalDesignVersionId: versionId,
          name: m.name, fields: m.fields ?? [], relations: m.relations ?? [],
          indexes: m.indexes ?? [], notes: m.notes,
        })),
      })
    }
    if (parsed.services?.length) {
      await tx.serviceDefinition.createMany({
        data: parsed.services.map((s: any) => ({
          technicalDesignVersionId: versionId,
          name: s.name, responsibility: s.responsibility, dependencies: s.dependencies ?? [],
        })),
      })
    }
    for (const group of (parsed.apiGroups ?? []) as any[]) {
      const created = await tx.apiGroup.create({
        data: { technicalDesignVersionId: versionId, name: group.name, description: group.description },
      })
      if (group.endpoints?.length) {
        await tx.apiEndpoint.createMany({
          data: group.endpoints.map((e: any) => ({
            apiGroupId: created.id, method: e.method, path: e.path,
            description: e.description, auth: e.auth ?? true, roles: e.roles ?? [],
          })),
        })
      }
    }
    if (parsed.jobs?.length) {
      await tx.backgroundJobDefinition.createMany({
        data: parsed.jobs.map((j: any) => ({
          technicalDesignVersionId: versionId,
          name: j.name, trigger: j.trigger, description: j.description, retries: j.retries ?? 3,
        })),
      })
    }
    await tx.technicalDesignVersion.update({ where: { id: versionId }, data: { status: "active" } })
  })
  /* eslint-enable @typescript-eslint/no-explicit-any */

  await recordConsistency({ projectId: project.id, stage: "tech_design", versionId, issues })
  await db.buildEvent.create({
    data: { projectId: project.id, type: "technical_design_generated", status: "success", meta: { versionId } },
  })
  notifyTechDesignGenerated(opts.userId, project.name, project.id)
  return {
    technicalDesignVersionId: versionId,
    dataModelCount: parsed.dataModels?.length ?? 0,
    serviceCount:   parsed.services?.length ?? 0,
    apiGroupCount:  parsed.apiGroups?.length ?? 0,
    jobCount:       parsed.jobs?.length ?? 0,
  }
}

// ── Phase plan ───────────────────────────────────────────────────────────────

export async function draftPhasePlan(ctx: BlueprintContext, grounding?: GroundingBlocks): Promise<PhasePlanOutput> {
  if (!ctx.productDefinition) throw new Error("Generate the product definition first — the phase plan schedules its MVP.")
  const upstream = renderUpstream(ctx, "phases", { skip: ["validation", "productDefinition"] })
  const draft = await generatePhasePlan(
    ctx.name,
    ctx.productDefinition,
    ctx.projectType ?? "MVP",
    architectureOutputOf(ctx.architecture),
    grounding,
    ctx.validationBlock || null,
    { features: ctx.spine.features, spine: { block: upstream, spine: ctx.spine } },
  )
  if (!draft?.phases?.length) throw new Error("Phase plan came back without phases")
  return draft
}

export async function savePhasePlanStage(
  project: StageProject,
  ctx: BlueprintContext,
  draft: PhasePlanOutput,
  versionId: string,
  opts: SaveOpts,
) {
  const { phases, changes } = repairPhasePlan(draft.phases, ctx.spine)
  const plan = { ...draft, phases }
  const issues = checkPhasePlan(phases, ctx.spine)

  await db.developmentPhase.createMany({ data: phaseRows(versionId, plan) })
  await db.phasePlanVersion.update({ where: { id: versionId }, data: { status: "active" } })
  await recordConsistency({ projectId: project.id, stage: "phases", versionId, issues, changes })
  await db.buildEvent.create({
    data: {
      projectId: project.id,
      type: "phases_generated",
      status: "success",
      meta: { versionId, phaseCount: phases.length, totalWeeks: plan.totalEstimatedWeeks ?? null },
    },
  })
  notifyPhasesGenerated(opts.userId, project.name, project.id)
  return { phasePlanVersionId: versionId, phaseCount: phases.length }
}
