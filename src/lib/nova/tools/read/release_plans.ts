/**
 * Tool: `release_plans.read`
 *
 * Returns ALL ReleasePlan rows for the project, sorted newest-first.
 * Multi-row read — most projects have 1-3 plans (one per ProductVersion).
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  /** Limit returned plans. Default 10 — enough for any reasonable project. */
  limit: z.number().int().min(1).max(50).default(10),
}).strict()

const PlanSchema = z.object({
  id:                  z.string(),
  productVersionId:    z.string(),
  title:               z.string().nullable(),
  status:              z.string(),
  goal:                z.string().nullable(),
  objective:           z.string().nullable(),
  includedChanges:     z.unknown().nullable(),
  excludedChanges:     z.unknown().nullable(),
  riskAreas:           z.unknown().nullable(),
  implementationNotes: z.string().nullable(),
  releaseWindow:       z.string().nullable(),
  goLiveChecklist:     z.unknown().nullable(),
  createdAt:           z.date(),
  updatedAt:           z.date(),
})

const OutputSchema = z.object({
  plans: z.array(PlanSchema),
  count: z.number(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const releasePlansReadTool: NovaTool<Input, Output> = {
  name: "release_plans.read",
  description:
    "List all ReleasePlan rows for the project, newest first. Each plan " +
    "ties to a ProductVersion and includes goal, included/excluded changes, " +
    "risk areas, implementation notes, release window, and go-live checklist. " +
    "Use to see what's been planned for past or upcoming releases.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for release_plans.read")
    }

    const plans = await db.releasePlan.findMany({
      where: {
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
      orderBy: { createdAt: "desc" },
      take: input.limit,
    })

    return ok({ plans, count: plans.length })
  },
}

registerTool(releasePlansReadTool)
