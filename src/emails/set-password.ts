// ────────────────────────────────────────────────────────────────────────────
// Set a password — sent when someone whose account was created with Google
// (so it has no password) tries the email + password form, or asks for a
// reset link. Same token and /reset-password page as a reset; the copy says
// what actually happened instead of "you asked to reset your password".
// ────────────────────────────────────────────────────────────────────────────

import { proEmailShell } from "./_shared"

export function setPasswordEmail(
  name: string,
  setUrl: string,
  expiryLabel: string = "24 hours",
): string {
  const fullName = name?.trim() || "there"

  return proEmailShell({
    title:        "Set a password for your Plan My SaaS account",
    preheader:    `Your account signs in with Google. Set a password to sign in with your email too. The link expires in ${expiryLabel}.`,
    greetingName: fullName,

    leadHtml: `Someone tried to sign in to your Plan My SaaS account with an email and password. Your account was created with Google, so it does not have a password yet. You can keep using "Continue with Google", or set a password below to sign in with either.`,

    knowSection: {
      facts: [
        { label: "Account",        value: "Plan My SaaS" },
        { label: "Signs in with",  value: "Google" },
        { label: "Link",           value: `Expires in ${expiryLabel}` },
      ],
    },

    doSection: {
      bodyHtml: `<p style="margin:0 0 12px;">Select the button below to choose a password. Google sign-in keeps working either way, and both reach the same account and projects.</p>
                 <p style="margin:0;"><strong style="color:#1a1a1f;font-weight:600;">If this was not you</strong>, you can ignore this message. Nothing changes unless the link is used.</p>`,
      primaryCta: { label: "Set password", href: setUrl },
    },

    extraSection: {
      heading:  "If the button does not work",
      bodyHtml: `Copy and paste the following link into your browser address bar:<br/><span style="display:inline-block;margin-top:6px;font-family:'JetBrains Mono',ui-monospace,monospace;font-size:12px;color:#FF7A00;word-break:break-all;">${setUrl}</span>`,
    },

    legalFooter: `You are receiving this email because a password sign-in was attempted, or a password link was requested, for the Plan My SaaS account associated with this email address.`,
  })
}
