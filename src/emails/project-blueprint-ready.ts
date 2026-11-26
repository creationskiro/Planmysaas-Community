/**
 * Project-blueprint-ready email
 * ───────────────────────────────────────────────────────────────────────────
 * Sent when a project's full technical blueprint finishes generating via
 * the full automated pipeline (Autopilot / Generate All).
 *
 * Design intent:
 *   • GCP-style enterprise restraint per the email-tone-pattern memory
 *     (no emojis, clean light theme, formal salutation, high information density).
 *   • Factual summary of system modules, tech stack, feature specs,
 *     roadmap phases, AI prompt pack, and UX standards.
 *   • Primary CTA → Project overview dashboard.
 *   • Secondary CTA → AI Prompt pack for immediate building.
 *
 * Recipient: The user who owns the workspace / triggered the generation.
 */

import { APP_URL, proEmailShell } from "./_shared"

export interface ProjectBlueprintReadyOpts {
  /** First name (or full name fallback) for greeting. */
  recipientName: string
  /** Project name. */
  projectName: string
  /** Brief description / summary of the SaaS product. */
  projectSummary?: string | null
  /** Primary tech stack string. */
  techStack?: string | null
  /** Count of architecture nodes / modules. */
  moduleCount?: number | null
  /** Count of feature specs generated. */
  specsCount?: number | null
  /** Count of phases in the development roadmap. */
  phasesCount?: number | null
  /** Count of copy-paste AI coding prompts in the pack. */
  promptsCount?: number | null
  /** Whether the frontend blueprint with UI/UX standards was generated. */
  hasFrontendBlueprint?: boolean
  /** Absolute URL to the project overview page. */
  projectUrl: string
}

export function projectBlueprintReadyEmail(opts: ProjectBlueprintReadyOpts): string {
  const truncatedSummary =
    opts.projectSummary && opts.projectSummary.length > 130
      ? opts.projectSummary.slice(0, 130).trimEnd() + "…"
      : opts.projectSummary || "Full technical architecture, specifications, and AI implementation prompts"

  const facts: { label: string; value: string }[] = [
    { label: "Project", value: opts.projectName },
    { label: "Summary", value: truncatedSummary },
  ]

  if (opts.moduleCount && opts.moduleCount > 0) {
    facts.push({ label: "Architecture", value: `${opts.moduleCount} system modules mapped` })
  }
  if (opts.techStack) {
    facts.push({ label: "Tech Stack", value: opts.techStack })
  }
  if (opts.specsCount && opts.specsCount > 0) {
    facts.push({ label: "Feature Specs", value: `${opts.specsCount} developer contracts defined` })
  }
  if (opts.phasesCount && opts.phasesCount > 0) {
    facts.push({ label: "Roadmap", value: `${opts.phasesCount} milestone phases planned` })
  }
  if (opts.promptsCount && opts.promptsCount > 0) {
    facts.push({ label: "Prompt Pack", value: `${opts.promptsCount} AI coding prompts ready` })
  }
  if (opts.hasFrontendBlueprint) {
    facts.push({
      label: "Frontend & UX",
      value: "Design system & page specs (UI/UX Conversion & Psychology standards enforced)",
    })
  }

  const promptPackUrl = `${opts.projectUrl.replace(/\/overview$/, "")}/prompts`

  return proEmailShell({
    title: `Your SaaS blueprint is ready — ${opts.projectName}`,
    preheader: `The technical blueprint for "${opts.projectName}" is complete. Architecture, specs, frontend contracts, and AI prompts are ready to build.`,
    greetingName: opts.recipientName,
    leadHtml: `
      <p style="margin:0 0 12px;font-size:15px;color:#28282f;line-height:1.6;">
        We are writing to confirm that the complete SaaS blueprint for <strong style="font-weight:600;">${escapeHtml(opts.projectName)}</strong> has finished generating. All architectural designs, data models, developer contracts, UX standards, and AI prompt packs are ready for review and implementation.
      </p>
    `,
    knowSection: {
      intro: "What has been generated:",
      facts,
    },
    extraSection: {
      heading: "How to build with your blueprint",
      bodyHtml: `
        <ol style="margin:0;padding:0 0 0 20px;color:#374151;line-height:1.7;font-size:13.5px;">
          <li style="margin-bottom:8px;">
            <strong style="color:#111827;">Inspect System Architecture & Data Schema:</strong> Review service boundaries, database relations, and API endpoints in your technical design.
          </li>
          <li style="margin-bottom:8px;">
            <strong style="color:#111827;">Copy AI Prompt Packs:</strong> Feed the synthesized phase-by-phase prompts directly into Cursor, Claude Code, or Antigravity to generate production code.
          </li>
          <li style="margin-bottom:8px;">
            <strong style="color:#111827;">Follow UI/UX & Conversion Standards:</strong> Frontend specs come pre-enforced with conversion architecture and user psychology retention rules.
          </li>
          <li>
            <strong style="color:#111827;">Export & Share:</strong> Download the complete blueprint as Markdown or PDF, or generate a read-only review link for your engineering team.
          </li>
        </ol>
      `,
    },
    doSection: {
      bodyHtml: `<p style="margin:0;font-size:14px;color:#374151;">Your project is ready to review. You can open the overview dashboard or jump directly to the AI prompt pack.</p>`,
      primaryCta: { label: "Open Project Blueprint", href: opts.projectUrl },
      secondaryCta: { label: "View Prompt Pack", href: promptPackUrl },
    },
    helpText:
      "Need help refining your architecture or adapting your specifications? Reply directly to this email or visit our help center.",
    legalFooter:
      "This is an automated transactional notification sent because a complete blueprint generation finished on your workspace.",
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
