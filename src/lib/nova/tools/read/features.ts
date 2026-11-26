/**
 * Tool: `features.read`
 *
 * Returns the LATEST FeatureSpecVersion with all its FeatureSpec rows.
 *
 * Optional filtering by `module` so the model can scope a query
 * (e.g., "show me all Auth features") without loading the full set.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  /**
   * Optional: filter to a single module name (case-insensitive exact match).
   * If omitted, returns ALL features.
   */
  module: z.string().min(1).max(100).optional(),
}).strict()

const SpecSchema = z.object({
  id:              z.string(),
  title:           z.string(),
  purpose:         z.string().nullable(),
  actor:           z.string().nullable(),
  workflow:        z.string().nullable(),
  inputs:          z.unknown().nullable(),
  outputs:         z.unknown().nullable(),
  validations:     z.unknown().nullable(),
  rules:           z.unknown().nullable(),
  states:          z.unknown().nullable(),
  edgeCases:       z.unknown().nullable(),
  adminControls:   z.unknown().nullable(),
  analyticsEvents: z.unknown().nullable(),
  permissions:     z.unknown().nullable(),
  module:          z.string().nullable(),
  order:           z.number(),
})

const OutputSchema = z.object({
  id:           z.string(),
  versionTag:   z.string(),
  status:       z.string(),
  createdAt:    z.date(),
  specs:        z.array(SpecSchema),
  specCount:    z.number(),
  modulesFound: z.array(z.string()),  // unique modules across specs
}).nullable()

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const featuresReadTool: NovaTool<Input, Output> = {
  name: "features.read",
  description:
    "Read the latest FeatureSpecVersion with all FeatureSpec rows " +
    "(title, purpose, actor, workflow, inputs/outputs, validations, rules, " +
    "states, edge cases, admin controls, analytics, permissions, module). " +
    "Optionally filter by module name. Returns specCount and modulesFound " +
    "for quick inventory. Returns null if no features generated yet.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for features.read")
    }

    const version = await db.featureSpecVersion.findFirst({
      // The current version (lib/blueprint/current.ts) — the newest row of any
      // status can be a failed run or an in-flight draft no stage reads.
      where: {
        status: CURRENT.features.where.status,
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
      orderBy: CURRENT.features.orderBy,
      include: {
        specs: {
          orderBy: { order: "asc" },
          ...(input.module
            ? { where: { module: { equals: input.module, mode: "insensitive" } } }
            : {}),
        },
      },
    })

    if (!version) return ok(null)

    // Compute unique modules across the FULL spec set (re-query if filtered
    // so the inventory is always complete). Cheap because we only fetch ids.
    let modulesFound: string[]
    if (input.module) {
      const allSpecs = await db.featureSpec.findMany({
        where: { featureSpecVersionId: version.id },
        select: { module: true },
      })
      modulesFound = Array.from(new Set(allSpecs.map(s => s.module).filter((m): m is string => !!m)))
    } else {
      modulesFound = Array.from(new Set(version.specs.map(s => s.module).filter((m): m is string => !!m)))
    }

    return ok({
      id:           version.id,
      versionTag:   version.versionTag,
      status:       version.status,
      createdAt:    version.createdAt,
      specs:        version.specs,
      specCount:    version.specs.length,
      modulesFound,
    })
  },
}

registerTool(featuresReadTool)
