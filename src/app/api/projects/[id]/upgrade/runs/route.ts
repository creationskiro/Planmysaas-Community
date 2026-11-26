// GET /api/projects/[id]/upgrade/runs
// Lists scan runs for the project, newest first. Trims log entries —
// fetch a specific run via /runs/[runId] for the full log.

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const runs = await db.upgradeScanRun.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id:         true,
      status:     true,
      factsJson:  true,
      errors:     true,
      logCounts:  true,
      startedAt:  true,
      finishedAt: true,
      createdAt:  true,
    },
  })
  return NextResponse.json(runs)
}
