import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const items = await db.feedbackItem.findMany({
    where: { projectId: project.id }, orderBy: { createdAt: "desc" },
  })
  return NextResponse.json(items)
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  // security audit 2026-10-14: viewers must not write; bound free text / enums.
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit modifying feedback items." }, { status: 403 })
  }
  const { project } = guard

  try {
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
    const str = (v: unknown, max: number) => (v == null || v === "" ? null : typeof v === "string" && v.length <= max ? v : undefined)
    const title = str(body.title ?? body.content ?? "Feedback", 200) ?? undefined
    const description = str(body.description ?? body.content, 4000)
    const source = str(body.source ?? "manual", 200)
    const category = str(body.category, 200)
    const authorName = str(body.authorName, 200)
    if (title === undefined || description === undefined || source === undefined || category === undefined || authorName === undefined) {
      return NextResponse.json({ error: "title/source/category max 200 chars, description max 4000 chars" }, { status: 400 })
    }
    if (body.sentiment && !["positive", "neutral", "negative"].includes(body.sentiment)) {
      return NextResponse.json({ error: "Invalid sentiment" }, { status: 400 })
    }
    if (body.priority && !["low", "medium", "high", "critical"].includes(body.priority)) {
      return NextResponse.json({ error: "Invalid priority" }, { status: 400 })
    }
    const item = await db.feedbackItem.create({
      data: {
        projectId: project.id,
        title,
        description: description ?? undefined,
        source: source ?? "manual",
        category,
        sentiment: body.sentiment || null,
        priority: body.priority || null,
        authorName,
        status: "open",
      },
    })
    return NextResponse.json(item, { status: 201 })
  } catch (e: any) {
    console.error("[feedback POST]", e)
    return NextResponse.json({ error: e.message ?? "Failed to save" }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit modifying feedback items." }, { status: 403 })
  }
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  const { id, ...updates } = body
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 })

  const allowed: Record<string, any> = {}
  if (updates.status) allowed.status = updates.status
  if (updates.priority) allowed.priority = updates.priority
  if (updates.sentiment) allowed.sentiment = updates.sentiment
  if (updates.category) allowed.category = updates.category
  if (updates.linkedImprovementId) allowed.linkedImprovementId = updates.linkedImprovementId

  // IDOR guard — scope the update to `{id, projectId}` so a user with access
  // to project A cannot mutate a feedback row owned by project B by sending
  // its id in the body. updateMany returns `count=0` cleanly when the row
  // isn't in this project, which we surface as 404.
  const { count } = await db.feedbackItem.updateMany({
    where: { id, projectId: project.id },
    data:  allowed,
  })
  if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const item = await db.feedbackItem.findUnique({ where: { id } })
  return NextResponse.json(item)
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit deleting feedback items." }, { status: 403 })
  }
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 })

  const { count } = await db.feedbackItem.deleteMany({
    where: { id: body.id, projectId: project.id },
  })
  if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ deleted: true })
}
