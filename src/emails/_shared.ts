import { APP_NAME, APP_URL, SUPPORT_EMAIL } from "@/lib/edition"
// ────────────────────────────────────────────────────────────────────────────
// Shared building blocks for every transactional email. Keeps visual style
// (accent bar, brand row, footer, CTA, info card) identical across welcome,
// credits-low, credits-reset, payment-failed, credits-zero, canceled, and
// win-back flows — so the whole lifecycle feels like one product, not five.
// ────────────────────────────────────────────────────────────────────────────

export { APP_URL }

export interface EmailShellOpts {
  title:       string         // <title> + preheader base
  preheader:   string         // hidden inbox preview line
  heroLabel?:  string         // small uppercase kicker above H1 (e.g. "NEW CYCLE")
  heroLabelColor?: string
  heroHeading: string
  heroBody:    string         // HTML-safe paragraph body after the heading
  ctaLabel:    string
  ctaHref:     string
  /** Optional secondary "ghost" CTA shown to the right on desktop mail */
  secondaryCta?: { label: string; href: string }
  /** HTML for sections that go below the hero card */
  bodyExtra?:  string
  /** Footer line above the copyright ("You're getting this because …") */
  footerReason: string
}

export function emailShell(opts: EmailShellOpts): string {
  const year = new Date().getFullYear()
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${opts.title}</title>
</head>
<body style="margin:0;padding:0;background-color:#0a0a0f;font-family:'Inter Tight','Inter',system-ui,-apple-system,Segoe UI,sans-serif;-webkit-font-smoothing:antialiased;">

  <!-- Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#0a0a0f;">
    ${opts.preheader}
  </div>

  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background-color:#0a0a0f;padding:48px 16px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:600px;">

          <!-- Brand row -->
          <tr>
            <td align="left" style="padding:0 4px 28px;">
              <table cellpadding="0" cellspacing="0" role="presentation">
                <tr>
                  <td style="vertical-align:middle;padding-right:10px;">
                    <img src="${APP_URL}/icon-192x192.png" width="30" height="30" alt="Plan My SaaS"
                      style="display:block;border-radius:8px;border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic;" />
                  </td>
                  <td style="vertical-align:middle;">
                    <span style="font-size:15px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">Plan My SaaS</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero card -->
          <tr>
            <td style="background-color:#111118;border:1px solid #1f1f2a;border-radius:16px;padding:40px 36px 36px;">
              <div style="width:42px;height:4px;background-color:#FF7A00;border-radius:2px;margin:0 0 20px;"></div>

              ${opts.heroLabel ? `<div style="font-size:10px;font-weight:700;color:${opts.heroLabelColor ?? "#FF7A00"};letter-spacing:0.14em;text-transform:uppercase;margin-bottom:10px;">${opts.heroLabel}</div>` : ""}

              <h1 style="margin:0 0 10px;font-size:26px;font-weight:700;color:#ffffff;letter-spacing:-0.025em;line-height:1.2;">
                ${opts.heroHeading}
              </h1>
              <div style="margin:0 0 28px;font-size:15px;color:#a1a1b3;line-height:1.65;">
                ${opts.heroBody}
              </div>

              <a href="${opts.ctaHref}"
                style="display:inline-block;padding:13px 26px;background:linear-gradient(135deg,#FF7A00,#E86E00);color:#ffffff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:700;letter-spacing:-0.005em;box-shadow:0 4px 16px rgba(255,122,0,0.28);">
                ${opts.ctaLabel} →
              </a>

              ${opts.secondaryCta ? `
              <a href="${opts.secondaryCta.href}"
                style="display:inline-block;padding:13px 22px;margin-left:8px;color:#a1a1b3;text-decoration:none;font-size:13px;font-weight:600;">
                ${opts.secondaryCta.label}
              </a>` : ""}
            </td>
          </tr>

          ${opts.bodyExtra ? `<tr><td style="height:24px;line-height:24px;font-size:1px;">&nbsp;</td></tr>${opts.bodyExtra}` : ""}

          <!-- Spacer -->
          <tr><td style="height:28px;line-height:28px;font-size:1px;">&nbsp;</td></tr>

          <!-- Secondary links -->
          <tr>
            <td align="center" style="padding:0 4px;">
              <a href="${APP_URL}/app/billing" style="color:#a1a1b3;text-decoration:none;font-size:13px;font-weight:500;margin:0 12px;">Billing</a>
              <span style="color:#2a2a38;">·</span>
              <a href="${APP_URL}/pricing" style="color:#a1a1b3;text-decoration:none;font-size:13px;font-weight:500;margin:0 12px;">Plans</a>
              <span style="color:#2a2a38;">·</span>
              <a href="mailto:${SUPPORT_EMAIL}" style="color:#a1a1b3;text-decoration:none;font-size:13px;font-weight:500;margin:0 12px;">Support</a>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding:32px 4px 0;">
              <p style="margin:0;font-size:11px;color:#4a4a5a;line-height:1.7;">
                ${opts.footerReason}<br/>
                &copy; ${year} ${APP_NAME} · <a href="${APP_URL}" style="color:#6b6b7a;text-decoration:none;">${APP_URL.replace(/^https?:\/\//, "")}</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>

</body>
</html>`
}

/** Stat card — used in multiple emails to show balance, cost, etc. */
export function statCard(label: string, value: string, accent: string = "#FF7A00"): string {
  return `
  <tr>
    <td style="background-color:#1a1a24;border:1px solid #2a2a38;border-radius:12px;padding:18px 20px;">
      <div style="font-size:10px;font-weight:700;color:${accent};letter-spacing:0.12em;text-transform:uppercase;margin-bottom:6px;">${label}</div>
      <div style="font-size:26px;font-weight:800;color:#ffffff;letter-spacing:-0.03em;line-height:1;">${value}</div>
    </td>
  </tr>`
}

/** A labeled, bordered info row used in "what will happen" lists. */
export function infoCard(title: string, bodyHtml: string, accent: string = "#FF7A00"): string {
  return `
  <tr>
    <td>
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background-color:#111118;border:1px solid #1f1f2a;border-radius:14px;">
        <tr>
          <td style="padding:18px 22px;">
            <div style="font-size:11px;font-weight:700;color:${accent};letter-spacing:0.12em;text-transform:uppercase;margin-bottom:8px;">${title}</div>
            <div style="font-size:13px;color:#c9c9d6;line-height:1.7;">${bodyHtml}</div>
          </td>
        </tr>
      </table>
    </td>
  </tr>`
}

export function sectionHeader(label: string): string {
  return `
  <tr>
    <td style="padding:0 4px 14px;">
      <div style="font-size:11px;font-weight:700;color:#6b6b7a;letter-spacing:0.14em;text-transform:uppercase;">${label}</div>
    </td>
  </tr>`
}

export function formatDate(d?: Date | null): string {
  if (!d) return "—"
  return new Date(d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
}

// ────────────────────────────────────────────────────────────────────────────
// proEmailShell — professional service-announcement layout used by every
// account, billing, security, and support email.
//
// Tone is patterned on enterprise notifications (Google Cloud, AWS, Stripe):
//   - Light theme (white card on light grey body) so the email reads as a
//     formal notice, not a marketing blast
//   - "Hello {Full Name}," salutation with no exclamation marks
//   - Optional duplicate-disclaimer italic line, for cron-fired notices
//   - Factual sections: lead → "What you need to know" facts table →
//     "What you need to do" actions → "We're here to help" → sign-off →
//     mandatory service announcement legal line
//   - Single transparent outline CTA per section (no orange-fill buttons,
//     no shadow glow) so the email visually matches the dashboard's
//     premium pill-button language
//
// Use the older `emailShell` (dark theme) for marketing/lifecycle emails
// that benefit from celebration; use this for everything transactional.
// ────────────────────────────────────────────────────────────────────────────

export interface ProFact {
  label: string
  /** Plain text. Escaped by proEmailShell (already-escaped entities are kept). */
  value: string
  /** Trusted HTML (hard-coded markup only, never user data). Used instead of `value` when set. */
  valueHtml?: string
}

// Security audit 2026-10-14: escape without double-escaping values that callers
// already ran through escapeHtml (e.g. "&amp;", "&#39;").
function escapeFactText(s: string): string {
  return s.replace(/&(?!(?:amp|lt|gt|quot|#39);)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")
}

export interface ProActionSection {
  bodyHtml:      string
  primaryCta?:   { label: string; href: string }
  secondaryCta?: { label: string; href: string }
}

export interface ProEmailShellOpts {
  /** Document <title> + fallback preheader. */
  title:          string
  /** Hidden inbox preview line — keep under ~120 chars. */
  preheader:      string
  /** Full name used in the salutation: "Hello {greetingName},". */
  greetingName:   string
  /** When true, renders the italic "You may have previously received…"
   *  duplicate-warning line. Set on cron-fired notices (pre-renewal,
   *  reminders) where the cron may run twice in dev/test. */
  showDuplicateDisclaimer?: boolean
  /** First paragraph after the greeting — typically "We are writing to let
   *  you know that …". HTML allowed for <strong>, <em>, etc. */
  leadHtml:       string
  /** Optional sections right after the lead, before the facts — for emails
   *  that explain something first (the welcome email's "why"). */
  introSections?: { heading: string; bodyHtml: string }[]
  /** Optional facts section. Renders the "What you need to know" heading
   *  (or `heading`), an optional intro paragraph, and a 2-column table. */
  knowSection?: {
    heading?:  string
    intro?:    string
    facts:     ProFact[]
  }
  /** Optional actions section. Renders the "What you need to do" heading
   *  and supports up to two CTA pills. */
  doSection?:     ProActionSection
  /** Optional additional section before "We're here to help" — used for
   *  emails that need an extra block (e.g. credits-zero recovery, winback
   *  next steps). */
  extraSection?: { heading: string; bodyHtml: string }
  /** Heading for the actions section; defaults to "What you need to do". */
  doHeading?:     string
  /** Override the default "We're here to help" support paragraph. Pass
   *  empty string to skip the support card entirely. */
  helpText?:      string
  /** Mandatory service announcement legal line (last line in footer). */
  legalFooter:    string
}

/** Inline-styled outline pill — matches NovaButton outline variant in the
 *  dashboard. Used for both primary and secondary CTAs in pro emails. */
function proCta(label: string, href: string, primary: boolean): string {
  const color  = primary ? "#FF7A00" : "#48484f"
  const border = primary ? "#FF7A00" : "#c5c5cc"
  return `<a href="${href}" style="display:inline-block;padding:9px 20px;background:#ffffff;color:${color};text-decoration:none;border:1px solid ${border};border-radius:999px;font-size:13px;font-weight:600;letter-spacing:-0.005em;">${label}</a>`
}

export function proEmailShell(opts: ProEmailShellOpts): string {
  const year = new Date().getFullYear()
  const greeting = opts.greetingName?.trim() || "there"

  const factsRows = opts.knowSection
    ? opts.knowSection.facts.map((f, i, arr) => {
        const isLast = i === arr.length - 1
        const borderBottom = isLast ? "" : "border-bottom:1px solid #e5e5ea;"
        return `
        <tr>
          <td style="padding:11px 16px;${borderBottom}font-size:13px;color:#6b6b75;width:42%;">${escapeFactText(f.label)}</td>
          <td style="padding:11px 16px;${borderBottom}font-size:13px;color:#1a1a1f;font-weight:500;font-variant-numeric:tabular-nums;">${f.valueHtml ?? escapeFactText(f.value)}</td>
        </tr>`
      }).join("")
    : ""

  return `${proFrameOpen(opts.title, opts.preheader)}

          <!-- ── Body card ─────────────────────────────────────────────────── -->
          <tr>
            <td style="background-color:#ffffff;border:1px solid #e5e5ea;border-radius:8px;padding:36px 36px 32px;">

              <p style="margin:0 0 18px;font-size:15px;color:#1a1a1f;line-height:1.6;">
                Hello ${greeting},
              </p>

              ${opts.showDuplicateDisclaimer ? `
              <p style="margin:0 0 18px;font-size:14px;color:#6b6b75;line-height:1.65;font-style:italic;">
                You may have previously received a notification regarding this update. If so, please disregard this message.
              </p>` : ""}

              <p style="margin:0 0 24px;font-size:15px;color:#1a1a1f;line-height:1.65;">
                ${opts.leadHtml}
              </p>

              ${(opts.introSections ?? []).map((sec) => `
              <h2 style="margin:28px 0 12px;font-size:14px;font-weight:600;color:#1a1a1f;letter-spacing:-0.005em;">
                ${sec.heading}
              </h2>
              <div style="margin:0;font-size:13px;color:#48484f;line-height:1.7;">
                ${sec.bodyHtml}
              </div>`).join("")}

              ${opts.knowSection ? `
              <h2 style="margin:28px 0 12px;font-size:14px;font-weight:600;color:#1a1a1f;letter-spacing:-0.005em;">
                ${opts.knowSection.heading ?? "What you need to know"}
              </h2>
              ${opts.knowSection.intro ? `
              <p style="margin:0 0 14px;font-size:13px;color:#48484f;line-height:1.65;">
                ${opts.knowSection.intro}
              </p>` : ""}
              <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border:1px solid #e5e5ea;border-radius:6px;">
                ${factsRows}
              </table>` : ""}

              ${opts.doSection ? `
              <h2 style="margin:28px 0 12px;font-size:14px;font-weight:600;color:#1a1a1f;letter-spacing:-0.005em;">
                ${opts.doHeading ?? "What you need to do"}
              </h2>
              <div style="margin:0 0 16px;font-size:13px;color:#48484f;line-height:1.7;">
                ${opts.doSection.bodyHtml}
              </div>
              ${(opts.doSection.primaryCta || opts.doSection.secondaryCta) ? `
              <table cellpadding="0" cellspacing="0" role="presentation" style="margin-top:8px;">
                <tr>
                  ${opts.doSection.primaryCta ? `<td style="padding-right:8px;">${proCta(opts.doSection.primaryCta.label, opts.doSection.primaryCta.href, true)}</td>` : ""}
                  ${opts.doSection.secondaryCta ? `<td>${proCta(opts.doSection.secondaryCta.label, opts.doSection.secondaryCta.href, false)}</td>` : ""}
                </tr>
              </table>` : ""}` : ""}

              ${opts.extraSection ? `
              <h2 style="margin:28px 0 12px;font-size:14px;font-weight:600;color:#1a1a1f;letter-spacing:-0.005em;">
                ${opts.extraSection.heading}
              </h2>
              <div style="margin:0;font-size:13px;color:#48484f;line-height:1.7;">
                ${opts.extraSection.bodyHtml}
              </div>` : ""}
            </td>
          </tr>

          ${opts.helpText !== "" ? `
          <tr><td style="height:24px;line-height:24px;font-size:1px;">&nbsp;</td></tr>
          <tr>
            <td style="background-color:#ffffff;border:1px solid #e5e5ea;border-radius:8px;padding:24px 32px;">
              <h2 style="margin:0 0 8px;font-size:14px;font-weight:600;color:#1a1a1f;letter-spacing:-0.005em;">
                We're here to help
              </h2>
              <p style="margin:0;font-size:13px;color:#48484f;line-height:1.65;">
                ${opts.helpText ?? `If you have any questions or require assistance, please contact <a href="mailto:${SUPPORT_EMAIL}" style="color:#FF7A00;text-decoration:none;font-weight:500;">${SUPPORT_EMAIL}</a>.`}
              </p>
            </td>
          </tr>` : ""}

${PRO_SIGN_OFF}
${proFrameClose(opts.legalFooter, year)}`
}

// ── The frame every pro email shares ───────────────────────────────────────
// Head, preheader, brand row; sign-off; legal footer. proEmailShell and
// proMessageShell put their own body card between them.

function proFrameOpen(title: string, preheader: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f7;font-family:'Inter Tight','Inter',system-ui,-apple-system,Segoe UI,sans-serif;-webkit-font-smoothing:antialiased;color:#1a1a1f;">

  <!-- Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#f5f5f7;">
    ${preheader}
  </div>

  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background-color:#f5f5f7;padding:40px 16px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:600px;">

          <!-- ── Brand row ─────────────────────────────────────────────────── -->
          <tr>
            <td align="left" style="padding:0 4px 24px;">
              <table cellpadding="0" cellspacing="0" role="presentation">
                <tr>
                  <td style="vertical-align:middle;padding-right:10px;">
                    <img src="${APP_URL}/icon-192x192.png" width="28" height="28" alt="Plan My SaaS"
                      style="display:block;border-radius:6px;border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic;" />
                  </td>
                  <td style="vertical-align:middle;">
                    <span style="font-size:14px;font-weight:600;color:#1a1a1f;letter-spacing:-0.005em;">Plan My SaaS</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
}

const PRO_SIGN_OFF = `          <!-- ── Sign-off ──────────────────────────────────────────────────── -->
          <tr><td style="height:20px;line-height:20px;font-size:1px;">&nbsp;</td></tr>
          <tr>
            <td style="padding:0 4px;">
              <p style="margin:0 0 4px;font-size:13px;color:#48484f;line-height:1.6;">
                Thank you for using Plan My SaaS.
              </p>
              <p style="margin:0;font-size:13px;color:#1a1a1f;line-height:1.6;font-weight:500;">
                – The Plan My SaaS Team
              </p>
            </td>
          </tr>
`

function proFrameClose(legalFooter: string, year: number, extraFooterHtml = ""): string {
  return `          <!-- ── Legal footer ──────────────────────────────────────────────── -->
          <tr>
            <td style="padding:32px 4px 0;">
              <p style="margin:0 0 8px;font-size:11px;color:#8a8a92;line-height:1.7;">
                © ${year} ${APP_NAME} · <a href="${APP_URL}" style="color:#8a8a92;text-decoration:none;">${APP_URL.replace(/^https?:\/\//, "")}</a>
              </p>
              <p style="margin:0;font-size:11px;color:#a8a8b0;line-height:1.7;">
                ${legalFooter}
              </p>${extraFooterHtml}
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>

</body>
</html>`
}

/** Escape text for an HTML body. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")
}

/** True when a body someone typed is already HTML rather than plain text. */
export function looksLikeHtml(s: string): boolean {
  return /<\/?(p|div|br|a|strong|em|b|i|h[1-6]|ul|ol|li|table|img|span)\b[^>]*>/i.test(s)
}

/** Plain text someone typed → paragraphs and line breaks, escaped. */
export function textToHtml(text: string): string {
  return text.trim().split(/\n{2,}/)
    .map(p => `<p style="margin:0 0 14px;">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`)
    .join("\n")
}

/**
 * A message a person wrote — an admin's reply, a campaign — in the same frame
 * as every other Plan My SaaS email: brand row, white card, legal footer.
 * The body is used as written (no "Hello", no fixed sections); plain text is
 * turned into paragraphs. A body that is already a whole HTML document is
 * the author's own design and is returned untouched.
 */
export function proMessageShell(opts: {
  title:       string
  preheader?:  string
  /** HTML, or plain text (detected). */
  body:        string
  legalFooter: string
  /** Team sign-off under the card. Off for a personal reply that signs itself. */
  signOff?:    boolean
  /** Extra footer HTML after the legal line, e.g. an unsubscribe link. */
  footerHtml?: string
  /** Invisible HTML at the very end of the card, e.g. an open-tracking pixel. */
  trailingHtml?: string
}): string {
  if (/^\s*(<!doctype|<html)/i.test(opts.body)) return opts.body
  const year = new Date().getFullYear()
  // Bare <p> tags get the card's paragraph spacing; a browser's default top
  // margin would open a gap under the card's edge.
  const bodyHtml = looksLikeHtml(opts.body)
    ? opts.body.replace(/<p>/gi, `<p style="margin:0 0 14px;">`)
    : textToHtml(opts.body)
  const preheader = opts.preheader
    ?? escapeHtml(opts.body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 110))
  return `${proFrameOpen(escapeHtml(opts.title), preheader)}

          <!-- ── Body card ─────────────────────────────────────────────────── -->
          <tr>
            <td style="background-color:#ffffff;border:1px solid #e5e5ea;border-radius:8px;padding:32px 36px 22px;font-size:15px;color:#1a1a1f;line-height:1.65;">
              ${bodyHtml}${opts.trailingHtml ?? ""}
            </td>
          </tr>

${opts.signOff === false ? "" : PRO_SIGN_OFF}
${proFrameClose(opts.legalFooter, year, opts.footerHtml ? `
              <p style="margin:8px 0 0;font-size:11px;color:#a8a8b0;line-height:1.7;">${opts.footerHtml}</p>` : "")}`
}

/** Format a money amount in the user's locale. paise → ₹X / cents → $X.XX */
export function formatMoney(amountCents: number, currency: "inr" | "usd"): string {
  if (currency === "inr") {
    return `₹${(amountCents / 100).toLocaleString("en-IN")}`
  }
  return `$${(amountCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Format a date in the long, formal style used across pro emails. */
export function formatLongDate(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d
  return date.toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  })
}
