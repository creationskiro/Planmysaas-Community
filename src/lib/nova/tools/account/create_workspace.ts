/**
 * Tool: `account.create_workspace`
 *
 * Creates a new workspace owned by the current user. Mirrors the logic
 * in `POST /api/workspaces` so behavior stays consistent (slug uniqueness,
 * atomic workspace + workspaceMember row creation, mode normalization,
 * 0 starting credits for non-primary workspaces).
 *
 * Security model:
 *   - `ownerId` is set from `ctx.userId` (verified upstream by the chat
 *     route's session check). NEVER accepted from the model — even if the
 *     model invents a userId, the database `ownerId` is sourced from ctx.
 *   - Slug collision avoided by appending `-N` counter — same pattern the
 *     web endpoint uses.
 *   - Transaction creates workspace + WorkspaceMember atomically so the
 *     invariant "every workspace has at least one member row at birth"
 *     holds even if the request half-fails.
 *   - Tool requires user to be authenticated; userId comes from the
 *     verified JWT, not from any input.
 *
 * Credit charge: 0 — per user request, "create workspace" is admin
 * plumbing not generative AI work, so it's free.
 *
 * `requiresProject: false` — works in casual chat (no project context).
 *
 * `requireApproval: true` — creates persistent state (a new workspace
 * row + membership) so HITL prompts the user before commit even in
 * full-auto mode.
 */

import { z } from "zod"
import { db } from "@/lib/db"

import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"
import { slugify } from "@/lib/utils"
import { asWorkspaceMode } from "@/lib/workspaces/types"

// ─── Schemas ───────────────────────────────────────────────────────────

const InputSchema = z.object({
  name: z.string()
    .trim()
    .min(1, "Workspace name is required")
    .max(80, "Workspace name must be 80 characters or less"),
  /**
   * Optional workspace type. Accepts canonical mode strings ("solo",
   * "startup", "agency", "enterprise") OR human labels from the onboarding
   * picker ("Personal / Solo", "Startup Team", "Agency", "Corporate Team").
   * Both go through `asWorkspaceMode()` for normalization.
   */
  type: z.string().optional(),
}).strict()

const OutputSchema = z.object({
  id:        z.string(),
  name:      z.string(),
  slug:      z.string(),
  mode:      z.string(),
  ownerId:   z.string(),
  createdAt: z.date(),
  /** Friendly URL the user can navigate to immediately. */
  url:       z.string(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

// ─── Tool ──────────────────────────────────────────────────────────────

export const createWorkspaceTool: NovaTool<Input, Output> = {
  name: "account.create_workspace",
  description:
    "Create a new workspace owned by the current user. Use this when " +
    "the user explicitly asks to create / set up a new workspace " +
    "(e.g. \"create a workspace called Acme\"). Confirm the name and " +
    "type with the user FIRST before calling — this writes to the database. " +
    "Returns the new workspace's id, slug, and dashboard URL on success. " +
    "No AI work — a plain account action.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability:      "canRead",   // Any logged-in user can create their own workspace
  intent:          "write",
  requiresProject: false,
  requireApproval: true,         // HITL approval before persistent state mutation
  cost:            { creditsCharged: 0 },
  annotations:     { readOnlyHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.userId) {
      return err(ERR.VALIDATION, "ToolContext.userId is required for create_workspace")
    }

    const trimmed = input.name.trim()
    if (!trimmed) {
      return err(ERR.VALIDATION, "Workspace name is empty after trim")
    }

    // Normalize the mode (label or canonical → canonical).
    const mode = asWorkspaceMode(input.type ?? "solo")

    // Slug collision avoidance — match the web endpoint's pattern.
    const baseSlug = slugify(trimmed)
    let slug = baseSlug
    let counter = 1
    // Cap retries so a runaway loop can't lock the DB; 100 attempts is
    // way more than any realistic name collision count.
    while (counter < 100) {
      const taken = await db.workspace.findUnique({ where: { slug }, select: { id: true } }).catch(() => null)
      if (!taken) break
      slug = `${baseSlug}-${counter++}`
    }
    if (counter >= 100) {
      return err(ERR.INTERNAL, "Could not find a free workspace slug after 100 attempts")
    }

    // Atomic create: workspace + initial member row in one transaction.
    // Mirrors POST /api/workspaces invariant — every workspace ships with
    // at least one member row at birth.
    try {
      const workspace = await db.$transaction(async tx => {
        const ws = await tx.workspace.create({
          data: {
            name:    trimmed,
            slug,
            ownerId: ctx.userId,    // Sourced from verified ctx, NEVER from input
            mode,
            // Credits and plan are the account's (lib/billing/account.ts) — a
            // new workspace brings no balance of its own.
          },
        })
        await tx.workspaceMember.create({
          data: {
            workspaceId: ws.id,
            userId:      ctx.userId,
            role:        "owner",
          },
        })
        return ws
      })

      return ok({
        id:        workspace.id,
        name:      workspace.name,
        slug:      workspace.slug,
        mode:      workspace.mode,
        ownerId:   workspace.ownerId,
        createdAt: workspace.createdAt,
        url:       `/app/dashboard?workspace=${workspace.id}`,
      })
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      return err(ERR.INTERNAL, `Failed to create workspace: ${msg}`)
    }
  },
}

registerTool(createWorkspaceTool)
