import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

// Returns { source, polished } for rendering a side-by-side diff.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; docId: string }> }
) {
  const { id, docId } = await params
  const guard = await verifyProjectOwnership(Promise.resolve({ id }))
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const polished = await db.document.findUnique({
    where: { id: docId },
    include: { sections: { orderBy: { order: "asc" } } },
  })
  if (!polished || polished.projectId !== project.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
  if (!polished.parentId) {
    return NextResponse.json({ error: "This document has no parent — nothing to diff." }, { status: 400 })
  }

  const source = await db.document.findUnique({
    where: { id: polished.parentId },
    include: { sections: { orderBy: { order: "asc" } } },
  })
  if (!source) {
    return NextResponse.json({ error: "Source document was deleted." }, { status: 404 })
  }

  return NextResponse.json({ source, polished })
}
