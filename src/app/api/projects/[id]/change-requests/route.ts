import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership, requireProjectCapability } from "@/lib/project-guard"
import { notifyChangeRequestCreated } from "@/lib/notifications/notify"

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const crs = await db.changeRequest.findMany({
    where: { projectId: project.id }, orderBy: { createdAt: "desc" },
  })
  return NextResponse.json(crs)
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project, userId } = guard as any

  try {
    const body = await req.json()
    const cr = await db.changeRequest.create({
      data: {
        projectId: project.id,
        title: body.title,
        description: body.description || null,
        rationale: body.rationale || null,
        type: body.type ?? "feature",
        priority: body.priority ?? "medium",
        status: "proposed",
        estimatedEffort: body.estimatedEffort || null,
        affectedModules: body.affectedModules ?? [],
        productVersionId: body.productVersionId || null,
        linkedBugId: body.linkedBugId || null,
        linkedImprovementId: body.linkedImprovementId || null,
        linkedFeedbackId: body.linkedFeedbackId || null,
      },
    })
    if (userId) notifyChangeRequestCreated(userId, project.name, project.id)
    return NextResponse.json(cr, { status: 201 })
  } catch (e: any) {
    console.error("[change-requests POST]", e)
    return NextResponse.json({ error: e.message ?? "Failed to save" }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 })

  // security audit 2026-10-14: validate enums (values the backlog UI uses).
  if (body.status && !["proposed", "accepted", "rejected", "in_progress", "done"].includes(body.status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 })
  }
  if (body.priority && !["low", "medium", "high", "critical"].includes(body.priority)) {
    return NextResponse.json({ error: "Invalid priority" }, { status: 400 })
  }
  if (body.type && !["feature", "improvement", "fix", "removal", "breaking_change"].includes(body.type)) {
    return NextResponse.json({ error: "Invalid type" }, { status: 400 })
  }

  const allowed: Record<string, any> = {}
  if (body.status) allowed.status = body.status
  if (body.priority) allowed.priority = body.priority
  if (body.productVersionId !== undefined) allowed.productVersionId = body.productVersionId
  if (body.estimatedEffort) allowed.estimatedEffort = body.estimatedEffort
  if (body.type) allowed.type = body.type

  // IDOR guard — scope the update to this project at the DB layer. A body.id
  // from a different project returns count=0 instead of leaking a cross-tenant
  // write. Prior code did a findFirst + update pair which introduced a
  // TOCTOU window and tripped the legacy-bypass-scan rule.
  const { count } = await db.changeRequest.updateMany({
    where: { id: body.id, projectId: project.id },
    data:  allowed,
  })
  if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const cr = await db.changeRequest.findUnique({ where: { id: body.id } })
  return NextResponse.json(cr)
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 })

  // IDOR guard — scope delete to this project so a body.id from another
  // project is rejected (prior code called `delete({where:{id}})` directly).
  const { count } = await db.changeRequest.deleteMany({
    where: { id: body.id, projectId: project.id },
  })
  if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ deleted: true })
}
