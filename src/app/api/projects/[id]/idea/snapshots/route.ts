// ───────────────────────────────────────────────────────────────────────────
// Idea snapshot history
//
// GET  /api/projects/[id]/idea/snapshots
//   → { snapshots: [{ id, label, createdAt, projectName }] }
//
// POST /api/projects/[id]/idea/snapshots
//   Body: { label: string }
//   Snapshots the current ProjectIdea + project name. Keeps the last 20.
//
// POST /api/projects/[id]/idea/snapshots/[snapshotId]/restore
//   Restores the given snapshot onto ProjectIdea + Project.name.
// ───────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

const KEEP_LAST = 20

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const snapshots = await db.ideaSnapshot.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    take: KEEP_LAST,
    select: { id: true, label: true, createdAt: true, projectName: true },
  })
  return NextResponse.json({ snapshots })
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit modifying project idea snapshots." }, { status: 403 })
  }
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  const label = typeof body.label === "string" && body.label.trim()
    ? body.label.trim().slice(0, 120)
    : "Manual snapshot"

  const idea = await db.projectIdea.findUnique({
    where: { projectId: project.id },
  })
  // Strip keys we never want to restore over.
  const data = idea
    ? (() => {
        const { id, projectId, ...rest } = idea as any
        void id; void projectId
        return rest
      })()
    : {}

  const snap = await db.ideaSnapshot.create({
    data: { projectId: project.id, label, data, projectName: project.name },
  })

  // Trim older snapshots beyond KEEP_LAST
  const total = await db.ideaSnapshot.count({ where: { projectId: project.id } })
  if (total > KEEP_LAST) {
    const olds = await db.ideaSnapshot.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: "desc" },
      skip: KEEP_LAST,
      select: { id: true },
    })
    if (olds.length) {
      await db.ideaSnapshot.deleteMany({ where: { id: { in: olds.map(o => o.id) } } })
    }
  }

  return NextResponse.json({ id: snap.id, label: snap.label, createdAt: snap.createdAt })
}
