import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { createSessionCookie, setSessionCookieOnResponse } from "@/lib/jwt"
import { sendPasswordChangedEmail } from "@/lib/email/send"
import { getClientIP, rateLimit } from "@/lib/security"
import { passwordPolicyError } from "@/lib/password-policy"

// POST /api/auth/reset-password
export async function POST(req: NextRequest) {
  try {
    const { token, userId, password } = await req.json()
    if (!token || !userId || !password) return NextResponse.json({ error: "Missing fields" }, { status: 400 })
    // Password strength — keep PARITY with /api/auth/signup so a user
    // can't downgrade strength via the reset flow. Before 2026-06-02 reset
    // only enforced min 8 chars; signup required letter+digit. Result was
    // a user could pick "12345678" via the reset link even though signup
    // would have rejected it. Now both routes enforce the same rule.
    const policy = passwordPolicyError(password)
    if (policy) return NextResponse.json({ error: policy }, { status: 400 })

    // Rate limit per token — prevents brute-force if attacker has a leaked
    // reset link. 3 attempts per 15 minutes per token. Also rate limit per
    // IP as a second layer against distributed attacks.
    const ip = getClientIP(req)
    const tokenRL = await rateLimit(`reset:${token}`, { limit: 3, windowMs: 15 * 60_000 })
    const ipRL    = await rateLimit(`reset-ip:${ip}`, { limit: 10, windowMs: 15 * 60_000 })
    if (!tokenRL.allowed || !ipRL.allowed) {
      return NextResponse.json({ error: "Too many attempts. Please request a new reset link." }, { status: 429 })
    }

    const user = await db.user.findUnique({ where: { id: userId } })

    if (!user || user.resetToken !== token) {
      return NextResponse.json({ error: "Invalid or expired reset link" }, { status: 400 })
    }

    if (!user.resetTokenExp || new Date() > user.resetTokenExp) {
      return NextResponse.json({ error: "Reset link has expired. Please request a new one." }, { status: 400 })
    }

    const passwordHash = await bcrypt.hash(password, 12)
    const updated = await db.user.update({
      where: { id: userId },
      // Bump tokenVersion so every JWT issued before this reset is
      // invalidated — a stolen session cookie from a compromised device
      // stops working the instant the user finishes the reset flow.
      data: {
        passwordHash,
        resetToken:    null,
        resetTokenExp: null,
        tokenVersion:  { increment: 1 },
        // Lifts the admin-forced lock. This is the ONLY place it clears —
        // completing the reset is what the flag was waiting for, so sign-in
        // (password and Google) works again from here on.
        mustResetPassword: false,
      },
    })

    // Security notification — fire-and-forget so a mail hiccup never
    // blocks the user from logging back in after a successful reset.
    sendPasswordChangedEmail(updated.email, {
      name:      updated.name ?? "there",
      ip:        getClientIP(req),
      userAgent: req.headers.get("user-agent") ?? undefined,
      method:    "reset",
      changedAt: new Date(),
    }).catch(e => console.error("[reset-password] security mail failed:", e?.message))

    // Auto-login after reset
    const sessionToken = await createSessionCookie(updated)
    const res = NextResponse.json({ ok: true })
    setSessionCookieOnResponse(res, sessionToken)
    return res
  } catch (err: any) {
    console.error("[auth/reset-password]", err)
    return NextResponse.json({ error: "Server error" }, { status: 500 })
  }
}
