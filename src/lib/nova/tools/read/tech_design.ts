/**
 * Tool: `tech_design.read`
 *
 * Returns the LATEST TechnicalDesignVersion with all dataModels, services,
 * apiGroups, and background jobs. Heavier than other reads — caller may
 * want to check definition.read first to know what the model SHOULD include.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({}).strict()

const DataModelSchema = z.object({
  id:        z.string(),
  name:      z.string(),
  fields:    z.unknown().nullable(),
  relations: z.unknown().nullable(),
  indexes:   z.unknown().nullable(),
  notes:     z.string().nullable(),
})

const ServiceSchema = z.object({
  id:             z.string(),
  name:           z.string(),
  responsibility: z.string().nullable(),
  // Most tech-design SeviceDefinition fields are JSON; keep loose.
}).passthrough()

const OutputSchema = z.object({
  id:             z.string(),
  versionTag:     z.string(),
  status:         z.string(),
  createdAt:      z.date(),
  dataModels:     z.array(DataModelSchema),
  services:       z.array(ServiceSchema),
  apiGroups:      z.array(z.unknown()),
  jobs:           z.array(z.unknown()),
  dataModelCount: z.number(),
  serviceCount:   z.number(),
}).nullable()

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const techDesignReadTool: NovaTool<Input, Output> = {
  name: "tech_design.read",
  description:
    "Read the latest TechnicalDesignVersion with dataModels, services, " +
    "apiGroups, and background jobs. Use BEFORE proposing schema or service " +
    "changes so suggestions don't duplicate existing entities. Returns " +
    "dataModelCount/serviceCount for quick inventory. Null if not generated yet.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(_input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for tech_design.read")
    }

    const version = await db.technicalDesignVersion.findFirst({
      // The current version (lib/blueprint/current.ts) — the newest row of any
      // status can be a failed run or an in-flight draft no stage reads.
      where: {
        status: CURRENT.techDesign.where.status,
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
      orderBy: CURRENT.techDesign.orderBy,
      include: {
        dataModels: true,
        services:   true,
        apiGroups:  true,
        jobs:       true,
      },
    })

    if (!version) return ok(null)

    return ok({
      id:             version.id,
      versionTag:     version.versionTag,
      status:         version.status,
      createdAt:      version.createdAt,
      dataModels:     version.dataModels,
      services:       version.services,
      apiGroups:      version.apiGroups,
      jobs:           version.jobs,
      dataModelCount: version.dataModels.length,
      serviceCount:   version.services.length,
    })
  },
}

registerTool(techDesignReadTool)
