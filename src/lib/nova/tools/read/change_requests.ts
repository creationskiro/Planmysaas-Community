/**
 * Tool: `change_requests.read`
 *
 * Returns ChangeRequest rows for the project. Filterable by status so the
 * model can quickly see what's pending vs. done. Defaults to "open" set
 * (proposed | accepted | in_progress) for typical conversational use.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  /**
   * Filter by status. Defaults to OPEN states (proposed/accepted/in_progress).
   * Pass an explicit array to widen (e.g. include "complete" or "rejected").
   */
  statuses: z
    .array(z.string().min(1).max(40))
    .max(10)
    .default(["proposed", "accepted", "in_progress"]),
  limit: z.number().int().min(1).max(100).default(50),
}).strict()

const CRSchema = z.object({
  id:                  z.string(),
  productVersionId:    z.string().nullable(),
  type:                z.string(),
  title:               z.string(),
  description:         z.string().nullable(),
  rationale:           z.string().nullable(),
  status:              z.string(),
  priority:            z.string().nullable(),
  estimatedEffort:     z.string().nullable(),
  affectedModules:     z.unknown(),
  linkedBugId:         z.string().nullable(),
  linkedImprovementId: z.string().nullable(),
  linkedFeedbackId:    z.string().nullable(),
  createdAt:           z.date(),
})

const OutputSchema = z.object({
  changeRequests: z.array(CRSchema),
  count:          z.number(),
  statusBreakdown: z.record(z.string(), z.number()),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const changeRequestsReadTool: NovaTool<Input, Output> = {
  name: "change_requests.read",
  description:
    "List ChangeRequest rows — proposed product changes with type, title, " +
    "description, rationale, status, priority, estimated effort, affected " +
    "modules, and links to linked bugs/improvements/feedback. Filterable " +
    "by status (default: OPEN — proposed|accepted|in_progress). Returns " +
    "statusBreakdown for quick triage.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for change_requests.read")
    }

    const changeRequests = await db.changeRequest.findMany({
      where: {
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
        status: { in: input.statuses },
      },
      orderBy: { createdAt: "desc" },
      take: input.limit,
    })

    const statusBreakdown: Record<string, number> = {}
    for (const cr of changeRequests) {
      statusBreakdown[cr.status] = (statusBreakdown[cr.status] ?? 0) + 1
    }

    return ok({
      changeRequests,
      count: changeRequests.length,
      statusBreakdown,
    })
  },
}

registerTool(changeRequestsReadTool)
