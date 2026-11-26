// ────────────────────────────────────────────────────────────────────────────
// Sign-in receipt — sent on EVERY successful sign-in, from any device.
//
// Deliberately not a security alert. The new-device email
// (./new-device-login.ts) is the alert: it fires rarely, it escalates, and it
// asks the reader to act. This one fires every time, so if it carried the same
// urgency the reader would learn to dismiss both — and the one that matters
// would be dismissed with it.
//
// So: no warning colour, no "secure your account immediately", no reset-password
// button competing for attention. Just what happened, when, and from where,
// with one quiet line for the rare case it was not them. A receipt, not a siren.
// ────────────────────────────────────────────────────────────────────────────

import { APP_URL, proEmailShell } from "./_shared"

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string))
}

export interface LoginNotificationOpts {
  name:         string
  ip?:          string
  userAgent?:   string
  /** Friendly label like "Chrome · Windows". */
  deviceLabel?: string
  loggedInAt:   Date
  method:       "password" | "google"
  /** True when this is also a device we have not seen before. Lets the reader
   *  connect this receipt to the separate security alert landing beside it,
   *  instead of wondering why two emails arrived at once. */
  isNewDevice?: boolean
}

export function loginNotificationEmail(opts: LoginNotificationOpts): string {
  const fullName = opts.name?.trim() || "there"
  const time = opts.loggedInAt.toLocaleString("en-US", {
    month: "long", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  })
  const methodLabel = opts.method === "google" ? "Google sign-in" : "Email and password"

  const facts: { label: string; value: string }[] = [
    { label: "Date and time",  value: time },
    { label: "Sign-in method", value: methodLabel },
  ]
  if (opts.deviceLabel) facts.push({ label: "Device", value: escapeHtml(opts.deviceLabel) })
  if (opts.ip)          facts.push({ label: "IP address", value: opts.ip })

  return proEmailShell({
    title:        "You signed in to Plan My SaaS",
    preheader:    `Sign-in on ${time}${opts.deviceLabel ? ` from ${opts.deviceLabel}` : ""}.`,
    greetingName: fullName,

    leadHtml: `This is a record of a sign-in to your Plan My SaaS account. We send one for every sign-in so you always have a trail of when your account was used.`,

    knowSection: {
      intro: "Details of this sign-in:",
      facts,
    },

    doSection: {
      bodyHtml: opts.isNewDevice
        ? `<p style="margin:0;">Nothing to do — this is a record, not a request. This sign-in was also from a device we had not seen before, so a separate security notice is on its way with the steps to take if it was not you.</p>`
        : `<p style="margin:0;">Nothing to do. If this was not you, change your password and sign out of other sessions from Account Settings → Security.</p>`,
      primaryCta: { label: "Account settings", href: `${APP_URL}/app/settings/security` },
    },

    // No "turn this off in settings" line: there is no per-user email
    // preference model, so offering one would be a promise the product cannot
    // keep. Add the line when the setting exists, not before.
    legalFooter: "You are receiving this because a sign-in occurred on your Plan My SaaS account. A record is sent for every sign-in so you always have a trail of when your account was used.",
  })
}
