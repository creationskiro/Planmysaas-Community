/**
 * Tool: `architecture.read`
 *
 * Returns the LATEST ArchitectureVersion for the project, with all its
 * nodes (modules, sub-modules) and edges (relationships).
 *
 * "Latest" = most recent createdAt. We don't filter by status because
 * the founder may want to inspect a draft. UI surfaces status in the
 * returned `version.status` field so the model can flag "this is still
 * a draft, not finalized yet."
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({}).strict()

const NodeSchema = z.object({
  id:          z.string(),
  label:       z.string(),
  type:        z.string(),
  description: z.string().nullable(),
  parentId:    z.string().nullable(),
  meta:        z.unknown().nullable(),
  order:       z.number(),
})

const EdgeSchema = z.object({
  id:         z.string(),
  fromNodeId: z.string(),
  toNodeId:   z.string(),
  label:      z.string().nullable(),
})

const OutputSchema = z.object({
  id:         z.string(),
  versionTag: z.string(),
  status:     z.string(),
  createdAt:  z.date(),
  nodes:      z.array(NodeSchema),
  edges:      z.array(EdgeSchema),
  nodeCount:  z.number(),
  edgeCount:  z.number(),
}).nullable()

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const architectureReadTool: NovaTool<Input, Output> = {
  name: "architecture.read",
  description:
    "Read the latest ArchitectureVersion with all nodes (modules, sub-modules) " +
    "and edges (relationships). Returns null if no architecture has been " +
    "generated yet. Includes nodeCount/edgeCount for quick size checks. " +
    "The 'status' field indicates if this is draft or finalized.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(_input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for architecture.read")
    }

    const version = await db.architectureVersion.findFirst({
      // The current version (lib/blueprint/current.ts) — the newest row of any
      // status can be a failed run or an in-flight draft no stage reads.
      where: {
        status: CURRENT.architecture.where.status,
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
      orderBy: CURRENT.architecture.orderBy,
      include: {
        nodes: { orderBy: { order: "asc" } },
        edges: true,
      },
    })

    if (!version) return ok(null)

    return ok({
      id:         version.id,
      versionTag: version.versionTag,
      status:     version.status,
      createdAt:  version.createdAt,
      nodes:      version.nodes,
      edges:      version.edges,
      nodeCount:  version.nodes.length,
      edgeCount:  version.edges.length,
    })
  },
}

registerTool(architectureReadTool)
