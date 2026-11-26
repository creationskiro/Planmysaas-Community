import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { getSessionPayload, clearSessionCookie } from "@/lib/jwt"
import { db } from "@/lib/db"
import { auditLog, auditSignalFromRequest, rateLimit } from "@/lib/security"
import { tombstoneEmailFor, TOMBSTONE_NAME, isTombstoned } from "@/lib/admin/user-tombstone"
import { passwordForCompare } from "@/lib/password-policy"

/**
 * POST /api/auth/delete-account
 * 
 * Soft-deletes user account immediately from user view while retaining the
 * record in the database for a 30-day retention window before permanent purge.
 * 
 * On Delete:
 * 1. Immediate lockout: tokenVersion incremented (invalidating all JWTs) and isSuspended=true.
 * 2. Active sessions revoked and auth cookies cleared.
 * 3. Owned workspaces marked deletedAt=now() (invisible to app shell/queries).
 * 4. Active subscriptions cancelled so no further billing occurs.
 * 5. PII anonymised and credentials stripped.
 * 6. Deletion timestamp stamped on dormantArchivedAt=now().
 * 7. Purged permanently from DB after 30 days via /api/cron/purge-soft-deleted.
 */
export async function POST(req: NextRequest) {
  try {
    const payload = await getSessionPayload()
    if (!payload?.sub) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    // security audit 2026-10-14: an admin impersonating a user must never be
    // able to destroy that user's account, and the password prompt is the only
    // other barrier - so brute-force attempts are rate limited per user.
    if (payload.imp) {
      return NextResponse.json({ error: "Account deletion is not allowed during impersonation." }, { status: 403 })
    }
    const rl = await rateLimit(`delete-account:${payload.sub}`, { limit: 5, windowMs: 15 * 60_000 })
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 })
    }

    const body = await req.json().catch(() => ({}))
    const { password, confirmEmail } = body

    const user = await db.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, passwordHash: true, name: true, isSuspended: true },
    })

    if (!user) {
      return NextResponse.json({ error: "User account not found" }, { status: 404 })
    }

    if (isTombstoned(user) || user.isSuspended) {
      return NextResponse.json(
        { error: "This account has already been scheduled for deletion." },
        { status: 409 }
      )
    }

    // 1. Password verification if password exists
    if (user.passwordHash) {
      if (!password || typeof password !== "string") {
        return NextResponse.json(
          { error: "Current password is required to delete your account" },
          { status: 400 }
        )
      }
      const isValid = await bcrypt.compare(passwordForCompare(password), user.passwordHash)
      if (!isValid) {
        return NextResponse.json(
          { error: "Incorrect password. Please verify your password to proceed." },
          { status: 403 }
        )
      }
    } else {
      // OAuth-only account (e.g. Google) requires email confirmation string
      if (!confirmEmail || String(confirmEmail).trim().toLowerCase() !== user.email.toLowerCase()) {
        return NextResponse.json(
          { error: `Please type your email (${user.email}) to confirm account deletion` },
          { status: 400 }
        )
      }
    }

    // 2. Audit log with original user snapshot before anonymisation
    const { ipAddress, userAgent } = auditSignalFromRequest(req)
    await auditLog("account.deleted", {
      userId: user.id,
      ipAddress,
      userAgent,
      meta: {
        email: user.email,
        name: user.name,
        action: "soft_delete",
        retentionDays: 30,
      },
    }).catch(() => {})

    // 3. Cancel active subscriptions and soft-delete owned workspaces
    const ownedWorkspaces = await db.workspace.findMany({
      where: { ownerId: user.id },
      select: { id: true },
    })

    const now = new Date()

    for (const ws of ownedWorkspaces) {
      await db.subscription.updateMany({
        where: { workspaceId: ws.id, status: "active" },
        data: { status: "cancelled" },
      }).catch(() => {})

      // Workspace is in SOFT_DELETE_MODELS, update deletedAt to soft-delete
      await db.workspace.update({
        where: { id: ws.id },
        data: { deletedAt: now },
      }).catch(() => {})
    }

    // 4. Soft-delete User record: anonymise PII, stamp deletion time, lock account
    const tombstoneEmail = tombstoneEmailFor(user.id)
    await db.user.update({
      where: { id: user.id },
      data: {
        isSuspended: true,
        dormantArchivedAt: now,
        email: tombstoneEmail,
        name: TOMBSTONE_NAME,
        googleId: null,
        avatarUrl: null,
        passwordHash: null,
        verifyToken: null,
        verifyTokenExp: null,
        resetToken: null,
        resetTokenExp: null,
        tokenVersion: { increment: 1 },
      },
    })

    // 5. Revoke active sessions and api keys
    await db.session.deleteMany({ where: { userId: user.id } }).catch(() => {})
    await db.apiKey.deleteMany({ where: { userId: user.id } }).catch(() => {})

    // 6. Clear auth session cookies and return success
    const res = NextResponse.json({
      ok: true,
      message: "Account has been deleted and access revoked. Permanent removal in 30 days.",
    })
    clearSessionCookie(res)
    return res
  } catch (err: any) {
    console.error("[POST /api/auth/delete-account]", err)
    return NextResponse.json(
      { error: err?.message || "Failed to delete account. Please try again." },
      { status: 500 }
    )
  }
}
