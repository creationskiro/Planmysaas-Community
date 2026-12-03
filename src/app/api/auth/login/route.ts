import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { createSessionCookie, setSessionCookieOnResponse } from "@/lib/jwt"
import { rateLimit, getClientIP, checkLockout, recordFailedAttempt, clearLockout, isValidEmail, auditLog } from "@/lib/security"
import { sendAdminNotification } from "@/lib/email/send"
import { noticeLoginAndMaybeNotify } from "@/lib/security/device"
import { sendSetPasswordLinkFromLogin } from "@/lib/password-link"
import { passwordForCompare } from "@/lib/password-policy"

export async function POST(req: NextRequest) {
  const ip = getClientIP(req)

  const { isIpBlocked } = await import("@/lib/ip-block")
  if (await isIpBlocked(ip)) {
    return NextResponse.json({ error: "Access denied. Your IP address has been blocked.", code: "IP_BLOCKED" }, { status: 403 })
  }

  // Rate limit: 10 attempts per IP per minute. strict=true → fail closed
  // on DB outage so an attacker can't time brute force against Neon blips.
  const rl = await rateLimit(`login:${ip}`, { limit: 10, windowMs: 60_000, strict: true })
  if (!rl.allowed) {
    sendAdminNotification(
      `Security: Login Rate Limit Exceeded — IP ${ip}`,
      `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px;color:#1a1a1a">
      <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:16px 20px;margin-bottom:24px">
        <h2 style="font-size:16px;font-weight:700;margin:0 0 4px;color:#dc2626">Security Alert: Rate Limit Exceeded</h2>
        <p style="font-size:13px;color:#b91c1c;margin:0">Too many login attempts detected</p>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <tr><td style="padding:8px 0;color:#555;width:100px">Type</td><td style="padding:8px 0;font-weight:600">Login Rate Limit</td></tr>
        <tr><td style="padding:8px 0;color:#555">IP</td><td style="padding:8px 0">${ip}</td></tr>
        <tr><td style="padding:8px 0;color:#555">Time</td><td style="padding:8px 0">${new Date().toLocaleString("en-US", { timeZone: "UTC", timeZoneName: "short" })}</td></tr>
      </table>
    </div>`
    ).catch(() => {})
    return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 })
  }

  let parsed: { email?: string; password?: string }
  try {
    parsed = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  try {
    const { email, password } = parsed
    if (!email || !password) return NextResponse.json({ error: "Email and password required" }, { status: 400 })
    if (!isValidEmail(email)) return NextResponse.json({ error: "Invalid email format" }, { status: 400 })

    const normalEmail = email.toLowerCase().trim()

    // Account lockout check (per email)
    const lockout = await checkLockout(`login:${normalEmail}`)
    if (lockout.locked) {
      const mins = Math.ceil(lockout.remainingMs / 60_000)
      return NextResponse.json({ error: `Account locked. Try again in ${mins} minute${mins > 1 ? "s" : ""}.` }, { status: 429 })
    }

    const user = await db.user.findUnique({ where: { email: normalEmail } })

    // Account exists but has no password: it was created with Google. It is
    // not "account not found" and not a failed attempt (there is nothing to
    // brute-force, and counting it would lock the owner out). Email them a
    // link to set a password and say so; signup already tells anyone that
    // this address is registered, so this reveals nothing new.
    if (user && !user.passwordHash) {
      if (user.isSuspended) {
        return NextResponse.json(
          { error: "This account has been suspended. Contact support for assistance.", code: "ACCOUNT_SUSPENDED" },
          { status: 403 },
        )
      }
      const link = await sendSetPasswordLinkFromLogin(user)
      await auditLog("login.no_password", { userId: user.id, meta: { ip, link, viaGoogle: !!user.googleId } })
      const how = user.googleId ? "This account signs in with Google. Use “Continue with Google”, or " : "This account doesn't have a password yet. "
      const next =
        link === "sent"   ? "set a password with the link we just emailed you." :
        link === "recent" ? "set a password with the link we emailed you a few minutes ago." :
                            "set one with “Forgot password”."
      return NextResponse.json(
        {
          error:    how + (user.googleId ? next : next.charAt(0).toUpperCase() + next.slice(1)),
          code:     "PASSWORD_NOT_SET",
          linkSent: link === "sent",
        },
        { status: 401 },
      )
    }

    if (!user || !user.passwordHash) {
      await new Promise(r => setTimeout(r, 400))
      await recordFailedAttempt(`login:${normalEmail}`)
      await auditLog("login.failed", { meta: { email: normalEmail, ip, reason: "user_not_found" } })
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 })
    }

    const valid = await bcrypt.compare(passwordForCompare(password), user.passwordHash)
    if (!valid) {
      await new Promise(r => setTimeout(r, 400))
      const result = await recordFailedAttempt(`login:${normalEmail}`)
      await auditLog("login.failed", { userId: user.id, meta: { ip, reason: "wrong_password", attemptsLeft: result.attemptsLeft } })
      if (result.locked) {
        sendAdminNotification(
          `Security: Account Locked — ${normalEmail}`,
          `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:32px;color:#1a1a1a">
            <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:16px 20px;margin-bottom:24px">
              <h2 style="font-size:16px;font-weight:700;margin:0 0 4px;color:#dc2626">Security Alert: Account Locked</h2>
              <p style="font-size:13px;color:#b91c1c;margin:0">Account locked due to too many failed attempts</p>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:14px">
              <tr><td style="padding:8px 0;color:#555;width:100px">Email</td><td style="padding:8px 0;font-weight:600">${normalEmail}</td></tr>
              <tr><td style="padding:8px 0;color:#555">IP</td><td style="padding:8px 0">${ip}</td></tr>
              <tr><td style="padding:8px 0;color:#555">Duration</td><td style="padding:8px 0">15 minutes</td></tr>
              <tr><td style="padding:8px 0;color:#555">Time</td><td style="padding:8px 0">${new Date().toLocaleString("en-US", { timeZone: "UTC", timeZoneName: "short" })}</td></tr>
            </table>
          </div>`
        ).catch(() => {})
        return NextResponse.json({ error: "Too many failed attempts. Account locked for 15 minutes." }, { status: 429 })
      }
      return NextResponse.json({
        error: `Invalid email or password. ${result.attemptsLeft} attempt${result.attemptsLeft !== 1 ? "s" : ""} remaining.`
      }, { status: 401 })
    }

    if (!user.emailVerified) {
      return NextResponse.json({ error: "Please verify your email before signing in.", code: "EMAIL_NOT_VERIFIED" }, { status: 403 })
    }

    // Moderation gate — admin-suspended users cannot sign in even with a
    // valid password + verified email. This column is flipped only via
    // /admin/users/:id/suspend; support + customer flows cannot set it.
    if (user.isSuspended) {
      return NextResponse.json(
        { error: "This account has been suspended. Contact support for assistance.", code: "ACCOUNT_SUSPENDED" },
        { status: 403 },
      )
    }

    // Forced-reset gate — an admin ran "Force Password Reset" on this
    // account. The old password is deliberately still valid in bcrypt terms
    // (we never destroy the hash, so nothing is unrecoverable) but it must
    // not grant a session. Cleared by /api/auth/reset-password once the user
    // chooses a new one.
    if (user.mustResetPassword) {
      await auditLog("login.blocked", { userId: user.id, meta: { ip, reason: "must_reset_password" } })
      return NextResponse.json(
        {
          error: "A password reset is required on this account. Check your email for the reset link, or use “Forgot password” to request a new one.",
          code:  "PASSWORD_RESET_REQUIRED",
        },
        { status: 403 },
      )
    }

    await clearLockout(`login:${normalEmail}`)
    await auditLog("login.success", { userId: user.id, meta: { ip } })

    // Record the device; if it's new-and-not-the-first, fires the
    // "new device signed in" security email. Fire-and-forget so mail
    // latency doesn't slow the login response.
    noticeLoginAndMaybeNotify({
      userId:    user.id,
      email:     user.email,
      name:      user.name,
      ip,
      userAgent: req.headers.get("user-agent") ?? undefined,
      method:    "password",
    }).catch(() => {})

    const token = await createSessionCookie(user)
    const res = NextResponse.json({ ok: true })
    setSessionCookieOnResponse(res, token)
    return res
  } catch (err: any) {
    console.error("[auth/login]", err?.message)
    return NextResponse.json({ error: "Server error" }, { status: 500 })
  }
}
