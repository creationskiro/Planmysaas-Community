// ────────────────────────────────────────────────────────────────────────────
// Email verification — sent immediately after signup and on "resend". Confirms
// the user owns the address before any further action is allowed.
//
// Until 2026-10-05 this template was only used by the admin preview: signup
// and resend-verification each sent their own unbranded inline HTML ("Verify
// Email →" on a bare white page), so every new user's first email from us
// looked unlike every other one.
//
// Tone: enterprise service announcement. Action-required notice with a
// single CTA and an explicit expiry window.
// ────────────────────────────────────────────────────────────────────────────

import { proEmailShell } from "./_shared"
import { SUPPORT_EMAIL } from "@/lib/edition"

export function verifyEmailTemplate(name: string, confirmUrl: string): string {
  const fullName = name?.trim() || "there"

  return proEmailShell({
    title:        "Confirm your email address for Plan My SaaS",
    preheader:    "Please confirm your email address to activate your Plan My SaaS account. The verification link expires in 24 hours.",
    greetingName: fullName,

    leadHtml: `Thank you for creating an account with Plan My SaaS. To complete the registration and activate your account, we need to confirm that this email address belongs to you.`,

    knowSection: {
      intro: "Please verify ownership of this email address by selecting the button below. This step is required before you can sign in or use any features of the platform.",
      facts: [
        { label: "Action required",   value: "Email address verification" },
        { label: "Verification link", value: "Expires in 24 hours" },
        { label: "If left unverified", value: "Account will not be activated" },
      ],
    },

    doSection: {
      bodyHtml: `<p style="margin:0 0 12px;">Select the button below to confirm your email address. After verification, you will be redirected to your workspace and may begin using Plan My SaaS.</p>
                 <p style="margin:0;">If you did not create an account with Plan My SaaS, please disregard this message. No further action is required — the account cannot be used until this address is confirmed.</p>`,
      primaryCta: { label: "Confirm email address", href: confirmUrl },
    },

    extraSection: {
      heading:  "If the button does not work",
      bodyHtml: `Copy and paste the following link into your browser address bar:<br/><span style="display:inline-block;margin-top:6px;font-family:'JetBrains Mono',ui-monospace,monospace;font-size:12px;color:#FF7A00;word-break:break-all;">${confirmUrl}</span>`,
    },

    legalFooter: `You are receiving this email because someone, possibly you, used this email address to create an account on Plan My SaaS. If this was not you, no further action is required. For assistance, please contact <a href="mailto:${SUPPORT_EMAIL}" style="color:#a8a8b0;text-decoration:underline;">${SUPPORT_EMAIL}</a>.`,
  })
}
