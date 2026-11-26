/**
 * /api/projects/[id]/technical-design — data models, services, APIs, jobs.
 *
 * 2026-10-02 (blueprint spine): the prompt this replaced saw eight feature
 * titles, the architecture's node labels and the idea's tech preference (or a
 * hard-coded "Next.js 14" default) — no roles, no plans, no scope, no feature
 * content. It invented owner/admin/member/analyst roles and free/pro/
 * enterprise plans for a product that had decided neither, and could not see
 * that signals are free text, so it modelled them as click events. It now
 * reads the full upstream through the context loader, takes roles and plans
 * from the spine, takes the stack from the architecture, runs critique →
 * refine, and must pass the role/plan enum checks before saving.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { runWithNovaPipeline, pipelineResponse } from "@/lib/nova/pipeline/run-with-nova"
import { enforceStageDeps } from "@/lib/nova/enforce-deps"
import { loadBlueprintContext } from "@/lib/blueprint/context"
import { draftTechnicalDesign, saveTechnicalDesignStage } from "@/lib/blueprint/stages"

export const maxDuration = 600 // draft + critique + refine on a reasoning model

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const versions = await db.technicalDesignVersion.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    include: { dataModels: true, services: true, apiGroups: { include: { endpoints: true } }, jobs: true },
  })
  return NextResponse.json(versions)
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  const dep = await enforceStageDeps(project.id, "tech_design")
  if (dep) return dep

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "technical-design", projectId: project.id })
  if (block) return block

  const count = await db.technicalDesignVersion.count({ where: { projectId: project.id } })
  const version = await db.technicalDesignVersion.create({
    data: { projectId: project.id, versionTag: `v${count + 1}`, status: "draft" }
  })

  const result = await runWithNovaPipeline({
    stage:        "tech_design",
    ctx:          { userId, workspaceId: project.workspaceId, projectId: project.id },
    inputSnapshot: { technicalDesignVersionId: version.id },
    generator: async (extras) => {
      await generateTechnicalDesign(version.id, project, userId, { memoryBlock: extras.memoryBlock, lessonBlock: extras.lessonBlock })
      const fresh = await db.technicalDesignVersion.findUnique({
        where: { id: version.id },
        select: {
          status: true,
          _count: { select: { dataModels: true, services: true, apiGroups: true, jobs: true } },
        },
      })
      if (fresh?.status !== "active") {
        throw new Error(`Technical design generation failed (status: ${fresh?.status ?? "unknown"})`)
      }
      return {
        technicalDesignVersionId: version.id,
        status:                   fresh?.status ?? "unknown",
        dataModelCount:           fresh?._count.dataModels ?? 0,
        serviceCount:             fresh?._count.services   ?? 0,
        apiGroupCount:            fresh?._count.apiGroups  ?? 0,
        jobCount:                 fresh?._count.jobs       ?? 0,
      }
    },
  })
  return pipelineResponse(result)
}

async function generateTechnicalDesign(
  versionId: string,
  project: { id: string; name: string; workspaceId: string },
  userId: string,
  grounding: { memoryBlock?: string; lessonBlock?: string },
) {
  try {
    const ctx = await loadBlueprintContext(project.id)
    const parsed = await draftTechnicalDesign(ctx, grounding)
    await saveTechnicalDesignStage(project, ctx, parsed, versionId, { userId })

    await chargeAndReturn({
      workspaceId: project.workspaceId,
      action: "technical-design",
      projectId: project.id,
      userId,
    })
  } catch (err: any) {
    console.error("[technical design]", err)
    await db.technicalDesignVersion.update({
      where: { id: versionId }, data: { status: "failed" }
    }).catch(() => {})
    throw err
  }
}
