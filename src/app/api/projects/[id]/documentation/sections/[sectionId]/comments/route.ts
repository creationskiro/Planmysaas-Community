import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

async function assertSection(sectionId: string, projectId: string) {
  const section = await db.documentSection.findUnique({
    where: { id: sectionId },
    include: { document: { select: { projectId: true } } },
  })
  if (!section || section.document.projectId !== projectId) return null
  return section
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; sectionId: string }> }
) {
  const { id, sectionId } = await params
  const guard = await verifyProjectOwnership(Promise.resolve({ id }))
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  if (!(await assertSection(sectionId, project.id))) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 })
  }

  const comments = await db.documentSectionComment.findMany({
    where: { sectionId },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
  })
  return NextResponse.json(comments)
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; sectionId: string }> }
) {
  const { id, sectionId } = await params
  const guard = await verifyProjectOwnership(Promise.resolve({ id }))
  if (guard instanceof NextResponse) return guard
  // security audit 2026-10-14: viewers must not write; cap comment length.
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit commenting." }, { status: 403 })
  }
  const { project, userId } = guard

  if (!(await assertSection(sectionId, project.id))) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 })
  }

  const body = await req.json().catch(() => ({}))
  const content = typeof body.content === "string" ? body.content.trim() : ""
  if (!content) return NextResponse.json({ error: "Content required" }, { status: 400 })
  if (content.length > 4000) return NextResponse.json({ error: "Comment too long (max 4000 characters)" }, { status: 400 })

  const comment = await db.documentSectionComment.create({
    data: { sectionId, userId, content },
    include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
  })
  return NextResponse.json(comment)
}
