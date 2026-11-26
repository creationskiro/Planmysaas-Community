// ────────────────────────────────────────────────────────────────────────────
// Error acknowledged — sent automatically the FIRST time we capture an
// error a specific user encountered. Tells them we saw it, the team is
// looking, and we'll email back when it's fixed. Same enterprise tone
// as contact-reply / billing emails (proEmailShell).
//
// One per (user, error fingerprint) pair — gated by the
// ErrorUserNotification.ackEmailedAt timestamp upstream so a user
// retrying 14 times doesn't get 14 emails.
// ────────────────────────────────────────────────────────────────────────────

import { proEmailShell, APP_URL } from "./_shared"

export interface ErrorAcknowledgedEmailOpts {
  fullName:    string
  /** Where the user hit the error, e.g. "/app/billing" or "Billing page". */
  routeLabel:  string
  /** Short fingerprint or display id — surfaces in support replies so we
   *  can correlate the user's email with our internal tracking. */
  refId:       string
  /** Approx time the user hit the error (ISO-friendly readable string). */
  occurredAt:  string
}

export function errorAcknowledgedEmail(opts: ErrorAcknowledgedEmailOpts): string {
  const fullName = opts.fullName?.trim() || "there"

  return proEmailShell({
    title:        `We saw the error you hit · ${opts.refId}`,
    preheader:    `Our team has been notified about the issue you encountered on ${opts.routeLabel}. We'll email back when it's fixed.`,
    greetingName: fullName,

    leadHtml: `Thank you for using Plan My SaaS. We are writing to let you know that the error you encountered has been received by our engineering team and is under investigation. You did not need to do anything to alert us — our system captured the issue automatically.`,

    knowSection: {
      facts: [
        { label: "Where",      value: opts.routeLabel },
        { label: "When",       value: opts.occurredAt },
        { label: "Reference",  value: opts.refId },
        { label: "Status",     value: "Under investigation" },
      ],
    },

    doSection: {
      bodyHtml: `<p style="margin:0;">No action is required from your side. We will send a follow-up email to this address as soon as the issue has been resolved, with confirmation that you can retry the action that failed.</p>`,
      primaryCta: { label: "Open dashboard", href: `${APP_URL}/app/dashboard` },
    },

    helpText: `If you need to reach the team about this issue specifically, reply directly to this email and reference identifier <strong>${opts.refId}</strong> will be associated with your message automatically.`,

    legalFooter: `This message was sent because our system captured a server-side error during your session. The reference identifier ${opts.refId} is used internally to correlate your report with our engineering team's tracking.`,
  })
}
