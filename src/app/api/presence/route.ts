/**
 * POST /api/presence — heartbeat from an open, visible app tab.
 * Updates User.lastActiveAt at most every 45 s per user (one cheap UPDATE a
 * minute per online user). An impersonated session doesn't count: staff
 * looking around must not make the customer appear online.
 */
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload, isImpersonating } from "@/lib/jwt"

export async function POST() {
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ ok: false }, { status: 401 })
  if (await isImpersonating()) return NextResponse.json({ ok: true, skipped: "impersonation" })
  const now = new Date()
  await db.user.updateMany({
    where: {
      id: payload.sub,
      OR: [{ lastActiveAt: null }, { lastActiveAt: { lt: new Date(now.getTime() - 45_000) } }],
    },
    // Same as /api/auth/me's touch: being active again re-arms the 3-day nudge.
    data: { lastActiveAt: now, inactive3dSentAt: null },
  })
  return NextResponse.json({ ok: true })
}
