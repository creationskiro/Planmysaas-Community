/**
 * Tool: `project.read`
 *
 * Returns the current project's core fields. Pure read — no DB writes,
 * no model calls, no credit charge. Always allowed for canRead.
 *
 * Security: defense-in-depth. The agent loop already verified ownership
 * at the route boundary before constructing ToolContext, but we re-scope
 * the query by `workspaceId` so a malformed context can't leak rows from
 * a different workspace.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

// ─── Schemas ───────────────────────────────────────────────────────────

const InputSchema = z.object({
  // No inputs — uses ctx.projectId. Empty schema documents that to the model.
}).strict()

const OutputSchema = z.object({
  id:              z.string(),
  name:            z.string(),
  category:        z.string().nullable(),
  status:          z.string(),
  description:     z.string().nullable(),
  projectType:     z.string().nullable(),
  targetPlatform:  z.unknown(),    // Json column — array of platform strings
  techStack:       z.unknown(),    // Json column — array of stack labels
  founderNotes:    z.string().nullable(),
  slug:            z.string().nullable(),
  createdAt:       z.date(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

// ─── Tool ──────────────────────────────────────────────────────────────

export const projectReadTool: NovaTool<Input, Output> = {
  name: "project.read",
  description:
    "Read the current project's core fields: id, name, category, status, " +
    "description, project type, target platforms, tech stack, founder notes, " +
    "slug, and creation date. Use this whenever you need general context " +
    "about the project the user is working on. Returns immediately; no cost.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(_input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for project.read")
    }

    // Defense in depth: scope by workspaceId AND require the parent
    // workspace to not be soft-deleted (audit fix #9.1 PII pattern).
    // Caller has already verified ownership at the route boundary, but
    // a wrong projectId in the context shouldn't leak across workspaces
    // or surface rows whose workspace is queued for purge.
    const project = await db.project.findFirst({
      where: {
        id: ctx.projectId,
        workspaceId: ctx.workspaceId,
        workspace: { deletedAt: null },
      },
      select: {
        id:             true,
        name:           true,
        category:       true,
        status:         true,
        description:    true,
        projectType:    true,
        targetPlatform: true,
        techStack:      true,
        founderNotes:   true,
        slug:           true,
        createdAt:      true,
      },
    })

    if (!project) {
      return err(
        ERR.NOT_FOUND,
        `Project ${ctx.projectId} not found or not accessible from this workspace`,
      )
    }

    return ok(project)
  },
}

// Side-effect register at module import (registry pattern from §2.2).
registerTool(projectReadTool)
