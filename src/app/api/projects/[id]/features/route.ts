/**
 * /api/projects/[id]/features
 *
 * GET — every feature-spec version. POST — AI generation (the default), the
 * single-feature "structure"/"optimize" helper, or a manual create. PATCH /
 * DELETE — edit one spec.
 *
 * AI generation (2026-10-02, blueprint spine) runs the one shared generator
 * (lib/ai/tasks/generate-feature-specs.ts) over the context loader
 * (lib/blueprint/context.ts). The inline prompt this replaced passed
 * `Modules:` from architecture nodes filtered by `type === "module"` — a type
 * the architecture generator never emits — so feature specs never saw the
 * architecture and specced the idea's wishlist instead of the decided scope.
 */

import { NextRequest, NextResponse } from "next/server"
import { MODELS } from "@/lib/ai/models"
import { db } from "@/lib/db"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"
import { recomputeBCS } from "@/lib/bcs/recompute"
import { draftFeatureSpecs, saveFeatureSpecsStage } from "@/lib/blueprint/stages"
import { CURRENT } from "@/lib/blueprint/current"
import { loadBlueprintContext } from "@/lib/blueprint/context"
import { allModuleNames, allRoleNames } from "@/lib/blueprint/spine"
import { servicesFromPlan } from "@/lib/services/plan"
import { ensureDigests } from "@/lib/services/store"

