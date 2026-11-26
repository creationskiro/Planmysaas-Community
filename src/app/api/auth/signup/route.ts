import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import crypto from "crypto"
import { db } from "@/lib/db"

import { sendMail } from "@/lib/email/mailer"
import { verifyEmailTemplate } from "@/emails/verify-email"
import { signupsOpen } from "@/lib/edition"
import { rateLimit, getClientIP, isValidEmail, validateEmailDeep, auditLog } from "@/lib/security"
import { sendAdminNewUserEmail } from "@/lib/email/send"
import { deriveDefaultWorkspaceName } from "@/lib/workspaces/default-name"
import { passwordPolicyError } from "@/lib/password-policy"
import { nameError, safeName } from "@/lib/person-name"

export async function POST(req: NextRequest) {
  const ip = getClientIP(req)

  const { isIpBlocked } = await import("@/lib/ip-block")
  if (await isIpBlocked(ip)) {
    return NextResponse.json({ error: "Access denied. Your IP address has been blocked.", code: "IP_BLOCKED" }, { status: 403 })
  }

  // Community Edition: the operator can close signups once their team is in.
  if (!signupsOpen()) {
    return NextResponse.json({ error: "Sign-ups are closed on this install. Ask its administrator for an account.", code: "SIGNUPS_CLOSED" }, { status: 403 })
  }

  // Rate limit: 5 signups per IP per hour
  const rl = await rateLimit(`signup:${ip}`, { limit: 5, windowMs: 60 * 60_000 })
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many signup attempts. Please try again later." }, { status: 429 })
  }

  try {
    const { email, password, name } = await req.json()
    if (!email || !password) return NextResponse.json({ error: "Email and password required" }, { status: 400 })
    const emailError = validateEmailDeep(email)
    if (emailError) return NextResponse.json({ error: emailError }, { status: 400 })
    const badName = nameError(name, "Full name")
    if (badName) return NextResponse.json({ error: badName }, { status: 400 })
    const policy = passwordPolicyError(password)
    if (policy) return NextResponse.json({ error: policy }, { status: 400 })

    const existing = await db.user.findUnique({ where: { email: email.toLowerCase().trim() } })

    let user;
    const passwordHash = await bcrypt.hash(password, 12)
    const verifyToken = crypto.randomBytes(32).toString("hex")
    // 24h window advertised in the welcome email — enforce it in code too.
    // Prior to this column, tokens never expired; a leaked email from
    // months ago could still activate the account.
    const verifyTokenExp = new Date(Date.now() + 24 * 60 * 60_000)

    if (existing) {
      if (existing.emailVerified) {
        // 2026-06-02 timing-attack mitigation. The "account already exists"
        // path used to return ~50ms after the DB lookup, while the
        // "new account" path takes 400-800ms (bcrypt + transaction + email
        // dispatch). An attacker could time-probe with random passwords
        // against an email list and learn — without any login attempt —
        // which addresses are registered and verified.
        //
        // The 400ms delay matches the pattern at /api/auth/login (where
        // wrong-password + user-not-found both await the same 400ms before
        // returning) so the timing channel is closed end-to-end.
        await new Promise(r => setTimeout(r, 400))
        // A Google-created account has no password: point at Google (or a
        // password link) instead of a sign-in form that can't work for it.
        if (!existing.passwordHash && existing.googleId) {
          return NextResponse.json(
            { error: "This email already has an account that signs in with Google. Use “Continue with Google”, or sign in with this email and we'll send you a link to set a password.", code: "GOOGLE_ACCOUNT" },
            { status: 409 },
          )
        }
        return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 })
      } else {
        user = await db.user.update({
          where: { id: existing.id },
          data: { verifyToken, verifyTokenExp, passwordHash, name: name?.trim() || existing.name }
        })
      }
    } else {
      // ATOMIC — create user + workspace + membership + signup-bonus ledger
      // entry in a single transaction. Prior code did four sequential writes
      // with `.catch(() => null/{})` swallows; a failure between them could
      // leave an orphan user with no workspace (= unrecoverable login) or a
      // workspace without the matching ledger row (= corrupted credit audit
      // trail). All four succeed together or all four roll back.
      const slug = `${(name ?? email).toLowerCase().replace(/[^a-z0-9]/g, "-").slice(0, 20)}-${Date.now().toString(36)}`
      user = await db.$transaction(async tx => {
        const u = await tx.user.create({
          data: {
            email: email.toLowerCase().trim(),
            name: name?.trim() || null,
            passwordHash,
            verifyToken,
            verifyTokenExp,
            emailVerified: false,
            // 2026-06-03 — onboarding wizard retired. Every new user is
            // born with onboardingDone=true so the proxy gate (and any
            // future page-level check) just lets them through to the
            // dashboard. Defaults that the wizard used to capture
            // (displayName, workspaceName, workspaceType) are derived
            // from the signup form / Google profile / email here.
            onboardingDone: true,
          },
        })

        const ws = await tx.workspace.create({
          data: {
            // Derive a friendlier default than "My Workspace". Email is
            // now passed too so a no-name signup gets "Alex's Workspace"
            // from "alex@acme.com" instead of the bland "My Workspace".
            // Users can rename in Settings → Workspace.
            name: deriveDefaultWorkspaceName({ name, email }),
            slug,
            ownerId: u.id,
          },
        })

        // WorkspaceMember row so /app/team listings and role checks work
        // from signup onward. Without this, solo founders still technically
        // "own" the workspace but queries that join through WorkspaceMember
        // come up empty until they manually add themselves.
        await tx.workspaceMember.create({
          data: { workspaceId: ws.id, userId: u.id, role: "owner" },
        })

        return u
      })
    }

  // Send verification email
    const appUrl = process.env.APP_URL ?? "http://localhost:3000"
    const verifyUrl = `${appUrl}/api/auth/verify-email?token=${verifyToken}&userId=${user.id}`
    await sendMail({
      to: email,
      subject: "Confirm your email address for Plan My SaaS",
      category: "verification",
      userId: user.id,
      html: verifyEmailTemplate(safeName(user.name), verifyUrl),
    }).catch((e: any) => console.error("[signup] email send failed:", e?.message))

    await auditLog("signup.success", { userId: user.id, meta: { ip } })

    let locationStr = "Unknown"
    try {
      if (ip && ip !== "127.0.0.1" && ip !== "::1") {
        const geoInfo = await fetch(`http://ip-api.com/json/${ip}?fields=status,country,city`).then(r => r.json())
        if (geoInfo.status === "success") {
          locationStr = `${geoInfo.city}, ${geoInfo.country}`
        }
      } else {
        locationStr = "Localhost"
      }
    } catch {
      // ignore
    }

    // Uses the shared admin-alert template (same shell as the subscription
    // alerts) instead of the inline blue-callout markup that used to live
    // here, so every message arriving in the admin inbox reads as one system.
    sendAdminNewUserEmail({
      userEmail:        user.email,
      userName:         user.name,
      userId:           user.id,
      ip,
      location:         locationStr,
      method:           "password",
      verificationSent: true,
    }).catch(() => {})
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error("[auth/signup]", err?.message, err?.code)
    return NextResponse.json({ error: "Server error. Please try again." }, { status: 500 })
  }
}
