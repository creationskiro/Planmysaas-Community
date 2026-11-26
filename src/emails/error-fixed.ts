// ────────────────────────────────────────────────────────────────────────────
// Error fixed — sent when an admin marks an ErrorReport as `status="fixed"`.
// Goes to every user who hit it AND received the prior "we caught it"
// acknowledgement. Confirms the fix is live + invites them to retry.
//
// Optional `fixNote` lets the admin include a short customer-facing note
// (e.g. "Your subscription is now correctly recognised; please reload
// the billing page"). Kept generic when omitted.
// ────────────────────────────────────────────────────────────────────────────

import { proEmailShell, APP_URL } from "./_shared"

export interface ErrorFixedEmailOpts {
  fullName:    string
  routeLabel:  string
  refId:       string
  /** Customer-facing note from the admin marking the resolution.
   *  Plain text, escaped before render. Optional. */
  fixNote?:    string
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c] as string))
}

export function errorFixedEmail(opts: ErrorFixedEmailOpts): string {
  const fullName = opts.fullName?.trim() || "there"
  const noteHtml = opts.fixNote
    ? `<div style="background:#f5f5f7;border:1px solid #e5e5ea;border-radius:6px;padding:14px 16px;font-size:13.5px;color:#1a1a1f;line-height:1.7;margin-top:8px;">${escapeHtml(opts.fixNote).replace(/\n/g, "<br/>")}</div>`
    : ""

  return proEmailShell({
    title:        `Issue resolved · ${opts.refId}`,
    preheader:    `The error you encountered on ${opts.routeLabel} has been resolved. You can now retry the action that previously failed.`,
    greetingName: fullName,

    leadHtml: `We are writing to confirm that the issue you reported has been resolved. The error you encountered has been fixed in production, and you can now retry the action that previously failed.`,

    knowSection: {
      facts: [
        { label: "Where",     value: opts.routeLabel },
        { label: "Reference", value: opts.refId },
        { label: "Status",    value: "Resolved" },
      ],
    },

    ...(opts.fixNote
      ? {
          extraSection: {
            heading:  "Note from our team",
            bodyHtml: noteHtml,
          },
        }
      : {}),

    doSection: {
      bodyHtml: `<p style="margin:0;">Please return to the page where you encountered the error and retry the action. If you continue to experience issues, reply directly to this email referencing <strong>${opts.refId}</strong> and we will reopen the investigation.</p>`,
      primaryCta: { label: "Open dashboard", href: `${APP_URL}/app/dashboard` },
    },

    helpText: "",

    legalFooter: `This message was sent because you previously received an acknowledgement that we had captured an error during your session. Reference identifier ${opts.refId} corresponds to that prior notification.`,
  })
}
