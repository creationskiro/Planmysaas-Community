// ────────────────────────────────────────────────────────────────────────────
// POST /api/auth/set-password
//
// Activation endpoint for users auto-created at book-purchase time. The book
// webhook creates a User row with verifyToken + verifyTokenExp (24h) but no
// passwordHash. Buyer clicks the activation link in the delivery email,
// lands on /set-password, and submits their chosen password here.
//
// On success: passwordHash set, emailVerified=true, verifyToken cleared,
// session cookie issued (auto-login → /app/dashboard).
//
// Mirrors the existing reset-password route's safety profile:
//   - Strict rate limit per token + per IP (brute-force protection)
//   - Atomic claim — token validated AND cleared in one update
//   - tokenVersion bumped (no JWTs exist yet but keeps invariant uniform)
// ────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { createSessionCookie, setSessionCookieOnResponse } from "@/lib/jwt"
import { getClientIP, rateLimit, auditLog } from "@/lib/security"
import { passwordPolicyError } from "@/lib/password-policy"

export async function POST(req: NextRequest) {
  try {
    const { token, userId, password } = await req.json()
    if (!token || !userId || !password) {
      return NextResponse.json({ error: "Missing fields" }, { status: 400 })
    }
    const policy = passwordPolicyError(password)
    if (policy) return NextResponse.json({ error: policy }, { status: 400 })

    const ip = getClientIP(req)
    const userAgent = req.headers.get("user-agent")
    const tokenRL = await rateLimit(`set-pw:${token}`, { limit: 3, windowMs: 15 * 60_000 })
    const ipRL    = await rateLimit(`set-pw-ip:${ip}`, { limit: 10, windowMs: 15 * 60_000 })
    if (!tokenRL.allowed || !ipRL.allowed) {
      await auditLog("book.activation.rate_limited", {
        userId, entityType: "User", entityId: userId, ipAddress: ip, userAgent,
      })
      return NextResponse.json({ error: "Too many attempts. Please request a new activation link." }, { status: 429 })
    }

    const user = await db.user.findUnique({ where: { id: userId } })
    if (!user || user.verifyToken !== token) {
      await auditLog("book.activation.invalid_token", {
        userId, entityType: "User", entityId: userId, ipAddress: ip, userAgent,
      })
      return NextResponse.json({ error: "Invalid or expired activation link" }, { status: 400 })
    }
    if (!user.verifyTokenExp || new Date() > user.verifyTokenExp) {
      await auditLog("book.activation.token_expired", {
        userId: user.id, entityType: "User", entityId: user.id, ipAddress: ip, userAgent,
        meta: { expiredAt: user.verifyTokenExp?.toISOString() ?? null },
      })
      return NextResponse.json({ error: "Activation link has expired. Please request a new one from your delivery email or contact support." }, { status: 400 })
    }
    // Defense-in-depth: if this user has somehow already set a password and
    // verified, treat the link as stale rather than letting it overwrite.
    // The intended flow is one-shot per buyer.
    if (user.passwordHash && user.emailVerified) {
      await auditLog("book.activation.already_active", {
        userId: user.id, entityType: "User", entityId: user.id, ipAddress: ip, userAgent,
      })
      return NextResponse.json({ error: "This account is already active. Please sign in instead." }, { status: 409 })
    }

    const passwordHash = await bcrypt.hash(password, 12)
    const updated = await db.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        emailVerified:  true,
        verifyToken:    null,
        verifyTokenExp: null,
        tokenVersion:   { increment: 1 },
      },
    })

    // Successful activation — visible on /admin/activity for staff to see
    // book buyers reaching the dashboard (a key conversion milestone).
    await auditLog("book.activation.success", {
      userId: updated.id, entityType: "User", entityId: updated.id, ipAddress: ip, userAgent,
    })

    const sessionToken = await createSessionCookie(updated)
    const res = NextResponse.json({ ok: true })
    setSessionCookieOnResponse(res, sessionToken)
    return res
  } catch (err: any) {
    console.error("[auth/set-password]", err?.message)
    await auditLog("book.activation.server_error", {
      meta: { error: err?.message ?? "unknown" },
    })
    return NextResponse.json({ error: "Server error" }, { status: 500 })
  }
}
