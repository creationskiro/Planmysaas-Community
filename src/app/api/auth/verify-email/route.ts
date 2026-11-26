import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { createSessionCookie, setSessionCookieOnResponse } from "@/lib/jwt"
import { sendWelcomeEmail } from "@/lib/email/send"
import { rateLimit, getClientIP, safeRedirectPath } from "@/lib/security"
import { publicUrl } from "@/lib/http/public-origin"

// GET /api/auth/verify-email?token=...&userId=...
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const token  = searchParams.get("token")
  const userId = searchParams.get("userId")

  if (!token || !userId) {
    return NextResponse.redirect(publicUrl(req, "/verify-email?error=invalid"))
  }

  // Rate limit — prevents brute-force token guessing. strict=true so a DB
  // blip doesn't open a guessing window against the 6-digit verify token.
  const ip = getClientIP(req)
  const rl = await rateLimit(`verify-email:${ip}`, { limit: 10, windowMs: 15 * 60_000, strict: true })
  if (!rl.allowed) {
    return new NextResponse("Too many attempts. Try again later.", { status: 429 })
  }

  // Atomic claim: the where clause must match BOTH the token AND a
  // not-yet-expired window. Legacy rows predating this migration have
  // verifyTokenExp=null and are accepted once via the OR branch (the
  // column is cleared along with the token so the exemption is one-shot).
  // First request wins; concurrent request hits count=0.
  const now = new Date()
  const claimed = await db.user.updateMany({
    where: {
      id:          userId,
      verifyToken: token,
      OR: [
        { verifyTokenExp: { gt: now } },
        { verifyTokenExp: null },
      ],
    },
    data: { emailVerified: true, verifyToken: null, verifyTokenExp: null },
  })
  if (claimed.count === 0) {
    // Try to recover the user's email so the /verify-email page can prefill
    // the resend form — users who clicked a stale link can one-click a fresh one.
    const u = await db.user.findUnique({ where: { id: userId }, select: { email: true } }).catch(() => null)
    const q = u?.email ? `?error=expired&email=${encodeURIComponent(u.email)}` : "?error=expired"
    return NextResponse.redirect(publicUrl(req, `/verify-email${q}`))
  }

  const updated = await db.user.findUnique({ where: { id: userId } })
  if (!updated) {
    return NextResponse.redirect(publicUrl(req, "/verify-email?error=notfound"))
  }

  // Fire the rich welcome email (credit-system intro) now that the email
  // is confirmed working. Fire-and-forget — a mail hiccup shouldn't block
  // sign-in after verification.
  sendWelcomeEmail(updated.email, updated.name ?? "there")
    .catch(e => console.error("[verify-email] welcome mail failed:", e?.message))

  // Auto-login after verification
  const sessionToken = await createSessionCookie(updated)

  // 2026-06-03: onboarding wizard retired. After verification the user
  // lands directly on the dashboard (or the stored redirect_url if their
  // pre-signup flow had one — e.g. they arrived on an idea page and got
  // bounced through signup). The dashboard's first-visit WelcomeModal
  // surfaces the "100 free credits added" callout without the form.
  const redirectUrl = safeRedirectPath(searchParams.get("redirect_url"))
  const landingUrl = redirectUrl ?? "/app/dashboard"

  const res = NextResponse.redirect(publicUrl(req, landingUrl))
  setSessionCookieOnResponse(res, sessionToken)
  return res
}
