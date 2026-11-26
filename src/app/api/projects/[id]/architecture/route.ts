/**
 * /api/projects/[id]/architecture
 *
 * v2 (audit fix #1): Rewired to invoke the premium lib generator at
 * `src/lib/ai/tasks/generate-architecture.ts` instead of the prior 12-line
 * shallow inline prompt that produced ~6-8 generic nodes.
 *
 * v3 (2026-10-02, blueprint spine): reads its upstream through
 * lib/blueprint/context.ts and designs FOR the product definition's decided
 * scope — every module of the complete product (MVP and later releases) is
 * served by a component (servesModules), and the roles/plans/founder rules are
 * binding.
 * The output passes the architecture consistency checks before it is saved,
 * and the version-level decisions (tech stack, security boundaries, workers,
 * integrations) are kept on ArchitectureVersion.meta instead of being thrown
 * away — technical design used to re-guess the stack because of that.
 *
 * The premium generator requires a product definition. If the project hasn't
 * run that stage yet, it is generated here first, with the same generator and
 * persistence as the Product Definition stage.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { generateProductDefinition } from "@/lib/ai/tasks/generate-product-definition"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"
import { loadBlueprintContext } from "@/lib/blueprint/context"
import { productDefinitionInput, saveProductDefinition } from "@/lib/blueprint/persist"
import { draftArchitecture, saveArchitectureStage } from "@/lib/blueprint/stages"

// draft + critique + refine (+ one consistency pass) over the COMPLETE product —
// ~4-5 minutes on a 14-module product in a live run.
export const maxDuration = 600

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const versions = await db.architectureVersion.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    include: { nodes: { orderBy: { order: "asc" } }, edges: true, locks: true },
  })
  return NextResponse.json(versions)
}

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard

  // Dependency check — refuses to run if upstream stages aren't complete.
  const dep = await enforceStageDeps(project.id, "architecture")
  if (dep) return dep

  // Credit preflight — fail fast before we open a DB row or burn tokens
  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "architecture", projectId: project.id })
  if (block) return block

  const idea = await db.projectIdea.findUnique({ where: { projectId: project.id }, select: { id: true } })
  if (!idea) return NextResponse.json({ error: "Generate idea first." }, { status: 400 })

  const count = await db.architectureVersion.count({ where: { projectId: project.id } })
  const version = await db.architectureVersion.create({
    data: { projectId: project.id, versionTag: `v${count + 1}`, status: "draft" },
  })

  // ── Nova v3 pipeline wrap ─────────────────────────────────────────
  // Same generator as before, now wrapped in:
  //   - Pipeline lock (prevents concurrent regenerates of same stage)
  //   - BYOK key resolution (user / workspace / platform)
  //   - Top-K applicable lessons injection
  //   - NovaTask lifecycle + nova.task.* events
  //   - Sentinel cheap quality checks on output
  //   - Auto-Critic sub-agent (PROCEED / REFINE / PIVOT)
  // The legacy `runArchitectureGeneration` still owns version persistence
  // + credit charging — pipeline only adds the v3 quality stack on top.
  const result = await runWithNovaPipeline({
    stage:        "architecture",
    ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { architectureVersionId: version.id, hasIdea: true },
    generator: async (extras) => {
      // Thread retrieval grounding (memory + lessons) through to the LLM-
      // level generators. Pre Vector Retrieval v1, this was `void extras`.
      const grounding = {
        memoryBlock: extras.memoryBlock,
        lessonBlock: extras.lessonBlock,
      }
      await runArchitectureGeneration(version.id, project, userId, grounding)
      const fresh = await db.architectureVersion.findUnique({
        where: { id: version.id },
        select: {
          status: true,
          _count: { select: { nodes: true, edges: true } },
        },
      })
      if (fresh?.status !== "active") {
        throw new Error(`Architecture generation failed (status: ${fresh?.status ?? "unknown"})`)
      }
      return {
        architectureVersionId: version.id,
        status:                fresh?.status ?? "unknown",
        nodeCount:             fresh?._count.nodes ?? 0,
        edgeCount:             fresh?._count.edges ?? 0,
      }
    },
  })

  // 409 (lock conflict) / 500 → surface; otherwise return 202 with taskId.
  // UI already polls + auto-refreshes on nova.task.complete via the SSE hook.
  return pipelineResponse(result)
}

async function runArchitectureGeneration(
  versionId: string,
  project: { id: string; name: string; workspaceId: string },
  userId: string,
  /** Optional retrieval grounding from the Nova v3 pipeline. */
  grounding?: { memoryBlock?: string; lessonBlock?: string },
) {
  try {
    let ctx = await loadBlueprintContext(project.id)
    if (!ctx.idea) throw new Error("Generate idea first.")
    let definedInline = false

    // ── Step 0 — ensure the product definition (the scope authority) exists ──
    if (!ctx.productDefinition) {
      const pd = await generateProductDefinition(
        productDefinitionInput(ctx),
        ctx.research,
        grounding,
        ctx.validationBlock || null,
      )
      await saveProductDefinition(project.id, pd)
      ctx = await loadBlueprintContext(project.id)
      definedInline = true
    }

    // ── Steps 1–3 — the generator bound by the spine, then the consistency
    // gate and the rows (lib/blueprint/stages.ts) ──
    const draft = await draftArchitecture(ctx, grounding)
    await saveArchitectureStage(project, ctx, draft, versionId, { userId, touchCreatedAt: definedInline })

    // Charge credits only after a successful generation
    await chargeAndReturn({
      workspaceId: project.workspaceId,
      action: "architecture",
      projectId: project.id,
      userId,
    })
  } catch (err: any) {
    console.error("[architecture generate]", err)
    await db.architectureVersion.update({
      where: { id: versionId },
      data:  { status: "failed" },
    }).catch(() => { /* swallow — already in error path */ })
    throw err
  }
}
