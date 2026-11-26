/**
 * Idea-validation-ready email
 * ───────────────────────────────────────────────────────────────────────────
 * Sent when an idea's validation report finishes generating. Triggered by
 * the orchestrator at the very end of `runIdeaPipeline()`.
 *
 * Design intent:
 *   • GCP-style restraint per the email-tone-pattern memory (no emojis, no
 *     marketing flourish).
 *   • Lead with the verdict — that's the single highest-information bit.
 *   • Show the 1-line blurb so the recipient understands the verdict
 *     without clicking through.
 *   • One primary CTA → the report.
 *
 * Recipient: the User who owns the Idea. Sender: the workspace's verified
 * Resend "from" or the canonical default.
 */

import { proEmailShell } from "./_shared"

export interface IdeaValidationReadyOpts {
  /** First name (or full name fallback) for the greeting. */
  recipientName: string
  /** Idea raw input — first 100 chars used for context. */
  ideaSummary: string
  /** BUILD_NOW | BUILD_WITH_PIVOT | RECONSIDER | DO_NOT_BUILD */
  verdict: string
  /** 0-100 confidence score, optional. */
  verdictScore: number | null
  /** 1-3 sentence honest blurb from the verdict section. */
  verdictBlurb: string | null
  /** Tier that ran ("Quick Check" or "Full Report"). */
  tierLabel: string
  /** How many sections completed. */
  completedSections: number
  /** Total sections attempted. */
  totalSections: number
  /** Absolute URL to the report (used in the CTA button + plain-text link). */
  reportUrl: string
}

const VERDICT_LABEL: Record<string, string> = {
  BUILD_NOW:        "Build now",
  BUILD_WITH_PIVOT: "Build with pivot",
  RECONSIDER:       "Reconsider",
  DO_NOT_BUILD:     "Do not build",
}

const VERDICT_BG: Record<string, string> = {
  BUILD_NOW:        "#dcfce7",
  BUILD_WITH_PIVOT: "#fef3c7",
  RECONSIDER:       "#fef3c7",
  DO_NOT_BUILD:     "#fee2e2",
}

const VERDICT_FG: Record<string, string> = {
  BUILD_NOW:        "#15803d",
  BUILD_WITH_PIVOT: "#b45309",
  RECONSIDER:       "#a16207",
  DO_NOT_BUILD:     "#b91c1c",
}

export function ideaValidationReadyEmail(opts: IdeaValidationReadyOpts): string {
  const verdictLabel = VERDICT_LABEL[opts.verdict] ?? opts.verdict
  const verdictBg    = VERDICT_BG[opts.verdict]    ?? "#f3f4f6"
  const verdictFg    = VERDICT_FG[opts.verdict]    ?? "#1f2937"
  const truncated    = opts.ideaSummary.length > 100
    ? opts.ideaSummary.slice(0, 100).trimEnd() + "…"
    : opts.ideaSummary

  return proEmailShell({
    title:        `Validation report ready — ${verdictLabel}`,
    preheader:    `${verdictLabel}${opts.verdictScore !== null ? ` · ${opts.verdictScore}/100` : ""}. ${truncated}`,
    greetingName: opts.recipientName,
    leadHtml: `
      <p style="margin:0 0 12px;">Your validation report is ready. Here's the verdict.</p>
    `,
    extraSection: {
      heading: "The verdict",
      bodyHtml: `
        <div style="text-align:center;padding:14px 0 18px;">
          <span style="display:inline-block;padding:10px 22px;background:${verdictBg};color:${verdictFg};font-size:16px;font-weight:800;letter-spacing:0.04em;text-transform:uppercase;border-radius:8px;">
            ${verdictLabel}${opts.verdictScore !== null ? ` &middot; ${opts.verdictScore}/100` : ""}
          </span>
        </div>
        ${opts.verdictBlurb ? `
        <p style="margin:0 0 16px;font-size:14px;color:#28282f;line-height:1.6;">
          ${escapeHtml(opts.verdictBlurb)}
        </p>` : ""}
        <div style="text-align:center;padding:6px 0 4px;">
          <a href="${opts.reportUrl}" style="display:inline-block;padding:11px 24px;background:#0a0a0f;color:#ffffff;text-decoration:none;border-radius:8px;font-size:13.5px;font-weight:700;letter-spacing:0.01em;">
            Open the full report
          </a>
        </div>
      `,
    },
    knowSection: {
      intro: "What you'll find inside:",
      facts: [
        { label: "Idea",       value: truncated },
        { label: "Tier",       value: opts.tierLabel },
        { label: "Sections",   value: `${opts.completedSections} of ${opts.totalSections} complete` },
      ],
    },
    helpText:    "Reports stream live, so if you keep this report open it'll keep updating automatically. Close the tab anytime — generation continues in the background.",
    legalFooter: "This is a transactional email tied to validation work you ran. Notification preferences live in your account settings.",
  })
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}
