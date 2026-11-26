import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; sectionId: string; commentId: string }> }
) {
  const { id, sectionId, commentId } = await params
  const guard = await verifyProjectOwnership(Promise.resolve({ id }))
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard

  const comment = await db.documentSectionComment.findUnique({
    where: { id: commentId },
    include: { section: { include: { document: { select: { projectId: true } } } } },
  })
  if (!comment || comment.sectionId !== sectionId || comment.section.document.projectId !== project.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const isOwner = comment.userId === userId
  const isProjectOwner = project.workspace.ownerId === userId
  if (!isOwner && !isProjectOwner) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  await db.documentSectionComment.delete({ where: { id: commentId } })
  return NextResponse.json({ ok: true })
}
