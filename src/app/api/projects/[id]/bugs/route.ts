import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { notifyBugReported } from "@/lib/notifications/notify"

const BUG_SEVERITIES = ["low", "medium", "high", "critical"]
const BUG_STATUSES = ["open", "in_progress", "fixed", "wont_fix", "duplicate"]

// GET /api/projects/[id]/bugs
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const bugs = await db.bugReport.findMany({
    where: { projectId: project.id }, orderBy: { createdAt: "desc" },
  })
  return NextResponse.json(bugs)
}

// POST /api/projects/[id]/bugs
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  // security audit 2026-10-14: viewers must not create bug reports; bound free text.
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit modifying bug reports." }, { status: 403 })
  }
  const { project, userId } = guard as any

  try {
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
    const title = typeof body.title === "string" ? body.title.trim() : ""
    if (!title || title.length > 200) {
      return NextResponse.json({ error: "title is required (max 200 characters)" }, { status: 400 })
    }
    for (const k of ["description", "steps", "expected", "actual", "reproductionNotes"]) {
      if (body[k] != null && (typeof body[k] !== "string" || body[k].length > 4000)) {
        return NextResponse.json({ error: `${k} must be a string up to 4000 characters` }, { status: 400 })
      }
    }
    if (body.severity !== undefined && !BUG_SEVERITIES.includes(body.severity)) {
      return NextResponse.json({ error: "Invalid severity" }, { status: 400 })
    }
    const bug = await db.bugReport.create({
      data: {
        projectId: project.id,
        title,
        description: body.description || null,
        severity: body.severity ?? "medium",
        status: "open",
        module: body.affectedModule ?? body.module ?? null,
        reproductionNotes: body.steps ? `${body.steps}\n\nExpected: ${body.expected ?? body.expectedBehavior ?? ""}\nActual: ${body.actual ?? body.actualBehavior ?? ""}` : body.reproductionNotes ?? null,
      },
    })
    if (userId) notifyBugReported(userId, project.name, project.id, body.title ?? "Untitled")
    return NextResponse.json(bug, { status: 201 })
  } catch (e: any) {
    console.error("[bugs POST]", e)
    return NextResponse.json({ error: e.message ?? "Failed to save" }, { status: 500 })
  }
}

// PATCH /api/projects/[id]/bugs  (update status)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit modifying bug reports." }, { status: 403 })
  }
  const { project } = guard

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== "object" || typeof body.id !== "string") {
    return NextResponse.json({ error: "id required" }, { status: 400 })
  }
  if (body.status !== undefined && !BUG_STATUSES.includes(body.status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 })
  }
  if (body.severity !== undefined && !BUG_SEVERITIES.includes(body.severity)) {
    return NextResponse.json({ error: "Invalid severity" }, { status: 400 })
  }

  // Verify the bug belongs to this project before updating
  const bug = await db.bugReport.findFirst({ where: { id: body.id, projectId: project.id } })
  if (!bug) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const updated = await db.bugReport.update({
    where: { id: body.id },
    data: { status: body.status, severity: body.severity },
  })
  return NextResponse.json(updated)
}

/**
 * Every other backlog type could be deleted and bugs could not — the page
 * showed the same Delete button on all four tabs, fired DELETE at this route,
 * got a 405 back and ignored it, so the row reappeared with nothing said.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit deleting bug reports." }, { status: 403 })
  }
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 })

  const { count } = await db.bugReport.deleteMany({
    where: { id: body.id, projectId: project.id },
  })
  if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ deleted: true })
}
