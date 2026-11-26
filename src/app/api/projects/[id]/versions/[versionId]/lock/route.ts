import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; versionId: string }> }
) {
  // Verify project capability first
  const guard = await requireProjectCapability(
    Promise.resolve(params).then(async (p) => {
      const resolved = await p
      return { id: resolved.id }
    }) as Promise<{ id: string }>,
    "canWrite"
  )
  if (guard instanceof NextResponse) return guard

  try {
    const { versionId } = await params

    // Verify this version belongs to the project
    const existing = await db.productVersion.findFirst({
      where: { id: versionId, projectId: guard.project.id },
    })
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })

    const version = await db.productVersion.update({
      where: { id: versionId },
      data: { status: "locked", lockedAt: new Date() },
    })
    return NextResponse.json(version)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
