/**
 * One place that issues a "choose a password" link (owner, 2026-10-14:
 * "google se login karne wala user jab email dale ... usko password set
 * karne ke liye mail bheje").
 *
 * Both a forgotten password and a Google-only account (no passwordHash) use
 * the same single-use resetToken (24h) and the same /reset-password page;
 * only the email differs, so a Google user isn't told they "asked to reset"
 * a password they never had.
 */

import crypto from "crypto"
import { db } from "@/lib/db"
import { sendPasswordResetEmail, sendSetPasswordEmail } from "@/lib/email/send"
import { rateLimit } from "@/lib/security"
import { safeName } from "@/lib/person-name"
import { APP_URL } from "@/lib/edition"

export const PASSWORD_LINK_EXPIRY_LABEL = "24 hours"
const PASSWORD_LINK_TTL_MS = 24 * 60 * 60_000

type LinkUser = { id: string; email: string; name: string | null; passwordHash: string | null }

export function appBaseUrl(): string {
  return APP_URL
}

/** Issue a fresh token and email it. "set" when the account has no password. */
export async function sendPasswordLink(user: LinkUser): Promise<{ kind: "set" | "reset"; delivered: boolean }> {
  const resetToken = crypto.randomBytes(32).toString("hex")
  await db.user.update({
    where: { id: user.id },
    data:  { resetToken, resetTokenExp: new Date(Date.now() + PASSWORD_LINK_TTL_MS) },
  })
  const url = `${appBaseUrl()}/reset-password?token=${resetToken}&userId=${user.id}`
  if (!user.passwordHash) {
    const sent = await sendSetPasswordEmail(user.email, safeName(user.name), url, PASSWORD_LINK_EXPIRY_LABEL)
    return { kind: "set", delivered: sent.ok }
  }
  await sendPasswordResetEmail(user.email, safeName(user.name), url, PASSWORD_LINK_EXPIRY_LABEL)
  return { kind: "reset", delivered: true }
}

/**
 * From the password sign-in form: at most one set-password mail per account
 * per 15 minutes, so the form can't be used to flood someone's inbox.
 *   sent   → a link went out now
 *   recent → one already went out in the last 15 minutes
 *   failed → the mail could not be sent (the user is pointed at Google or
 *            "Forgot password" instead of being told to check their inbox)
 */
export async function sendSetPasswordLinkFromLogin(user: LinkUser): Promise<"sent" | "recent" | "failed"> {
  const rl = await rateLimit(`set-pw-mail:${user.id}`, { limit: 1, windowMs: 15 * 60_000 })
  if (!rl.allowed) return "recent"
  try {
    const { delivered } = await sendPasswordLink(user)
    return delivered ? "sent" : "failed"
  } catch (e) {
    console.error("[password-link] set-password mail failed:", (e as Error)?.message)
    return "failed"
  }
}
