/**
 * Tool: `event_flows.read`
 *
 * Returns ALL EventFlowDefinition rows for the project (workflow maps from
 * the Event Storming stage — trigger → action → state sequences).
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  /** Optional filter by domain (e.g. "auth", "payments"). */
  domain: z.string().min(1).max(100).optional(),
  limit:  z.number().int().min(1).max(50).default(20),
}).strict()

const FlowSchema = z.object({
  id:          z.string(),
  name:        z.string(),
  domain:      z.string().nullable(),
  trigger:     z.string().nullable(),
  actions:     z.unknown().nullable(),
  states:      z.unknown().nullable(),
  automations: z.unknown().nullable(),
  notes:       z.string().nullable(),
  order:       z.number(),
  createdAt:   z.date(),
})

const OutputSchema = z.object({
  flows: z.array(FlowSchema),
  count: z.number(),
  domainsFound: z.array(z.string()),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const eventFlowsReadTool: NovaTool<Input, Output> = {
  name: "event_flows.read",
  description:
    "List EventFlowDefinition rows — workflow maps from Event Storming. " +
    "Each flow has trigger → actions → states → automations. Optionally " +
    "filter by domain. Returns domainsFound for inventory. Use to understand " +
    "system-level workflows before proposing process changes.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for event_flows.read")
    }

    const flows = await db.eventFlowDefinition.findMany({
      where: {
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
        ...(input.domain
          ? { domain: { equals: input.domain, mode: "insensitive" } }
          : {}),
      },
      orderBy: { order: "asc" },
      take: input.limit,
    })

    // Always compute full domain inventory regardless of filter.
    let domainsFound: string[]
    if (input.domain) {
      const all = await db.eventFlowDefinition.findMany({
        where: {
          project: {
            id:          ctx.projectId,
            workspaceId: ctx.workspaceId,
            workspace:   { deletedAt: null },
          },
        },
        select: { domain: true },
      })
      domainsFound = Array.from(new Set(all.map(f => f.domain).filter((d): d is string => !!d)))
    } else {
      domainsFound = Array.from(new Set(flows.map(f => f.domain).filter((d): d is string => !!d)))
    }

    return ok({ flows, count: flows.length, domainsFound })
  },
}

registerTool(eventFlowsReadTool)
