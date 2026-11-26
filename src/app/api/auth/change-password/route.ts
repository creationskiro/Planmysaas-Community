import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { getSession, createSessionCookie, setSessionCookieOnResponse } from "@/lib/jwt"
import { db } from "@/lib/db"
import { sendPasswordChangedEmail } from "@/lib/email/send"
import { getClientIP, rateLimit, auditLog } from "@/lib/security"
import { passwordPolicyError, passwordForCompare } from "@/lib/password-policy"

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    // Wrong current passwords from one signed-in session are capped, so a
    // stolen session can't be used to guess the real password.
    const rl = await rateLimit(`change-pw:${session.id}`, { limit: 5, windowMs: 15 * 60_000 })
    if (!rl.allowed) return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 })

    const { currentPassword, newPassword } = await req.json()
    const policy = passwordPolicyError(newPassword)
    if (policy) return NextResponse.json({ error: policy }, { status: 400 })

    const user = await db.user.findUnique({ where: { id: session.id }, select: { passwordHash: true } })
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 })

    // An account without a password (Google sign-in only) used to get one set
    // here on the session alone — the "current password" was ignored. A
    // stolen or left-open session could quietly add a permanent way in. Adding
    // a first password now goes through an emailed link (POST
    // /api/auth/forgot-password), which proves control of the mailbox.
    if (!user.passwordHash) {
      return NextResponse.json({
        error: "This account signs in with Google. To add a password, use the emailed link — it proves the change is yours.",
        code:  "USE_EMAIL_LINK",
      }, { status: 409 })
    }
    const valid = await bcrypt.compare(passwordForCompare(currentPassword), user.passwordHash)
    if (!valid) {
      await auditLog("password.change.wrong_current", { userId: session.id, ipAddress: getClientIP(req) })
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 400 })
    }

    const newHash = await bcrypt.hash(newPassword, 12)
    // Bump tokenVersion to invalidate every JWT issued before this change.
    // Then mint a NEW cookie for the caller's tab so they don't get logged
    // out of the settings page they just used (other tabs / devices WILL
    // be kicked on their next request — that is the whole point).
    const updated = await db.user.update({
      where: { id: session.id },
      data:  { passwordHash: newHash, tokenVersion: { increment: 1 } },
      select: { id: true, email: true, name: true, emailVerified: true, tokenVersion: true },
    })

    // Security notification — always fires on a password change from the
    // authenticated settings flow. Fire-and-forget.
    sendPasswordChangedEmail(updated.email, {
      name:      updated.name ?? "there",
      ip:        getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? undefined,
      method:    "settings",
      changedAt: new Date(),
    }).catch(e => console.error("[change-password] security mail failed:", e?.message))

    await auditLog("password.changed", { userId: updated.id, ipAddress: getClientIP(req), userAgent: req.headers.get("user-agent") })

    const freshToken = await createSessionCookie(updated)
    const res = NextResponse.json({ ok: true })
    setSessionCookieOnResponse(res, freshToken)
    return res
  } catch (err: any) {
    console.error("[change-password]", err?.message)
    return NextResponse.json({ error: "Server error" }, { status: 500 })
  }
}
