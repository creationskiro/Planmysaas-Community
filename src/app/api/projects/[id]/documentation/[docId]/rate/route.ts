import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

// POST — set rating (-1 / 0 / 1) with optional note. 0 clears the rating.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; docId: string }> }
) {
  const { id, docId } = await params
  const guard = await verifyProjectOwnership(Promise.resolve({ id }))
  if (guard instanceof NextResponse) return guard
  // security audit 2026-10-14: viewers must not modify documents.
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit rating documents." }, { status: 403 })
  }
  const { project } = guard

  const doc = await db.document.findUnique({ where: { id: docId } })
  if (!doc || doc.projectId !== project.id) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 })
  }

  const body = await req.json().catch(() => ({}))
  const rating = Number(body.rating)
  if (![-1, 0, 1].includes(rating)) {
    return NextResponse.json({ error: "Rating must be -1, 0, or 1" }, { status: 400 })
  }
  const note = typeof body.note === "string" ? body.note.slice(0, 2000) : null

  // Thumbs-down REQUIRES detailed feedback so the team can actually act.
  if (rating === -1) {
    if (!note || note.trim().length < 20) {
      return NextResponse.json(
        { error: "Detailed feedback (min 20 characters) is required when flagging a document." },
        { status: 400 }
      )
    }
  }

  const updated = await db.document.update({
    where: { id: docId },
    data: {
      rating: rating === 0 ? null : rating,
      ratedAt: rating === 0 ? null : new Date(),
      ratingNote: rating === 0 ? null : note,
    },
  })

  return NextResponse.json({ ok: true, rating: updated.rating, note: updated.ratingNote })
}