// One focused call per MVP module (in parallel), each with critique → refine,
// plus the deferred backlog. Runs inline under Generate All and in the
// background (after()) from the studio, so this is a ceiling, not a target.
export const maxDuration = 600

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const versions = await db.featureSpecVersion.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    include: { specs: { orderBy: { order: "asc" } } },
  })
  return NextResponse.json(versions)
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard

  const body = await req.json().catch(() => ({}))
  const isAIAction = body.action === "structure" || body.action === "optimize" || body.generate === true || (!body.action && !body.title)

  if (isAIAction && !guard.canRunAI) {
    return NextResponse.json({ error: "Your role does not permit AI feature generation or optimization." }, { status: 403 })
  }
  if (!isAIAction && !guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit modifying project features." }, { status: 403 })
  }

  // ── AI Deep Architect & Optimize Raw Feature Idea ────────────────────────
  if (body.action === "structure" || body.action === "optimize") {
    const raw = String(body.text || body.title || "").trim()
    if (!raw) {
      return NextResponse.json({ error: "Feature concept or description is required for AI optimization" }, { status: 400 })
    }

    try {
      const bp = await loadBlueprintContext(project.id)
      const fullProject = { idea: bp.idea }
      // The plan's own modules and roles, so a hand-written feature lands in
      // the decided scope instead of a module name the model makes up.
      const existingModules = allModuleNames(bp.spine).length
        ? allModuleNames(bp.spine)
        : (bp.architecture?.nodes.map(n => n.label) ?? [])
      const existingRoles = allRoleNames(bp.spine)

      const strategy = body.strategy || "monetization"
      const strategyPrompt =
        strategy === "lean_mvp"
          ? "PRIORITY: Lean MVP Speed. Minimize technical complexity, avoid third-party dependencies unless strictly necessary, and focus on core user utility."
          : strategy === "enterprise"
          ? "PRIORITY: Enterprise Readiness. Enforce role-based permissions (RBAC), audit logging, webhook idempotency, strict data validation, and fault-tolerant edge cases."
          : "PRIORITY: Commercial Monetization. Maximize revenue capture, frictionless payment workflows, tier-based limits, retention triggers, and upgrade incentives."

      const res = await generate({
        timeoutMs: 35_000,
        provider: "openai",
        model: MODELS.openai.chat,
        systemPrompt: `You are a Principal Software Architect and Chief Product Officer for high-growth B2B SaaS.
Your task is to take a founder's raw, unstructured feature concept and transform it into an elite, production-ready specification.
${strategyPrompt}
Return clean, structured JSON only without conversational filler or markdown fences.`,
        userPrompt: `Founder's Raw Feature Input:
"${raw}"

SaaS Product Context:
- Product: ${project.name} (${project.category || "B2B SaaS"})
- Target Audience: ${fullProject?.idea?.targetAudience || "SaaS Customers & Teams"}
- Business Model: ${fullProject?.idea?.businessModel || "Subscription / Usage"}
- Core Problem: ${fullProject?.idea?.problemStatement || "Operational workflow friction"}
- Existing System Modules: ${existingModules.length > 0 ? existingModules.join(", ") : "Billing, Core, Auth, Settings"}
- Roles in this product: ${existingRoles.length > 0 ? existingRoles.join(", ") : "not decided yet"}

Return JSON with this exact structure:
{
  "title": "Clean, authoritative feature name",
  "module": "Exactly one of the existing modules above; a new module name only if none fits",
  "actor": "Exactly one of the roles above (or System / Visitor for non-user actors)",
  "purpose": "2 clear sentences detailing what problem this solves and its exact business/monetization value",
  "workflow": "5-step sequential journey from trigger to completion. Format strictly as:\\n1. ...\\n2. ...\\n3. ...\\n4. ...\\n5. ...",
  "rules": [
    "Explicit business rule or acceptance criteria 1",
    "Rule 2 (e.g. idempotency, timeouts, tier limits)",
    "Rule 3",
    "Rule 4"
  ],
  "validations": [
    "Input validation rule 1 (e.g. valid email, positive amount)",
    "Validation rule 2"
  ],
  "inputs": [
    "param1: description",
    "param2: description"
  ],
  "outputs": [
    "returnField1: description",
    "returnField2: description"
  ],
  "edgeCases": [
    "Edge case / failure mode 1 and mitigation",
    "Edge case 2"
  ],
  "permissions": [
    "Required permission (e.g. billing:manage, project:write)"
  ],
  "analyticsEvents": [
    "event_name_initiated",
    "event_name_completed"
  ]
}`,
        maxTokens: 1200,
        temperature: 0.25,
      })

      const parsed = await safeParseJSON<any>(res.content, "openai")
      const specData = parsed?.spec ?? parsed
      if (!specData || !specData.title) {
        throw new Error("Could not parse structured feature output")
      }
      return NextResponse.json({ ok: true, data: specData })
    } catch (err: any) {
      return NextResponse.json({ error: "Failed to optimize feature with AI: " + (err.message || "Unknown error") }, { status: 500 })
    }
  }

  const isManualCreate = body.action === "create" || (body.title && body.generate !== true)

  // ── Manual Feature Creation ───────────────────────────────────────────────
  if (isManualCreate) {
    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Feature title is required" }, { status: 400 })
    }

    // Append to the CURRENT version (newest live one) — the newest row of any
    // status can be a failed or in-flight run nobody reads.
    let version = await db.featureSpecVersion.findFirst({
      where:   { projectId: project.id, status: CURRENT.features.where.status },
      orderBy: CURRENT.features.orderBy,
    })

    if (!version) {
      version = await db.featureSpecVersion.create({
        data: {
          projectId: project.id,
          versionTag: "v1",
          status: "active",
        },
      })
    }

    const order = await db.featureSpec.count({
      where: { featureSpecVersionId: version.id },
    })

    const parseList = (val: any): string[] => {
      if (!val) return []
      if (Array.isArray(val)) return val.map(String).filter(Boolean)
      if (typeof val === "string") {
        return val.split("\n").map(s => s.trim().replace(/^[-•*]\s*/, "")).filter(Boolean)
      }
      return [String(val)]
    }

    let finalTitle = String(body.title).trim()
    let finalPurpose = body.purpose ? String(body.purpose).trim() : null
    let finalActor = body.actor ? String(body.actor).trim() : "User"
    let finalModule = body.module ? String(body.module).trim() : "Core"
    let finalWorkflow = body.workflow ? String(body.workflow).trim() : null
    let finalRules = parseList(body.rules)

    // Auto-structure with AI if user supplied only raw text / title without workflow
    if (!finalWorkflow && finalRules.length === 0) {
      try {
        const enriched = await generate({
          timeoutMs: 15_000,
          provider: "openai",
          model: MODELS.openai.cheap,
          systemPrompt: "You are a product manager. Generate a brief workflow and rules for this SaaS feature in pure JSON.",
          userPrompt: `Feature: "${finalTitle}" for SaaS product "${project.name}".
Return JSON:
{
  "module": "string",
  "actor": "string",
  "purpose": "string",
  "workflow": "Step 1: ...\\nStep 2: ...\\nStep 3: ...",
  "rules": ["string", "string"]
}`,
          maxTokens: 600,
          temperature: 0.2,
        }).catch(() => null)

        if (enriched) {
          const parsed = await safeParseJSON<any>(enriched.content, "openai")
          if (parsed) {
            if (!finalPurpose && parsed.purpose) finalPurpose = parsed.purpose
            if (finalModule === "Core" && parsed.module) finalModule = parsed.module
            if (finalActor === "User" && parsed.actor) finalActor = parsed.actor
            if (!finalWorkflow && parsed.workflow) finalWorkflow = parsed.workflow
            if (finalRules.length === 0 && parsed.rules) finalRules = parseList(parsed.rules)
          }
        }
      } catch {
        // Fallback silently if AI call is interrupted
      }
    }

    const spec = await db.featureSpec.create({
      data: {
        featureSpecVersionId: version.id,
        title: finalTitle,
        purpose: finalPurpose,
        actor: finalActor,
        module: finalModule,
        workflow: finalWorkflow,
        rules: finalRules,
        validations: parseList(body.validations),
        inputs: parseList(body.inputs),
        outputs: parseList(body.outputs),
        edgeCases: parseList(body.edgeCases),
        permissions: parseList(body.permissions),
        analyticsEvents: parseList(body.analyticsEvents),
        order,
      },
    })

    if (version.status !== "active" && version.status !== "complete") {
      await db.featureSpecVersion.update({
        where: { id: version.id },
        data: { status: "active" },
      })
    }

    void recomputeBCS(project.id).catch(() => {})

    return NextResponse.json({ ok: true, spec }, { status: 201 })
  }

  // ── AI Generation ─────────────────────────────────────────────────────────
  const dep = await enforceStageDeps(project.id, "features")
  if (dep) return dep

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "features", projectId: project.id })
  if (block) return block

  const count = await db.featureSpecVersion.count({ where: { projectId: project.id } })
  const version = await db.featureSpecVersion.create({
    data: { projectId: project.id, versionTag: `v${count + 1}`, status: "draft" },
  })

  const result = await runWithNovaPipeline({
    stage:        "features",
    ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { featureSpecVersionId: version.id },
    generator: async (extras) => {
      await runFeatureGeneration(version.id, project, userId, { memoryBlock: extras.memoryBlock, lessonBlock: extras.lessonBlock })
      const fresh = await db.featureSpecVersion.findUnique({
        where: { id: version.id },
        select: { status: true, _count: { select: { specs: true } } },
      })
      if (fresh?.status !== "active" || (fresh?._count.specs ?? 0) === 0) {
        throw new Error(`Feature specs generation failed (status: ${fresh?.status ?? "unknown"}, specs: ${fresh?._count.specs ?? 0})`)
      }
      return {
        featureSpecVersionId: version.id,
        status:               fresh?.status ?? "unknown",
        specCount:            fresh?._count.specs ?? 0,
      }
    },
  })
  return pipelineResponse(result)
}

