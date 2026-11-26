// GET /api/projects/[id]/upgrade/runs/[runId]
// Returns one scan run with its full per-entry audit log.

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  const { id, runId } = await params

  const guard = await verifyProjectOwnership(Promise.resolve({ id }))
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const run = await db.upgradeScanRun.findFirst({
    where: { id: runId, projectId: project.id },
    include: {
      logEntries: { orderBy: { ts: "asc" } },
      connections: { select: { id: true, provider: true, displayName: true } },
    },
  })
  if (!run) return NextResponse.json({ error: "Scan run not found" }, { status: 404 })

  return NextResponse.json(run)
}
