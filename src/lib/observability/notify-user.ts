// ────────────────────────────────────────────────────────────────────────────
// User-facing error notifications.
//
// Flow:
//   1. reportError captures an error with userId set → fires
//      sendAckEmailIfFirstHit() in the background. That writes/upserts an
//      ErrorUserNotification row (uniqueness on errorReportId × userId).
//      If ackEmailedAt is null we send the "we caught your error" email
//      and stamp the row. Subsequent retries by the same user no-op.
//   2. Admin marks the ErrorReport status="fixed" via /admin/errors →
//      sendFixedEmailToAffected() iterates ErrorUserNotification rows for
//      that error, sends the "we shipped a fix" email to each, stamps
//      fixedEmailedAt.
//
// Both functions never throw — observability MUST never block its caller.
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"
import { sendMail } from "@/lib/email/mailer"
import { errorAcknowledgedEmail } from "@/emails/error-acknowledged"
import { errorFixedEmail } from "@/emails/error-fixed"

const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

/**
 * Build a short customer-friendly reference id from the error's
 * fingerprint. Stable per error (same fingerprint → same ref) so an
 * "ack" email and a later "fixed" email share an identifier the user
 * can quote when replying.
 */
export function refIdForError(fingerprint: string): string {
  let out = ""
  for (let i = fingerprint.length - 6; i < fingerprint.length; i++) {
    const code = fingerprint.charCodeAt(i)
    out += REF_ALPHABET[code % REF_ALPHABET.length]
  }
  return `ER-${out}`
}

/**
 * Render a friendlier route label for the email. Strips query strings,
 * collapses dynamic segments, capitalises the leaf.
 *
 *   "/app/billing"            → "Billing"
 *   "/app/projects/abc/edit"  → "Project edit"
 *   "/api/v1/credits"         → "API credits"
 *   null                      → "your session"
 */
export function humaniseRoute(route: string | null | undefined): string {
  if (!route) return "your session"
  // Strip query + fragment
  const path = route.split(/[?#]/)[0]
  if (path === "/" || path === "") return "the home page"
  if (path.startsWith("/api")) {
    const tail = path.replace(/^\/api\/?/, "").replace(/\/[a-z0-9_-]{20,}/g, "/{id}")
    return tail ? `API ${tail.replace(/\//g, " · ").replace(/-/g, " ")}` : "an API endpoint"
  }
  if (path.startsWith("/app")) {
    const tail = path.replace(/^\/app\/?/, "")
    if (!tail) return "Dashboard"
    const cleaned = tail
      .split("/")
      .filter((s) => !/^[a-z0-9_-]{20,}$/.test(s)) // drop cuid-ish dynamic segments
      .join(" ")
      .replace(/-/g, " ")
    return capitalise(cleaned || "Dashboard")
  }
  return capitalise(path.replace(/^\//, "").replace(/-/g, " "))
}

function capitalise(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

/**
 * Background-friendly. Idempotent per (errorReportId, userId).
 * Sends "we caught your error" only on the FIRST hit; later retries
 * by the same user touch the row but skip the email.
 */
export async function sendAckEmailIfFirstHit(args: {
  errorReportId: string
  errorFingerprint: string
  userId: string
  route: string | null
  occurredAt: Date
}): Promise<{ sent: boolean; reason?: string }> {
  try {
    // Look up user — bail if no email or unverified or somehow missing.
    const user = await db.user.findUnique({
      where: { id: args.userId },
      select: { id: true, email: true, name: true, emailVerified: true },
    })
    if (!user || !user.email) return { sent: false, reason: "no_user_or_email" }
    if (!user.emailVerified) return { sent: false, reason: "email_unverified" }

    // Upsert: create the (errorReportId, userId) row if missing.
    const notification = await db.errorUserNotification.upsert({
      where: {
        errorReportId_userId: {
          errorReportId: args.errorReportId,
          userId: args.userId,
        },
      },
      update: {},
      create: {
        errorReportId: args.errorReportId,
        userId: args.userId,
        emailedTo: user.email,
      },
      select: { id: true, ackEmailedAt: true },
    })

    if (notification.ackEmailedAt) {
      return { sent: false, reason: "already_acked" }
    }

    const refId = refIdForError(args.errorFingerprint)
    const html = errorAcknowledgedEmail({
      fullName: user.name ?? "",
      routeLabel: humaniseRoute(args.route),
      refId,
      occurredAt: args.occurredAt.toLocaleString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }),
    })

    const sent = await sendMail({
      to: user.email,
      subject: `We saw the error you hit · ${refId}`,
      html,
      category: "error-acknowledged",
      userId: user.id,
    })

    if (sent.ok) {
      await db.errorUserNotification.update({
        where: { id: notification.id },
        data: { ackEmailedAt: new Date(), emailedTo: user.email },
      })
      return { sent: true }
    }
    return { sent: false, reason: "mailer_failed" }
  } catch (e) {
    console.error("[observability/notify-user] ack email failed:", (e as Error).message)
    return { sent: false, reason: "exception" }
  }
}

/**
 * Called when admin marks an error as "fixed". Sends the "we shipped a
 * fix" email to every user who got the prior ack but hasn't been notified
 * of the fix yet. Returns counts so the admin UI can confirm "Notified N
 * users".
 *
 * `fixNote` is the optional admin-supplied customer-facing message that
 * gets embedded in the email body.
 */
export async function sendFixedEmailToAffected(args: {
  errorReportId: string
  fixNote?: string
}): Promise<{ notified: number; skipped: number }> {
  let notified = 0
  let skipped = 0

  try {
    const error = await db.errorReport.findUnique({
      where: { id: args.errorReportId },
      select: { id: true, fingerprint: true, route: true },
    })
    if (!error) return { notified: 0, skipped: 0 }

    const refId = refIdForError(error.fingerprint)
    const routeLabel = humaniseRoute(error.route)

    const targets = await db.errorUserNotification.findMany({
      where: {
        errorReportId: args.errorReportId,
        ackEmailedAt: { not: null },
        fixedEmailedAt: null,
      },
      select: {
        id: true,
        userId: true,
        user: { select: { email: true, name: true, emailVerified: true } },
      },
    })

    for (const t of targets) {
      try {
        if (!t.user.email || !t.user.emailVerified) {
          skipped += 1
          continue
        }
        const html = errorFixedEmail({
          fullName: t.user.name ?? "",
          routeLabel,
          refId,
          fixNote: args.fixNote,
        })
        const sent = await sendMail({
          to: t.user.email,
          subject: `Issue resolved · ${refId}`,
          html,
          category: "error-fixed",
          userId: t.userId,
        })
        if (sent.ok) {
          await db.errorUserNotification.update({
            where: { id: t.id },
            data: { fixedEmailedAt: new Date(), emailedTo: t.user.email },
          })
          notified += 1
        } else {
          skipped += 1
        }
      } catch (e) {
        console.error(
          "[observability/notify-user] fixed email per-user failed:",
          (e as Error).message,
        )
        skipped += 1
      }
    }
  } catch (e) {
    console.error(
      "[observability/notify-user] sendFixedEmailToAffected failed:",
      (e as Error).message,
    )
  }

  return { notified, skipped }
}
