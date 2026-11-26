/**
 * Tool: `definition.update`
 *
 * Stages an update (or create-if-absent) of the project's
 * ProductDefinition. Unlike ProjectIdea (free text), most ProductDefinition
 * fields are JSON arrays/objects — userRoles, coreModules, etc. — so the
 * input shape is loose. Validation runs at apply time via Prisma.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import { stagePendingChange } from "@/lib/nova/pending-changes"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  vision:           z.string().max(2000).optional(),
  valueProposition: z.string().max(2000).optional(),
  /** Array of role objects: { name, description? } — free shape, validated server-side. */
  userRoles:        z.array(z.unknown()).max(20).optional(),
  adminRoles:       z.array(z.unknown()).max(20).optional(),
  coreModules:      z.array(z.unknown()).max(40).optional(),
  advancedModules:  z.array(z.unknown()).max(40).optional(),
  successMetrics:   z.array(z.unknown()).max(20).optional(),
  nonGoals:         z.array(z.unknown()).max(20).optional(),
  differentiators:  z.array(z.unknown()).max(20).optional(),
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

export const definitionUpdateTool: NovaTool<Input, Output> = {
  name: "definition.update",
  description:
    "Propose changes to the ProductDefinition (vision, value proposition, " +
    "user/admin roles, core/advanced modules, success metrics, non-goals, " +
    "differentiators). Pass only the fields to change; partial updates " +
    "preserve other fields. Stages as pending change.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canWrite",
  intent:     "write",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId) return err(ERR.VALIDATION, "ToolContext.projectId is required")
    if (!ctx.sessionId) return err(ERR.UNAVAILABLE, "definition.update requires a chat session")

    const existing = await db.productDefinition.findFirst({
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
      const allMatch = changedFields.every(k => {
        const cur = (existing as Record<string, unknown>)[k]
        const next = (input as Record<string, unknown>)[k]
        return JSON.stringify(cur) === JSON.stringify(next)
      })
      if (allMatch) {
        return err(
          ERR.VALIDATION,
          "Proposed values are identical to current definition fields.",
        )
      }

      const oldValue: Record<string, unknown> = {}
      for (const k of changedFields) {
        oldValue[k] = (existing as Record<string, unknown>)[k] ?? null
      }

      const staged = await stagePendingChange({
        sessionId:   ctx.sessionId,
        projectId:   ctx.projectId,
        targetTable: "ProductDefinition",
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
        message:         `Staged update to ${changedFields.length} definition field(s).`,
      })
    }

    const staged = await stagePendingChange({
      sessionId:   ctx.sessionId,
      projectId:   ctx.projectId,
      targetTable: "ProductDefinition",
      op:          "create",
      newValue:    input as Record<string, unknown>,
    })

    return ok({
      pendingChangeId: staged.id,
      op:              "create" as const,
      changedFields,
      status:          "pending" as const,
      message:         `Staged creation of ProductDefinition with ${changedFields.length} field(s).`,
    })
  },
}

registerTool(definitionUpdateTool)
