// ────────────────────────────────────────────────────────────────────────────
// Admin new-user alert — internal operations email sent to the admin/ops
// inbox when someone completes signup.
//
// Sibling of admin-subscription-alert.ts and built the same way: generic
// "team" greeting for a shared inbox, facts table, admin-dashboard CTAs, no
// customer-facing "We're here to help" block.
//
// Previously the signup route hand-wrote its own HTML inline — a blue
// callout box and a bare table on a white page — so the one email the
// founder sees most often looked nothing like the rest of the system.
// ────────────────────────────────────────────────────────────────────────────

import { APP_URL, proEmailShell, formatLongDate } from "./_shared"

export function adminNewUserEmail(opts: {
  userEmail: string
  userName?: string | null
  userId?:   string
  /** Best-effort geo lookup, e.g. "Pune, India". */
  location?: string
  ip?:       string
  /** How the account was created. */
  method?:   "password" | "google"
  /** True when a verification email was dispatched to the user. */
  verificationSent?: boolean
  at?:       Date
}): string {
  const at = opts.at ?? new Date()

  const facts: { label: string; value: string }[] = [
    { label: "Event", value: "New user registration" },
    { label: "User",  value: opts.userName ? `${opts.userName} (${opts.userEmail})` : opts.userEmail },
  ]
  if (opts.method)   facts.push({ label: "Sign-up method", value: opts.method === "google" ? "Google" : "Email and password" })
  if (opts.location) facts.push({ label: "Location",       value: opts.location })
  if (opts.ip)       facts.push({ label: "IP address",     value: opts.ip })
  facts.push({ label: "Email verification", value: opts.verificationSent ? "Verification email sent" : "Not required" })
  facts.push({ label: "Registered at",      value: formatLongDate(at) })

  return proEmailShell({
    title:        `[Admin] New user registration · ${opts.userEmail}`,
    preheader:    `New user registration · ${opts.userEmail}${opts.location ? ` · ${opts.location}` : ""}`,
    greetingName: "team",

    leadHtml: `A new user has completed registration on the platform. Their workspace has been created.`,

    knowSection: { facts },

    doSection: {
      bodyHtml: `<p style="margin:0;">No action is required. To stop new registrations, set ALLOW_SIGNUPS=false on the server and restart.</p>`,
      primaryCta: { label: "Open the app", href: `${APP_URL}/app/dashboard` },
    },

    helpText: "",  // internal alert — skip the customer-facing support card

    legalFooter: `Internal operations alert dispatched on ${formatLongDate(at)}. This notification is delivered to the admin inbox for every completed user registration.`,
  })
}
