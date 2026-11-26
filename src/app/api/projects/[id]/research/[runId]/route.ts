import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  // Verify project ownership first
  const guard = await verifyProjectOwnership(
    Promise.resolve(params).then(async (p) => {
      const resolved = await p
      return { id: resolved.id }
    }) as Promise<{ id: string }>
  )
  if (guard instanceof NextResponse) return guard

  const { runId } = await params

  const run = await db.researchRun.findUnique({
    where: { id: runId },
    include: {
      clusters: true,
      competitors: { include: { features: true } },
      gaps: true,
      insights: true,
      suggestedFeatures: true,
      suggestedModules: true,
    },
  })

  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 })
  // Ensure this run belongs to the verified project
  const { project } = guard
  if (run.projectId !== project.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  return NextResponse.json(run)
}