async function runFeatureGeneration(
  versionId: string,
  project: { id: string; name: string; workspaceId: string },
  userId: string,
  grounding: { memoryBlock?: string; lessonBlock?: string },
) {
  try {
    let ctx = await loadBlueprintContext(project.id)
    if (!ctx.productDefinition) {
      throw new Error("Generate the product definition first — feature specs are written for its MVP modules.")
    }

    // Read the official docs of every third-party service the plan uses, so
    // the specs implement what those services require (account deletion for
    // Google sign-in, data-deletion callbacks for Meta, …). Shared and cached
    // across projects; at most ~2.5 minutes here, the rest finishes in the
    // background for the next plan.
    const detected = servicesFromPlan({ architecture: ctx.architecture, idea: ctx.idea, productDefinition: ctx.productDefinition })
    if (detected.known.length || detected.unknown.length) {
      await ensureDigests([...detected.known, ...detected.unknown], { budgetMs: 150_000 })
      ctx = await loadBlueprintContext(project.id)
    }

    const specs = await draftFeatureSpecs(ctx, grounding)
    await saveFeatureSpecsStage(project, ctx, specs, versionId, { userId })

    await chargeAndReturn({
      workspaceId: project.workspaceId,
      action: "features",
      projectId: project.id,
      userId,
    })
  } catch (err: any) {
    console.error("[feature specs generate]", err)
    await db.featureSpecVersion.update({
      where: { id: versionId },
      data: { status: "failed" },
    }).catch(() => {})
    throw err
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  if (!body.id) {
    return NextResponse.json({ error: "Feature spec id is required" }, { status: 400 })
  }

  const existing = await db.featureSpec.findFirst({
    where: {
      id: body.id,
      featureSpecVersion: { projectId: project.id },
    },
  })

  if (!existing) {
    return NextResponse.json({ error: "Feature specification not found" }, { status: 404 })
  }

  const parseList = (val: any): string[] => {
    if (!val) return []
    if (Array.isArray(val)) return val.map(String).filter(Boolean)
    if (typeof val === "string") {
      return val.split("\n").map(s => s.trim().replace(/^[-•*]\s*/, "")).filter(Boolean)
    }
    return [String(val)]
  }

  const updateData: any = {}
  if (body.title !== undefined) updateData.title = String(body.title).trim()
  if (body.purpose !== undefined) updateData.purpose = body.purpose ? String(body.purpose).trim() : null
  if (body.actor !== undefined) updateData.actor = body.actor ? String(body.actor).trim() : null
  if (body.module !== undefined) updateData.module = body.module ? String(body.module).trim() : null
  if (body.workflow !== undefined) updateData.workflow = body.workflow ? String(body.workflow).trim() : null
  if (body.rules !== undefined) updateData.rules = parseList(body.rules)
  if (body.validations !== undefined) updateData.validations = parseList(body.validations)
  if (body.inputs !== undefined) updateData.inputs = parseList(body.inputs)
  if (body.outputs !== undefined) updateData.outputs = parseList(body.outputs)
  if (body.edgeCases !== undefined) updateData.edgeCases = parseList(body.edgeCases)
  if (body.permissions !== undefined) updateData.permissions = parseList(body.permissions)
  if (body.analyticsEvents !== undefined) updateData.analyticsEvents = parseList(body.analyticsEvents)

  const updated = await db.featureSpec.update({
    where: { id: existing.id },
    data: updateData,
  })

  void recomputeBCS(project.id).catch(() => {})

  return NextResponse.json({ ok: true, spec: updated })
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const { searchParams } = new URL(req.url)
  const body = await req.json().catch(() => ({}))
  const specId = body.id || searchParams.get("specId") || searchParams.get("id")

  if (!specId) {
    return NextResponse.json({ error: "Feature spec id is required" }, { status: 400 })
  }

  const existing = await db.featureSpec.findFirst({
    where: {
      id: specId,
      featureSpecVersion: { projectId: project.id },
    },
  })

  if (!existing) {
    return NextResponse.json({ error: "Feature specification not found" }, { status: 404 })
  }

  await db.featureSpec.delete({
    where: { id: existing.id },
  })

  void recomputeBCS(project.id).catch(() => {})

  return NextResponse.json({ ok: true })
}
