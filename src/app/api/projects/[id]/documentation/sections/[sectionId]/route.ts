import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

async function assertSectionBelongsToProject(sectionId: string, projectId: string) {
  const section = await db.documentSection.findUnique({
    where: { id: sectionId },
    include: { document: { select: { projectId: true } } },
  })
  if (!section || section.document.projectId !== projectId) return null
  return section
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; sectionId: string }> }
) {
  const { id, sectionId } = await params
  const guard = await verifyProjectOwnership(Promise.resolve({ id }))
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit modifying project documents." }, { status: 403 })
  }
  const { project } = guard

  const section = await assertSectionBelongsToProject(sectionId, project.id)
  if (!section) return NextResponse.json({ error: "Section not found" }, { status: 404 })

  const body = await req.json().catch(() => ({}))
  const data: { title?: string; content?: string } = {}
  if (typeof body.title === "string" && body.title.trim()) data.title = body.title.trim().slice(0, 500)
  if (typeof body.content === "string") {
    // Max 500KB per section — prevents resource exhaustion via massive
    // content uploads. Real docs rarely exceed 50KB.
    if (body.content.length > 500_000) {
      return NextResponse.json({ error: "Content too large (max 500KB)" }, { status: 413 })
    }
    data.content = body.content
  }
  if (!Object.keys(data).length) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 })
  }

  const updated = await db.documentSection.update({
    where: { id: sectionId },
    data,
  })
  return NextResponse.json(updated)
}
