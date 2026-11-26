/**
 * Tool: `frontend_blueprint.read`
 *
 * Returns the LATEST FrontendBlueprintVersion with all RouteDefinition
 * and PageSpec rows.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { CURRENT } from "@/lib/blueprint/current"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({}).strict()

const RouteSchema = z.object({
  id:     z.string(),
  path:   z.string(),
  label:  z.string(),
  layout: z.string().nullable(),
  auth:   z.boolean(),
  roles:  z.unknown(),
})

const PageSchema = z.object({
  id:      z.string(),
  name:    z.string(),
  route:   z.string().nullable(),
  purpose: z.string().nullable(),
  layout:  z.string().nullable(),
}).passthrough()

const OutputSchema = z.object({
  id:         z.string(),
  versionTag: z.string(),
  status:     z.string(),
  createdAt:  z.date(),
  routes:     z.array(RouteSchema),
  pages:      z.array(PageSchema),
  routeCount: z.number(),
  pageCount:  z.number(),
}).nullable()

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const frontendBlueprintReadTool: NovaTool<Input, Output> = {
  name: "frontend_blueprint.read",
  description:
    "Read the latest FrontendBlueprintVersion with all RouteDefinition + " +
    "PageSpec rows. Routes specify path, layout, auth, and role gates. Pages " +
    "specify name, route, purpose, layout. Use to understand the planned " +
    "frontend surface before proposing UI changes. Null if not generated yet.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(_input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for frontend_blueprint.read")
    }

    const version = await db.frontendBlueprintVersion.findFirst({
      // The current version (lib/blueprint/current.ts) — the newest row of any
      // status can be a failed run or an in-flight draft no stage reads.
      where: {
        status: CURRENT.frontend.where.status,
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
      orderBy: CURRENT.frontend.orderBy,
      include: { routes: true, pages: true },
    })

    if (!version) return ok(null)

    return ok({
      id:         version.id,
      versionTag: version.versionTag,
      status:     version.status,
      createdAt:  version.createdAt,
      routes:     version.routes,
      pages:      version.pages,
      routeCount: version.routes.length,
      pageCount:  version.pages.length,
    })
  },
}

registerTool(frontendBlueprintReadTool)
