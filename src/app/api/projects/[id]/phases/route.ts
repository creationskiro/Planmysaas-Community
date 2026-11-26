/**
 * /api/projects/[id]/phases — the development phase plan.
 *
 * 2026-10-02 (blueprint spine): runs the one shared generator
 * (lib/ai/tasks/generate-phase-plan.ts) over the context loader. The inline
 * prompt it replaced saw only feature titles and node labels — from an
 * `active` version picked with no ordering, i.e. usually the OLDEST — and
 * wrote milestones naming components that existed in no architecture
 * ("Billing Entitlement Console", "Redis Decision Cache"). The plan now
 * schedules exact feature titles and component labels (saved as featureRefs /
 * moduleRefs) and passes the phase-plan consistency checks before saving.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"
import { draftPhasePlan, savePhasePlanStage } from "@/lib/blueprint/stages"
import { loadBlueprintContext } from "@/lib/blueprint/context"

export const maxDuration = 600 // draft + critique + refine (+ one consistency pass), complete product

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const versions = await db.phasePlanVersion.findMany({
    where: { projectId: project.id }, orderBy: { createdAt: "desc" },
    include: { phases: { orderBy: { phaseNumber: "asc" } } }
  })
  return NextResponse.json(versions)
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard

  const dep = await enforceStageDeps(project.id, "phases")
  if (dep) return dep

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "phases", projectId: project.id })
  if (block) return block

  const count = await db.phasePlanVersion.count({ where: { projectId: project.id } })
  const version = await db.phasePlanVersion.create({ data: { projectId: project.id, versionTag: `v${count + 1}`, status: "draft" } })
  const result = await runWithNovaPipeline({
    stage:        "phases",
    ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { phasePlanVersionId: version.id },
    generator: async (extras) => {
      await generatePhasePlan(version.id, project, userId, { memoryBlock: extras.memoryBlock, lessonBlock: extras.lessonBlock })
      const fresh = await db.phasePlanVersion.findUnique({
        where: { id: version.id },
        select: { status: true, _count: { select: { phases: true } } },
      })
      if (fresh?.status !== "active") {
        throw new Error(`Phase plan generation failed (status: ${fresh?.status ?? "unknown"})`)
      }
      return {
        phasePlanVersionId: version.id,
        status:             fresh?.status ?? "unknown",
        phaseCount:         fresh?._count.phases ?? 0,
      }
    },
  })
  return pipelineResponse(result)
}

async function generatePhasePlan(
  versionId: string,
  project: { id: string; name: string; workspaceId: string },
  userId: string,
  grounding: { memoryBlock?: string; lessonBlock?: string },
) {
  try {
    const ctx = await loadBlueprintContext(project.id)
    const draft = await draftPhasePlan(ctx, grounding)
    await savePhasePlanStage(project, ctx, draft, versionId, { userId })

    await chargeAndReturn({
      workspaceId: project.workspaceId,
      action: "phases",
      projectId: project.id,
      userId,
    })
  } catch (err: any) {
    console.error("[phase plan]", err)
    await db.phasePlanVersion.update({ where: { id: versionId }, data: { status: "failed" } }).catch(() => {})
    throw err
  }
}
