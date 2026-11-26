/**
 * Tool: `definition.read`
 *
 * Returns the project's ProductDefinition — the structured "what we're
 * building" produced from the idea. 1:1 with Project, may be null if
 * the founder hasn't run the definition stage yet.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({}).strict()

const OutputSchema = z.object({
  id:               z.string(),
  vision:           z.string().nullable(),
  valueProposition: z.string().nullable(),
  userRoles:        z.unknown().nullable(),
  adminRoles:       z.unknown().nullable(),
  coreModules:      z.unknown().nullable(),
  advancedModules:  z.unknown().nullable(),
  successMetrics:   z.unknown().nullable(),
  nonGoals:         z.unknown().nullable(),
  differentiators:  z.unknown().nullable(),
  updatedAt:        z.date(),
}).nullable()

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const definitionReadTool: NovaTool<Input, Output> = {
  name: "definition.read",
  description:
    "Read the project's structured ProductDefinition — vision, value " +
    "proposition, user/admin roles, core/advanced modules, success metrics, " +
    "non-goals, and differentiators. Returns null if the definition stage " +
    "hasn't run yet. Use to understand the agreed-upon product shape before " +
    "proposing architecture or feature changes.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(_input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for definition.read")
    }

    const def = await db.productDefinition.findFirst({
      where: {
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
    })

    return ok(def)
  },
}

registerTool(definitionReadTool)
