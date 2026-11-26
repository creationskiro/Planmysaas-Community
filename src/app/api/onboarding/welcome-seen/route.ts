import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"

/**
 * POST /api/onboarding/welcome-seen
 * Idempotent — marks the current user's welcomeShownAt so the modal won't
 * re-appear after a refresh/navigate. Fired by `<WelcomeModal>` on mount.
 */
export async function POST() {
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // updateMany with `welcomeShownAt: null` is a single-round-trip atomic
  // set-if-absent — no read-modify-write race. Returning count=0 is fine;
  // means another tab already stamped it.
  await db.user.updateMany({
    where: { id: payload.sub, welcomeShownAt: null },
    data:  { welcomeShownAt: new Date() },
  })
  return NextResponse.json({ ok: true })
}
