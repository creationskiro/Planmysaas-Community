// GET /api/ideas/[id]/upgrade/runs
// Lists scan runs for this idea, newest first. Mirrors the project-side
// /api/projects/[id]/upgrade/runs endpoint.

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyIdeaAccessByKind } from "@/lib/idea-guard"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await verifyIdeaAccessByKind(params, "upgrade")
  if (guard instanceof NextResponse) return guard
  const { idea } = guard

  const runs = await db.upgradeScanRun.findMany({
    where: { ideaId: idea.id },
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
