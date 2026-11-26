/** DELETE /api/user/mcp-keys/[id] — revoke one of the member's agent keys.
 *  The row stays (revokedAt set) so its usage history is kept. */

import { NextResponse } from "next/server"
import { getUser } from "@/lib/auth"
import { db } from "@/lib/db"

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser().catch(() => null)
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  const r = await db.apiKey.updateMany({
    where: { id, userId: user.userId, revokedAt: null },
    data: { revokedAt: new Date(), revokedBy: user.userId, revokedReason: "revoked by owner" },
  })
  if (r.count === 0) return NextResponse.json({ error: "Key not found." }, { status: 404 })
  return NextResponse.json({ ok: true })
}
