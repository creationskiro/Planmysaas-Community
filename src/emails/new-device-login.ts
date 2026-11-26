// ────────────────────────────────────────────────────────────────────────────
// New-device sign-in alert — fires when a successful sign-in originates
// from a device fingerprint (sha256 of IP + user agent) that we have not
// previously associated with this account.
//
// Tone: enterprise security notice. Informational by default; the user
// likely just used a new browser. The escalation path is one click for
// the rare case the sign-in was unauthorised.
// ────────────────────────────────────────────────────────────────────────────

import { APP_URL, proEmailShell } from "./_shared"
import { SUPPORT_EMAIL } from "@/lib/edition"

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string))
}

interface NewDeviceLoginOpts {
  name:        string
  ip?:         string
  userAgent?:  string
  /** Friendly label like "Chrome · Mumbai, IN" if we could derive it. */
  deviceLabel?: string
  loggedInAt:  Date
  /** "password" | "google" — sign-in method. */
  method: "password" | "google"
}

export function newDeviceLoginEmail(opts: NewDeviceLoginOpts): string {
  const fullName = opts.name?.trim() || "there"
  const time = opts.loggedInAt.toLocaleString("en-US", {
    month: "long", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  })
  const methodLabel = opts.method === "google"
    ? "Google sign-in"
    : "Email and password"

  const facts: { label: string; value: string }[] = [
    { label: "Date and time", value: time },
    { label: "Sign-in method", value: methodLabel },
  ]
  if (opts.deviceLabel) facts.push({ label: "Device", value: escapeHtml(opts.deviceLabel) })
  if (opts.ip)          facts.push({ label: "IP address", value: opts.ip })
  if (opts.userAgent && !opts.deviceLabel) {
    facts.push({ label: "User agent", value: escapeHtml(opts.userAgent) })
  }

  return proEmailShell({
    title:        "New sign-in to your Plan My SaaS account",
    preheader:    `A new device signed in to your Plan My SaaS account on ${time}. If this was not you, please secure your account immediately.`,
    greetingName: fullName,

    leadHtml: `We are writing to inform you that your Plan My SaaS account was signed in to from a device or location that we have not seen previously. We send this notification as a routine security measure to help you detect any unauthorised access.`,

    knowSection: {
      intro: "The following details apply to the new sign-in. If you recognise this activity, no action is required.",
      facts,
    },

    doSection: {
      bodyHtml: `<p style="margin:0 0 12px;"><strong style="color:#1a1a1f;font-weight:600;">If this was you</strong>, no action is required. The device has been added to your recognised devices list and you will not receive another notification for it.</p>
                 <p style="margin:0 0 12px;"><strong style="color:#1a1a1f;font-weight:600;">If this was not you</strong>, your account may have been accessed without your authorisation. Please take the following actions immediately:</p>
                 <ol style="margin:0;padding:0 0 0 18px;color:#48484f;line-height:1.7;">
                   <li>Reset your password using the link below.</li>
                   <li>Sign out from all active sessions from <strong style="color:#1a1a1f;">Account Settings → Security</strong>.</li>
                   <li>Contact our support team at <a href="mailto:${SUPPORT_EMAIL}" style="color:#FF7A00;text-decoration:none;font-weight:500;">${SUPPORT_EMAIL}</a> with the date, time, and IP address listed above.</li>
                 </ol>`,
      primaryCta:   { label: "Review account security", href: `${APP_URL}/app/settings/security` },
      secondaryCta: { label: "Reset password",          href: `${APP_URL}/forgot-password` },
    },

    legalFooter: "You are receiving this mandatory security notification because a new device signed in to your Plan My SaaS account. We send this notification once per new device to help you detect and respond to any unauthorised access.",
  })
}
