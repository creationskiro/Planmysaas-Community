/**
 * Tool: `navigate`
 *
 * Carried over from the v1 intent router, which could answer "take me to the
 * features page" and the tool-using chat could not. It is the most-used thing
 * v1 did, and losing it would have made the merged chat worse than the one it
 * replaced.
 *
 * The tool does not navigate, and — this is the part that bit — nothing else
 * does either. The chat panel streams plain text, so a tool result never
 * reaches the browser at all. The first time this ran in production the model
 * got a successful result, told the founder "settings page khul gaya", and
 * nothing opened. Twice.
 *
 * It works now. The panel consumes a structured stream, so this returns a
 * `clientAction` the browser actually performs, and a markdown link in the
 * message as the fallback for anyone reading the transcript later.
 */

import { z } from "zod"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { ClientAction } from "../client-actions"
import type { NovaTool } from "../types"

/** Project-scoped destinations, keyed by what a person would call them. */
const PROJECT_PAGES: Record<string, string> = {
  overview: "overview",
  idea: "idea",
  validation: "validation",
  research: "research",
  analysis: "analysis",
  architecture: "architecture",
  features: "features",
  "tech design": "technical-design",
  "technical design": "technical-design",
  "frontend blueprint": "frontend-blueprint",
  frontend: "frontend-blueprint",
  phases: "phases",
  prompts: "prompts",
  documentation: "documentation",
  docs: "documentation",
  decisions: "decisions",
  initiatives: "initiatives",
  "event flows": "event-flows",
  "release planning": "release-planning",
  backlog: "backlog",
  bugs: "bugs",
  improvements: "improvements",
  checklist: "checklist",
  "change requests": "change-requests",
  pending: "pending",
  exports: "exports",
  settings: "settings",
}

/** Destinations that exist outside a project. */
const APP_PAGES: Record<string, string> = {
  dashboard: "/app/dashboard",
  projects: "/app/projects",
  ideas: "/app/ideas",
  growth: "/app/growth",
  billing: "/app/settings/billing",
  "account settings": "/app/settings",
}

const InputSchema = z.object({
  destination: z.string().min(2).max(60)
    .describe(
      "Where to go, in plain words. Project pages: " +
      `${Object.keys(PROJECT_PAGES).join(", ")}. ` +
      `Elsewhere: ${Object.keys(APP_PAGES).join(", ")}.`,
    ),
}).strict()

const OutputSchema = z.object({
  href: z.string(),
  destination: z.string(),
  message: z.string(),
  /** Read by the panel, which performs the move. */
  clientAction: z.custom<ClientAction>().optional(),
})

type Input = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const navigateTool: NovaTool<Input, Output> = {
  name: "navigate",
  description:
    "Open a page in the app for the user. Use when they say things like " +
    "\"open the features page\" or \"take me to billing\". The page opens for " +
    "them automatically — confirm briefly and include the returned link.",
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent: "read",
  // Works without a project for the app-level destinations.
  requiresProject: false,
  cost: { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(input, ctx) {
    const key = input.destination.trim().toLowerCase().replace(/^the\s+/, "").replace(/\s+page$/, "")

    const appHref = APP_PAGES[key]
    if (appHref) {
      return ok({
        href: appHref,
        destination: key,
        message: `Opened ${key}. Mention it briefly and include this link: [${key}](${appHref}).`,
        clientAction: { kind: "navigate", href: appHref, label: key },
      })
    }

    const segment = PROJECT_PAGES[key]
    if (segment) {
      if (!ctx.projectId) {
        return err(ERR.VALIDATION, `"${key}" is a page inside a project, and no project is open.`)
      }
      const href = `/app/projects/${ctx.projectId}/${segment}`
      return ok({
        href,
        destination: key,
        message: `Opened ${key}. Mention it briefly and include this link: [${key}](${href}).`,
        clientAction: { kind: "navigate", href, label: key },
      })
    }

    return err(
      ERR.NOT_FOUND,
      `No page called "${input.destination}". Project pages: ${Object.keys(PROJECT_PAGES).join(", ")}. ` +
      `Elsewhere: ${Object.keys(APP_PAGES).join(", ")}.`,
    )
  },
}

registerTool(navigateTool)
