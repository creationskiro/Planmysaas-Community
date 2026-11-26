/**
 * Tool: `account.list_projects`
 *
 * Returns projects the current user can access — across ALL workspaces
 * they own or are a member of (default), or scoped to one workspace if
 * `workspaceId` is provided.
 *
 * Used by Nova in casual chat when the user mentions "my project X" —
 * Nova calls this, finds the matching project(s), confirms with the user,
 * then returns the id (which the user can then use to switch tabs OR
 * which Nova uses to resume project-scoped work in a future turn).
 *
 * Security model:
 *   - Always scoped on `ctx.userId` via the workspace OR clause.
 *   - When `workspaceId` is passed, we still verify the user has access
 *     to that workspace before listing its projects. A request for a
 *     workspace the user doesn't own/belong to returns an empty array,
 *     not an error — same surface as "you have no projects there".
 *   - Soft-deleted projects + workspaces filtered out.
 *   - Never returns project content / docs / generated artifacts — only
 *     light metadata (id, name, slug, status, workspace name).
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

// ─── Schemas ───────────────────────────────────────────────────────────

const InputSchema = z.object({
  /** Optional — restrict to one workspace. Omit for "all my projects". */
  workspaceId: z.string().optional(),
  /** Optional fuzzy filter on project name. Substring match, case-insensitive. */
  query:       z.string().optional(),
  /** Cap (default 50). Models often request "all" — keep payload small. */
  limit:       z.number().int().min(1).max(200).optional(),
}).strict()

const ProjectSummary = z.object({
  id:            z.string(),
  name:          z.string(),
  slug:          z.string().nullable(),
  status:        z.string(),
  category:      z.string().nullable(),
  workspaceId:   z.string(),
  workspaceName: z.string(),
  updatedAt:     z.date(),
  createdAt:     z.date(),
})

const OutputSchema = z.object({
  projects: z.array(ProjectSummary),
  total:    z.number(),
  /** True when the result was truncated by `limit`. Tells the model to ask
   *  the user to narrow by query / workspace if they need more. */
  truncated: z.boolean(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

// ─── Tool ──────────────────────────────────────────────────────────────

export const listProjectsTool: NovaTool<Input, Output> = {
  name: "account.list_projects",
  description:
    "List projects the user can access. Use when the user mentions \"my " +
    "project\", \"the X idea\", or asks \"which projects do I have?\". " +
    "Optionally filter by workspaceId or fuzzy-match on name via `query`. " +
    "Returns id, name, status, and workspace name for each — confirm the " +
    "match with the user before doing project-scoped work. " +
    "Read-only, no AI work, works in casual mode (no project required).",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability:      "canRead",
  intent:          "read",
  requiresProject: false,
  cost:            { creditsCharged: 0 },
  annotations:     { readOnlyHint: true, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.userId) {
      return err(ERR.VALIDATION, "ToolContext.userId is required for list_projects")
    }

    const limit = input.limit ?? 50

    // Build the workspace access filter — if a specific workspaceId is
    // requested, verify the user has access; otherwise list across all
    // accessible workspaces.
    const workspaceWhere = input.workspaceId
      ? {
          id:        input.workspaceId,
          deletedAt: null,
          OR: [
            { ownerId: ctx.userId },
            { members: { some: { userId: ctx.userId } } },
          ],
        }
      : {
          deletedAt: null,
          OR: [
            { ownerId: ctx.userId },
            { members: { some: { userId: ctx.userId } } },
          ],
        }

    // Pull all accessible workspace ids first — keeps the project query
    // simple + safe (cannot accidentally span beyond the user's reach).
    const workspaces = await db.workspace.findMany({
      where: workspaceWhere,
      select: { id: true, name: true },
    }).catch(() => [])

    if (workspaces.length === 0) {
      return ok({ projects: [], total: 0, truncated: false })
    }

    const wsIdToName = new Map(workspaces.map(w => [w.id, w.name]))
    const wsIds = workspaces.map(w => w.id)

    // Project uses status-based soft-delete (no deletedAt column). Treat
    // status="archived" as the trash signal — same convention used across
    // the projects list page + sidebars.
    const projectWhere: Record<string, unknown> = {
      workspaceId: { in: wsIds },
      status:      { not: "archived" },
    }
    if (input.query && input.query.trim()) {
      projectWhere.name = { contains: input.query.trim(), mode: "insensitive" }
    }

    const total = await db.project.count({ where: projectWhere }).catch(() => 0)

    const rows = await db.project.findMany({
      where: projectWhere,
      orderBy: { updatedAt: "desc" },
      take:    limit,
      select: {
        id:          true,
        name:        true,
        slug:        true,
        status:      true,
        category:    true,
        workspaceId: true,
        updatedAt:   true,
        createdAt:   true,
      },
    }).catch(() => [])

    const projects = rows.map(p => ({
      id:            p.id,
      name:          p.name,
      slug:          p.slug,
      status:        p.status,
      category:      p.category,
      workspaceId:   p.workspaceId,
      workspaceName: wsIdToName.get(p.workspaceId) ?? "(unknown)",
      updatedAt:     p.updatedAt,
      createdAt:     p.createdAt,
    }))

    return ok({
      projects,
      total,
      truncated: total > projects.length,
    })
  },
}

registerTool(listProjectsTool)
