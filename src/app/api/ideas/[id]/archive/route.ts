/**
 * /api/ideas/[id]/archive — shelve an idea, or take it back off the shelf.
 * ───────────────────────────────────────────────────────────────────────────
 *   POST    — archive  (sets archivedAt)
 *   DELETE  — restore  (clears archivedAt)
 *
 * Deliberately NOT the same endpoint as deleting. The card menu used to say
 * "Archive" and call DELETE /api/ideas/[id], which set `deletedAt` — the
 * tombstone the 30-day purge cron collects. An idea the founder had only put
 * aside was on a countdown to destruction. Archiving is now a shelf: it keeps
 * the report, keeps the sections, and comes back whole.
 *
 * A promoted idea can be archived. Archiving changes nothing the project
 * reads — the project holds its own frozen validationContextJson, and the
 * live sections are still there for /validation to render. Refusing this was
 * the reason Archive appeared broken on exactly the ideas a founder most
 * wants off their list: the ones already built.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"

async function authorise(ideaId: string) {
  const payload = await getSessionPayload()
  if (!payload?.sub) return { error: "Unauthorized", status: 401 as const }
  const userId = payload.sub

  const idea = await db.idea.findFirst({
    where: {
      id: ideaId,
      deletedAt: null,
      workspace: {
        deletedAt: null,
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
    },
    select: {
      id: true, userId: true, title: true, archivedAt: true,
      workspace: { select: { ownerId: true } },
    },
  })
  if (!idea) return { error: "Idea not found", status: 404 as const }

  // Same rule as delete: the person who wrote it, or the person who owns the
  // workspace it lives in.
  if (idea.userId !== userId && idea.workspace.ownerId !== userId) {
    return { error: "Only the creator or workspace owner can archive this idea.", status: 403 as const }
  }
  return { idea }
}

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params
  const auth = await authorise(id)
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status })

  if (auth.idea.archivedAt) {
    return NextResponse.json({ ok: true, archivedAt: auth.idea.archivedAt.toISOString() })
  }

  const updated = await db.idea.update({
    where:  { id },
    data:   { archivedAt: new Date() },
    select: { archivedAt: true },
  })
  return NextResponse.json({ ok: true, archivedAt: updated.archivedAt?.toISOString() ?? null })
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params
  const auth = await authorise(id)
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status })

  await db.idea.update({ where: { id }, data: { archivedAt: null } })
  return NextResponse.json({ ok: true, archivedAt: null })
}
