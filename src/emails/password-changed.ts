// ────────────────────────────────────────────────────────────────────────────
// Password changed confirmation — fires after a successful password reset
// or an authenticated change from Settings.
//
// Tone: enterprise security notice. Confirms the action, lists the change
// details, and provides a clear escalation path if the change was not
// authorised by the account holder.
// ────────────────────────────────────────────────────────────────────────────

import { APP_URL, proEmailShell } from "./_shared"
import { SUPPORT_EMAIL } from "@/lib/edition"

interface PasswordChangedOpts {
  name:    string
  ip?:     string
  userAgent?: string
  /** "reset" (forgot-password flow) or "settings" (authenticated change) */
  method:  "reset" | "settings"
  changedAt: Date
}

export function passwordChangedEmail(opts: PasswordChangedOpts): string {
  const fullName = opts.name?.trim() || "there"
  const time = opts.changedAt.toLocaleString("en-US", {
    month: "long", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  })

  const methodLabel = opts.method === "reset"
    ? "Password reset (via the forgot-password flow)"
    : "Password change (from Account Settings)"

  const facts: { label: string; value: string }[] = [
    { label: "Change type", value: methodLabel },
    { label: "Date and time", value: time },
  ]
  if (opts.ip)        facts.push({ label: "IP address", value: opts.ip })
  if (opts.userAgent) facts.push({ label: "Device",     value: opts.userAgent })

  return proEmailShell({
    title:        "Your Plan My SaaS account password has been changed",
    preheader:    `Your account password was changed on ${time}. If this was not you, please contact support immediately.`,
    greetingName: fullName,

    leadHtml: `We are writing to confirm that the password for your Plan My SaaS account has been changed successfully. The new password is now active and will be required for any future sign-in attempts.`,

    knowSection: { facts },

    doSection: {
      bodyHtml: `<p style="margin:0 0 12px;"><strong style="color:#1a1a1f;font-weight:600;">If you authorised this change, no further action is required.</strong> Your account is secure and the new password is in effect.</p>
                 <p style="margin:0 0 12px;"><strong style="color:#1a1a1f;font-weight:600;">If you did not authorise this change</strong>, your account may have been compromised. Please take the following actions immediately:</p>
                 <ol style="margin:0;padding:0 0 0 18px;color:#48484f;line-height:1.7;">
                   <li>Use the <strong style="color:#1a1a1f;">Forgot Password</strong> flow to set a new password right away.</li>
                   <li>Sign out from all active sessions from <strong style="color:#1a1a1f;">Account Settings → Security</strong>.</li>
                   <li>Contact our support team at <a href="mailto:${SUPPORT_EMAIL}" style="color:#FF7A00;text-decoration:none;font-weight:500;">${SUPPORT_EMAIL}</a> with this email reference.</li>
                 </ol>`,
      primaryCta:   { label: "Review account security", href: `${APP_URL}/app/settings/security` },
      secondaryCta: { label: "Reset password",          href: `${APP_URL}/forgot-password` },
    },

    legalFooter: "You are receiving this mandatory security notification because the password on your Plan My SaaS account was changed. We send this confirmation for every password change so you are alerted to any unauthorised activity on your account.",
  })
}
