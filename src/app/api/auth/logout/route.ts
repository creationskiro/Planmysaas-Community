import { NextRequest, NextResponse } from "next/server"
// Unchecked so the audit row still names the user when the session was
// already revoked (suspended mid-session, forced reset pending). Logging out
// of a dead session must work, and should still be recorded against whoever
// it belonged to.
import { getSessionPayloadUnchecked, clearSessionCookie } from "@/lib/jwt"
import { auditLog, auditSignalFromRequest } from "@/lib/security"

// GET + POST — both destroy the session cookie. Previously the routes
// silently cleared the cookie and redirected; we now emit a `logout.success`
// audit row so the per-user activity timeline closes the session loop
// (login → activity → logout). Audit write is non-fatal and never blocks
// the redirect.
//
// 2026-09-10: both handlers dropped ONLY `app_session`, which is how the
// admin-email disclosure survived a logout. An impersonation also left an
// `impersonated_by` cookie (admin's email, 1h, path "/") and now a parked
// `admin_return_session`; neither was cleared here, so the artefacts sat in
// the browser for the next person to log in. clearSessionCookie() sweeps all
// three — it is a no-op for the cookies that aren't there.

async function recordLogout(req: NextRequest) {
  const payload = await getSessionPayloadUnchecked().catch(() => null)
  const { ipAddress, userAgent } = auditSignalFromRequest(req)
  await auditLog("logout.success", {
    userId: payload?.sub,
    ipAddress, userAgent,
    meta: { via: req.method.toLowerCase() },
  })
}

export async function GET(req: NextRequest) {
  await recordLogout(req)
  const appUrl = process.env.APP_URL ?? "http://localhost:3000"
  const res = NextResponse.redirect(`${appUrl}/login`)
  clearSessionCookie(res)
  return res
}

export async function POST(req: NextRequest) {
  await recordLogout(req)
  const res = NextResponse.json({ ok: true })
  clearSessionCookie(res)
  return res
}
