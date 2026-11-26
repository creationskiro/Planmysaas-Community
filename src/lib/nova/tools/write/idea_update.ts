/**
 * Tool: `idea.update`
 *
 * Stages an update (or create-if-absent) of the project's ProjectIdea.
 *
 * Idea has 1:1 with Project. If ProjectIdea row exists → "update" op
 * targeting its id. If not → "create" op (the apply router handles both).
 *
 * Field policy: every input field is optional. Only fields the model
 * actually passes are staged in newValue (so a partial update doesn't
 * accidentally clobber other fields). Hard caps mirror the existing
 * route in src/app/api/projects/[id]/idea/* to keep DB + prompt in sync.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import { stagePendingChange } from "@/lib/nova/pending-changes"
import type { NovaTool } from "../types"

// ─── Schema (all optional; pass only fields you intend to change) ────

const InputSchema = z.object({
  oneLineSummary:    z.string().max(280).optional(),
  problemStatement:  z.string().max(2000).optional(),
  targetAudience:    z.string().max(1000).optional(),
  businessModel:     z.string().max(1000).optional(),
  keyFeatures:       z.array(z.string().max(160)).max(20).optional(),
  founderRules:      z.string().max(3000).optional(),
  productGoal:       z.string().max(1000).optional(),
  mainUserAction:    z.string().max(280).optional(),
  geoMarket:         z.string().max(280).optional(),
  constraints:       z.string().max(2000).optional(),
  designDirection:   z.string().max(1000).optional(),
  userRoles:         z.string().max(1000).optional(),
  integrations:      z.string().max(1000).optional(),
  competitors:       z.string().max(2000).optional(),
  successCriteria:   z.string().max(1000).optional(),
  antiGoals:         z.string().max(1000).optional(),
  notes:             z.string().max(3000).optional(),
}).strict().refine(
  (v) => Object.keys(v).length > 0,
  { message: "Pass at least one field to update." },
)

const OutputSchema = z.object({
  pendingChangeId: z.string(),
  op:              z.enum(["create", "update"]),
  changedFields:   z.array(z.string()),
  status:          z.literal("pending"),
  message:         z.string(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

// ─── Tool ──────────────────────────────────────────────────────────────

export const ideaUpdateTool: NovaTool<Input, Output> = {
  name: "idea.update",
  description:
    "Propose changes to the project idea (problem, audience, business " +
    "model, key features, constraints, etc). Pass ONLY the fields you " +
    "intend to change — partial update preserves other fields. Stages " +
    "as a pending change for the user to accept/reject. Always tell the " +
    "user what you're about to propose first; don't surprise them.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canWrite",
  intent:     "write",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId) return err(ERR.VALIDATION, "ToolContext.projectId is required")
    if (!ctx.sessionId) return err(ERR.UNAVAILABLE, "idea.update requires a chat session")

    // Pull the existing row (if any) for diff snapshot.
    const existing = await db.projectIdea.findFirst({
      where: {
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
    })

    const changedFields = Object.keys(input)

    if (existing) {
      // No-op detection: every passed field already matches existing value.
      const allMatch = changedFields.every(k => {
        const cur = (existing as Record<string, unknown>)[k]
        const next = (input as Record<string, unknown>)[k]
        return JSON.stringify(cur) === JSON.stringify(next)
      })
      if (allMatch) {
        return err(
          ERR.VALIDATION,
          "Proposed values are identical to current idea fields; no change to stage.",
        )
      }

      const oldValue: Record<string, unknown> = {}
      for (const k of changedFields) {
        oldValue[k] = (existing as Record<string, unknown>)[k] ?? null
      }

      const staged = await stagePendingChange({
        sessionId:   ctx.sessionId,
        projectId:   ctx.projectId,
        targetTable: "ProjectIdea",
        targetId:    existing.id,
        op:          "update",
        oldValue,
        newValue:    input as Record<string, unknown>,
      })

      return ok({
        pendingChangeId: staged.id,
        op:              "update" as const,
        changedFields,
        status:          "pending" as const,
        message:
          `Staged update to ${changedFields.length} idea field(s). ` +
          `User must accept at /pending. Tell them which fields will change.`,
      })
    }

    // No idea row yet → propose create.
    const staged = await stagePendingChange({
      sessionId:   ctx.sessionId,
      projectId:   ctx.projectId,
      targetTable: "ProjectIdea",
      op:          "create",
      newValue:    input as Record<string, unknown>,
    })

    return ok({
      pendingChangeId: staged.id,
      op:              "create" as const,
      changedFields,
      status:          "pending" as const,
      message:
        `Staged creation of new ProjectIdea with ${changedFields.length} field(s). ` +
        `User must accept at /pending.`,
    })
  },
}

registerTool(ideaUpdateTool)
