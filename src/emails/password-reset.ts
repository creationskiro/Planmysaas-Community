// ────────────────────────────────────────────────────────────────────────────
// Password reset — fires when a user requests a forgot-password link.
//
// Tone: enterprise security notice. Action-required notice with a clear
// expiry window and a "wasn't me" path. No CTA emoji or urgency language.
//
// For the ADMIN-INITIATED variant (an operator forcing a reset, which signs
// the user out and locks the account) use admin-forced-password-reset.ts —
// the "you may safely disregard this" copy below is false in that case.
// ────────────────────────────────────────────────────────────────────────────

import { proEmailShell } from "./_shared"

/**
 * `expiryLabel` describes how long the link stays valid, e.g. "24 hours".
 *
 * It used to be hard-coded as "1 hour" in three places in this template
 * while /api/auth/forgot-password actually issued a 24-hour token, so the
 * email told every recipient the wrong deadline. Passing it in keeps the
 * copy tied to the value the route really used.
 */
export function passwordResetEmail(
  name: string,
  resetUrl: string,
  expiryLabel: string = "24 hours",
): string {
  const fullName = name?.trim() || "there"

  return proEmailShell({
    title:        "Password reset request for your Plan My SaaS account",
    preheader:    `A password reset link has been generated for your Plan My SaaS account. The link expires in ${expiryLabel}.`,
    greetingName: fullName,

    leadHtml: `We received a request to reset the password for the Plan My SaaS account associated with this email address. If you initiated this request, you may complete the reset by selecting the button below.`,

    knowSection: {
      facts: [
        { label: "Action requested", value: "Password reset" },
        { label: "Reset link",       value: `Expires in ${expiryLabel}` },
        { label: "Account",          value: "Plan My SaaS" },
      ],
    },

    doSection: {
      bodyHtml: `<p style="margin:0 0 12px;">If you requested this reset, please select the button below to choose a new password. The link is single-use and will expire in ${expiryLabel}.</p>
                 <p style="margin:0;"><strong style="color:#1a1a1f;font-weight:600;">If you did not request this reset</strong>, you may safely disregard this message. Your password will remain unchanged. We recommend reviewing your account activity if you receive unexpected reset requests.</p>`,
      primaryCta: { label: "Reset password", href: resetUrl },
    },

    extraSection: {
      heading:  "If the button does not work",
      bodyHtml: `Copy and paste the following link into your browser address bar:<br/><span style="display:inline-block;margin-top:6px;font-family:'JetBrains Mono',ui-monospace,monospace;font-size:12px;color:#FF7A00;word-break:break-all;">${resetUrl}</span>`,
    },

    legalFooter: `You are receiving this email because a password reset was requested for the Plan My SaaS account associated with this email address. If you did not make this request, no action is required.`,
  })
}
