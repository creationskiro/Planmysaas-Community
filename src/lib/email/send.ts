import { sendMail } from "./resend"
import { proMessageShell } from "@/emails/_shared"
import { welcomeEmail } from "@/emails/welcome"
import { passwordResetEmail } from "@/emails/password-reset"
import { setPasswordEmail } from "@/emails/set-password"
import { adminNewUserEmail } from "@/emails/admin-new-user"
import { firstResearchEmail } from "@/emails/first-research"
import { passwordChangedEmail } from "@/emails/password-changed"
import { newDeviceLoginEmail } from "@/emails/new-device-login"
import { loginNotificationEmail } from "@/emails/login-notification"

export async function sendWelcomeEmail(to: string, name: string) {
  await sendMail({ to, subject: "Welcome to Plan My SaaS — start with your idea", html: welcomeEmail(name) })
}

export async function sendFirstResearchEmail(
  to: string,
  opts: Parameters<typeof firstResearchEmail>[0],
) {
  await sendMail({
    to,
    category: "milestone-first-research",
    subject:  `Research done for ${opts.projectName} — next step inside`,
    html:     firstResearchEmail(opts),
  })
}

export async function sendPasswordChangedEmail(
  to: string,
  opts: Parameters<typeof passwordChangedEmail>[0],
) {
  await sendMail({
    to,
    subject: "Your Plan My SaaS password was changed",
    html: passwordChangedEmail(opts),
  })
}

export async function sendNewDeviceLoginEmail(
  to: string,
  opts: Parameters<typeof newDeviceLoginEmail>[0],
) {
  await sendMail({
    to,
    subject: "New device signed in to your Plan My SaaS account",
    html: newDeviceLoginEmail(opts),
  })
}

export async function sendLoginNotificationEmail(
  to: string,
  opts: Parameters<typeof loginNotificationEmail>[0],
) {
  await sendMail({
    to,
    // Plain and repeatable. It arrives often, so it should read the same every
    // time and never compete with the new-device alert for urgency.
    subject: "Sign-in to your Plan My SaaS account",
    html: loginNotificationEmail(opts),
  })
}

export async function sendPasswordResetEmail(
  to: string,
  name: string,
  resetUrl: string,
  expiryLabel: string = "24 hours",
) {
  await sendMail({
    to,
    subject:  "Reset your password — Plan My SaaS",
    category: "password-reset",
    html:     passwordResetEmail(name, resetUrl, expiryLabel),
  })
}

/** Google-created account (no password yet): link to choose one. Same
 *  token + /reset-password page as a reset. See lib/password-link.ts. */
export async function sendSetPasswordEmail(
  to: string,
  name: string,
  setUrl: string,
  expiryLabel: string = "24 hours",
) {
  return sendMail({
    to,
    subject:  "Set a password for your Plan My SaaS account",
    category: "password-reset",
    html:     setPasswordEmail(name, setUrl, expiryLabel),
  })
}

/** Internal ops alert on every completed signup. No-op without ADMIN_EMAIL. */
export async function sendAdminNewUserEmail(
  opts: Parameters<typeof adminNewUserEmail>[0],
) {
  const adminEmail = process.env.ADMIN_EMAIL
  if (!adminEmail) return
  await sendMail({
    to:       adminEmail,
    subject:  `New user registration — ${opts.userEmail}`,
    category: "admin-alert",
    html:     adminNewUserEmail(opts),
  })
}

export async function sendAdminNotification(subject: string, html: string) {
  const adminEmail = process.env.ADMIN_EMAIL
  if (!adminEmail) return
  // Callers pass an HTML fragment; it arrives in the same frame as every
  // other Plan My SaaS email (a whole document is sent as it is).
  await sendMail({
    to: adminEmail,
    subject,
    html: proMessageShell({
      title:       subject,
      body:        html,
      signOff:     false,
      legalFooter: "Internal alert for the Plan My SaaS team.",
    }),
  })
}

/**
 * Pre-renewal advance notice — fires from the daily cron exactly 3 days
 * before the next auto-charge. Subject reads as a service announcement,
 * not a marketing nudge, so users recognise it as system-generated.
 */
