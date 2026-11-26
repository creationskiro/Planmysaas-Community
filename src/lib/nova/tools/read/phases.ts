/**
 * Tool: `phases.read`
 *
 * Returns the LATEST PhasePlanVersion with all DevelopmentPhase rows
 * (phase number, name, description, milestones, dependencies, risks,
 * definition of done, estimated weeks).
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({}).strict()

const PhaseSchema = z.object({
  id:               z.string(),
  phaseNumber:      z.number(),
  name:             z.string(),
  description:      z.string().nullable(),
  milestones:       z.unknown().nullable(),
  dependencies:     z.unknown().nullable(),
  risks:            z.unknown().nullable(),
  definitionOfDone: z.unknown().nullable(),
  estimatedWeeks:   z.number().nullable(),
})

const OutputSchema = z.object({
  id:                 z.string(),
  versionTag:         z.string(),
  status:             z.string(),
  createdAt:          z.date(),
  phases:             z.array(PhaseSchema),
  phaseCount:         z.number(),
  totalEstimatedWeeks: z.number(),
}).nullable()

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const phasesReadTool: NovaTool<Input, Output> = {
  name: "phases.read",
  description:
    "Read the latest PhasePlanVersion with all DevelopmentPhase rows. " +
    "Each phase has phase number, name, description, milestones, " +
    "dependencies, risks, definition-of-done, and estimated weeks. " +
    "Returns totalEstimatedWeeks aggregate. Returns null if no phase plan generated yet.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(_input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for phases.read")
    }

    const version = await db.phasePlanVersion.findFirst({
      // The current version (lib/blueprint/current.ts) — the newest row of any
      // status can be a failed run or an in-flight draft no stage reads.
      where: {
        status: CURRENT.phases.where.status,
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
      orderBy: CURRENT.phases.orderBy,
      include: { phases: { orderBy: { phaseNumber: "asc" } } },
    })

    if (!version) return ok(null)

    const totalEstimatedWeeks = version.phases.reduce(
      (sum, p) => sum + (p.estimatedWeeks ?? 0),
      0,
    )

    return ok({
      id:                 version.id,
      versionTag:         version.versionTag,
      status:             version.status,
      createdAt:          version.createdAt,
      phases:             version.phases,
      phaseCount:         version.phases.length,
      totalEstimatedWeeks,
    })
  },
}

registerTool(phasesReadTool)
