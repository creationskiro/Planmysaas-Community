/**
 * DELETE /api/nova/files/[id] — soft-delete a Nova file upload.
 *
 * SECURITY:
 *   - Cookie-session auth.
 *   - Soft-delete only (sets deletedAt). Actual blob purge happens via
 *     the daily cron that walks rows where deletedAt < now-7d OR
 *     expiresAt < now.
 *   - Permission: the uploader OR a workspace owner can delete. Members
 *     who didn't upload the file can't delete it (mirrors GitHub-style
 *     "you can delete your own attachments" rule).
 *   - 404 (not 403) on missing/inaccessible files so the existence of
 *     a file id in another workspace can't be probed by ID.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"

export const runtime = "nodejs"

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (payload.emailVerified === false) {
    return NextResponse.json({ error: "Email verification required" }, { status: 403 })
  }
  const userId = payload.sub
  const { id } = await params

  // Fetch the file + the parent workspace's owner in a single round trip.
  // Filter by access predicate so a NovaFile in a workspace the user can't
  // see returns 404 (not 403) — same surface as "file doesn't exist".
  const file = await db.novaFile.findFirst({
    where: {
      id,
      deletedAt: null,
      workspace: {
        deletedAt: null,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    },
    select: {
      id: true, userId: true, workspaceId: true, blobPath: true,
      workspace: { select: { ownerId: true } },
    },
  }).catch(() => null)

  if (!file) return NextResponse.json({ error: "File not found" }, { status: 404 })

  // Permission check: uploader OR workspace owner. Plain members who
  // didn't upload the file aren't allowed to delete it (matches GitHub-
  // style attachment-ownership rules).
  const isUploader = file.userId === userId
  const isWsOwner  = file.workspace.ownerId === userId
  if (!isUploader && !isWsOwner) {
    return NextResponse.json({ error: "Only the uploader or workspace owner can delete this file" }, { status: 403 })
  }

  // Soft-delete. Actual blob purge happens in the daily cron when both
  // deletedAt is older than the 7-day grace window OR expiresAt has fired.
  // Grace window protects against accidental delete + recover UX.
  await db.novaFile.update({
    where: { id: file.id },
    data:  { deletedAt: new Date() },
  })

  return NextResponse.json({ ok: true })
}
