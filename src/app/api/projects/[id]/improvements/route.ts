import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { notifyImprovementSuggested } from "@/lib/notifications/notify"

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const items = await db.suggestedImprovement.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
  })
  return NextResponse.json(items)
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit modifying improvements." }, { status: 403 })
  }
  const { project, userId } = guard as any

  try {
    const body = await req.json().catch(() => ({}))
    // security audit 2026-10-14: bound free text and validate enums.
    const title = body.title ?? "Untitled Improvement"
    if (typeof title !== "string" || title.length > 200) {
      return NextResponse.json({ error: "title must be a string up to 200 characters" }, { status: 400 })
    }
    for (const k of ["description", "rationale"]) {
      if (body[k] != null && (typeof body[k] !== "string" || body[k].length > 4000)) {
        return NextResponse.json({ error: `${k} must be a string up to 4000 characters` }, { status: 400 })
      }
    }
    if (body.priority !== undefined && !["low", "medium", "high", "critical"].includes(body.priority)) {
      return NextResponse.json({ error: "Invalid priority" }, { status: 400 })
    }
    if (body.status !== undefined && !["open", "accepted", "in_progress", "done", "wont_do"].includes(body.status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 })
    }
    const item = await db.suggestedImprovement.create({
      data: {
        projectId: project.id,
        title,
        description: body.description || body.rationale || null,
        category: body.category || null,
        rationale: body.rationale || body.description || null,
        source: body.source || null,
        priority: body.priority ?? "medium",
        status: body.status ?? "open",
        linkedFeedbackId: body.linkedFeedbackId || null,
      },
    })
    if (userId) notifyImprovementSuggested(userId, project.name, project.id)
    return NextResponse.json(item, { status: 201 })
  } catch (e: any) {
    console.error("[improvements POST]", e)
    return NextResponse.json({ error: e.message ?? "Failed to save" }, { status: 500 })
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit modifying improvements." }, { status: 403 })
  }
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  const { id, ...updates } = body

  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 })

  // security audit 2026-10-14: validate enums (values the backlog UI uses).
  if (updates.status && !["open", "accepted", "in_progress", "done", "wont_do"].includes(updates.status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 })
  }
  if (updates.priority && !["low", "medium", "high", "critical"].includes(updates.priority)) {
    return NextResponse.json({ error: "Invalid priority" }, { status: 400 })
  }

  // Only allow safe fields
  const allowed: Record<string, any> = {}
  if (updates.status) allowed.status = updates.status
  if (updates.priority) allowed.priority = updates.priority
  if (updates.title) allowed.title = updates.title
  if (updates.description) allowed.description = updates.description
  if (updates.category) allowed.category = updates.category
  if (updates.linkedChangeRequestId) allowed.linkedChangeRequestId = updates.linkedChangeRequestId

  // IDOR guard — scope update to `{id, projectId}` so a body.id belonging
  // to another project is rejected cleanly as 404 instead of mutating it.
  const { count } = await db.suggestedImprovement.updateMany({
    where: { id, projectId: project.id },
    data:  allowed,
  })
  if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const item = await db.suggestedImprovement.findUnique({ where: { id } })
  return NextResponse.json(item)
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit deleting improvements." }, { status: 403 })
  }
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 })

  const { count } = await db.suggestedImprovement.deleteMany({
    where: { id: body.id, projectId: project.id },
  })
  if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ deleted: true })
}
