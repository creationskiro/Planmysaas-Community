/**
 * Tool: `account.switch_workspace`
 *
 * Sets the user's active workspace cookie. After this runs, subsequent
 * server-rendered pages (sidebar, dashboard) anchor to the new workspace.
 *
 * Security model:
 *   - Delegates to `setActiveWorkspace()` in `src/lib/actions/workspace.ts`,
 *     which itself runs `getWorkspaceAccess()` — a workspace id the user
 *     can't access is silently no-op'd at that layer (defense-in-depth).
 *   - Tool still does its OWN access check first so it can return a
 *     structured error envelope to the model instead of silently failing.
 *   - userId comes from verified ctx, never from input.
 *
 * Credit charge: 0 — admin plumbing, not generative.
 *
 * `requireApproval: true` — switching workspace changes what the user
 * sees on every subsequent page load; HITL prompt before commit.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"
import { setActiveWorkspace } from "@/lib/actions/workspace"

// ─── Schemas ───────────────────────────────────────────────────────────

const InputSchema = z.object({
  workspaceId: z.string()
    .trim()
    .min(1, "workspaceId is required"),
}).strict()

const OutputSchema = z.object({
  workspaceId: z.string(),
  name:        z.string(),
  url:         z.string(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

// ─── Tool ──────────────────────────────────────────────────────────────

export const switchWorkspaceTool: NovaTool<Input, Output> = {
  name: "account.switch_workspace",
  description:
    "Set the user's active workspace by id. Use after `account.list_workspaces` " +
    "when the user picks one (\"switch to Acme\"). Verifies the user has " +
    "access — call list_workspaces first to confirm valid ids. Returns the " +
    "new workspace name + dashboard URL.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability:      "canRead",
  intent:          "write",
  requiresProject: false,
  requireApproval: true,
  cost:            { creditsCharged: 0 },
  annotations:     { readOnlyHint: false },

  async execute(input, ctx) {
    if (!ctx.userId) {
      return err(ERR.VALIDATION, "ToolContext.userId is required for switch_workspace")
    }

    // Pre-check access ourselves so we can return a clear error to the
    // model. setActiveWorkspace() also re-checks (belt-and-suspenders).
    const target = await db.workspace.findFirst({
      where: {
        id:        input.workspaceId,
        deletedAt: null,
        OR: [
          { ownerId: ctx.userId },
          { members: { some: { userId: ctx.userId } } },
        ],
      },
      select: { id: true, name: true },
    }).catch(() => null)

    if (!target) {
      return err(
        ERR.PERMISSION_DENIED,
        `No accessible workspace with id "${input.workspaceId}". Call account.list_workspaces first to see valid ids.`,
      )
    }

    // Set the cookie. setActiveWorkspace re-verifies access internally.
    await setActiveWorkspace(target.id)

    return ok({
      workspaceId: target.id,
      name:        target.name,
      url:         "/app/dashboard",
    })
  },
}

registerTool(switchWorkspaceTool)
