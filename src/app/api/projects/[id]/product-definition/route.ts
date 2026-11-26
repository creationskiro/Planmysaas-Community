/**
 * /api/projects/[id]/product-definition
 *
 * GET  — the current product definition.
 * POST — generate (or regenerate) it.
 *
 * The product definition is the plan's scope authority (lib/blueprint/spine.ts):
 * it is always the COMPLETE product: its core modules ship first (the MVP),
 * its advanced modules are the later releases — planned in full,
 * and its roles and pricing tiers are the only ones later stages may use.
 *
 * "Generate All" used to produce this stage by calling the legacy one-shot
 * /generate route, which ALSO built an architecture, feature specs, a phase
 * plan and a prompt pack and charged the 150-credit "autopilot" bundle — after
 * which Generate All regenerated every one of those stages again and charged
 * each one. Two competing versions of four artifacts, and the founder paid for
 * both. This route does one thing and charges for one thing.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"
import { loadBlueprintContext } from "@/lib/blueprint/context"
import { draftProductDefinition, saveProductDefinitionStage } from "@/lib/blueprint/stages"

export const maxDuration = 300 // draft + critique + refine of the complete product

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const definition = await db.productDefinition.findUnique({ where: { projectId: guard.project.id } })
  return NextResponse.json(definition)
}

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard

  const dep = await enforceStageDeps(project.id, "product_definition")
  if (dep) return dep

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "product-definition", projectId: project.id })
  if (block) return block

  const result = await runWithNovaPipeline({
    stage:         "product_definition",
    ctx:           { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { projectId: project.id },
    generator: async (extras) => {
      const ctx = await loadBlueprintContext(project.id)
      const pd = await draftProductDefinition(ctx, { memoryBlock: extras.memoryBlock, lessonBlock: extras.lessonBlock })
      const summary = await saveProductDefinitionStage(project, ctx, pd)
      await chargeAndReturn({ workspaceId: project.workspaceId, action: "product-definition", projectId: project.id, userId })
      return summary
    },
  })
  return pipelineResponse(result)
}
