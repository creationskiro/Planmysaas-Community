// POST /api/projects/[id]/idea/snapshots/[snapshotId]/restore
// Restores an IdeaSnapshot onto ProjectIdea (+ project.name). Before
// restoring, takes a fresh snapshot of the CURRENT state so the user
// can always undo the undo.

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; snapshotId: string }> }
) {
  const { id, snapshotId } = await params
  const guard = await verifyProjectOwnership(Promise.resolve({ id }))
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit modifying project idea." }, { status: 403 })
  }
  const { project } = guard

  const snap = await db.ideaSnapshot.findFirst({
    where: { id: snapshotId, projectId: project.id },
  })
  if (!snap) return NextResponse.json({ error: "Snapshot not found" }, { status: 404 })

  // Audit fix #5.1: previously the safety-snapshot create + projectIdea
  // upsert + project.name update ran as 3 sequential writes WITHOUT a
  // transaction. Mid-failure left the user half-restored (e.g. safety
  // snapshot saved but idea never overwritten, or idea restored but the
  // project name update failed silently). Wrapped in db.$transaction so
  // either everything restores or nothing does — atomic + revertible.
  try {
    await db.$transaction(async (tx) => {
      // Safety snapshot of current state BEFORE overwriting
      const currentIdea = await tx.projectIdea.findUnique({ where: { projectId: project.id } })
      if (currentIdea) {
        const { id: _i, projectId: _p, ...rest } = currentIdea as any
        void _i; void _p
        await tx.ideaSnapshot.create({
          data: {
            projectId: project.id,
            label: `Before restoring: ${snap.label}`,
            data: rest,
            projectName: project.name,
          },
        })
      }

      const data = (snap.data as any) ?? {}

      // Upsert into ProjectIdea
      await tx.projectIdea.upsert({
        where: { projectId: project.id },
        create: { projectId: project.id, ...data },
        update: data,
      })

      // Restore project name if captured
      if (snap.projectName) {
        await tx.project.update({ where: { id: project.id }, data: { name: snap.projectName } })
      }
    })
  } catch (err: any) {
    console.error("[POST /idea/snapshots/restore]", err)
    return NextResponse.json({ error: "Restore failed" }, { status: 500 })
  }

  return NextResponse.json({ ok: true, restored: snap.label })
}
