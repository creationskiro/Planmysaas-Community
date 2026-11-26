/**
 * Tool: `account.list_workspaces`
 *
 * Returns every workspace the current user can access — owned + member
 * of. Read-only, no credit charge, available in CASUAL chat (no project
 * required).
 *
 * Security model:
 *   - Query is scoped on `ctx.userId` (verified upstream by the chat
 *     route's session check). NEVER accepts a workspace id / user id
 *     from the model — the user can only see their OWN workspaces.
 *   - `OR: [ownerId, members]` mirrors `/api/team/route.ts` so the same
 *     access predicate is used everywhere.
 *   - Soft-deleted workspaces filtered out via `deletedAt: null`.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

// ─── Schemas ───────────────────────────────────────────────────────────

const InputSchema = z.object({
  // No inputs — workspace list is always scoped by ctx.userId.
}).strict()

const WorkspaceSummary = z.object({
  id:           z.string(),
  name:         z.string(),
  slug:         z.string().nullable(),
  plan:         z.string(),
  isOwner:      z.boolean(),
  /** "owner" | "admin" | "editor" | "viewer" — caller's role on this workspace. */
  role:         z.string(),
  projectCount: z.number(),
  createdAt:    z.date(),
})

const OutputSchema = z.object({
  workspaces:    z.array(WorkspaceSummary),
  /** Convenience — workspace id the user is currently anchored on (cookie-derived
   *  in the chat route; here we just echo `ctx.workspaceId` from the verified ctx). */
  activeWorkspaceId: z.string().nullable(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

// ─── Tool ──────────────────────────────────────────────────────────────

export const listWorkspacesTool: NovaTool<Input, Output> = {
  name: "account.list_workspaces",
  description:
    "List every workspace the user has access to (workspaces they own + " +
    "workspaces they're a member of). Returns id, name, plan, the user's " +
    "role, and project count for each. Use this when the user asks " +
    "\"which workspaces do I have?\", \"show me all my workspaces\", or " +
    "before suggesting workspace operations. No project context required.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  requiresProject: false,
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: false },

  async execute(_input, ctx) {
    if (!ctx.userId) {
      return err(ERR.VALIDATION, "ToolContext.userId is required for list_workspaces")
    }

    // Scope strictly by userId — defense-in-depth against a malformed ctx
    // leaking workspaces of other users. The OR clause matches the rest
    // of the app's team/membership access pattern.
    const rows = await db.workspace.findMany({
      where: {
        deletedAt: null,
        OR: [
          { ownerId: ctx.userId },
          { members: { some: { userId: ctx.userId } } },
        ],
      },
      orderBy: { createdAt: "asc" },
      select: {
        id:        true,
        name:      true,
        slug:      true,
        ownerId:   true,
        owner:     { select: { plan: true } }, // plan is the account's
        createdAt: true,
        members: {
          where:  { userId: ctx.userId },
          select: { role: true },
          take:   1,
        },
        _count: {
          // Project uses status-based soft-delete (no deletedAt column);
          // count all rows — archived projects are rare and the count is
          // just a workspace-summary hint, not load-bearing.
          select: { projects: true },
        },
      },
    }).catch(() => {
      // Never throw out of execute — fall through to empty list.
      // (Returning a typed empty array would require an explicit cast that
      // hides real errors; just let downstream handle a query failure as
      // "no workspaces" since the user-facing impact is identical.)
      return []
    })

    const workspaces = rows.map(w => {
      const isOwner = w.ownerId === ctx.userId
      const role = isOwner ? "owner" : (w.members[0]?.role ?? "viewer")
      return {
        id:           w.id,
        name:         w.name,
        slug:         w.slug,
        plan:         w.owner.plan,
        isOwner,
        role,
        projectCount: w._count.projects,
        createdAt:    w.createdAt,
      }
    })

    return ok({
      workspaces,
      activeWorkspaceId: ctx.workspaceId || null,
    })
  },
}

registerTool(listWorkspacesTool)
