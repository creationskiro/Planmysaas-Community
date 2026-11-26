/**
 * Tool: `feature.update`
 *
 * Stages an update to ONE FeatureSpec row (by id). For multi-feature
 * regenerations use the upcoming `features.regenerate` tool which
 * batches via NovaTask. This tool is for surgical edits the user asks
 * about: "tighten the workflow on feature X", "add an edge case to Y."
 *
 * Defense-in-depth: re-verifies the FeatureSpec belongs to a version
 * within the caller's project (prevents cross-project ID guessing).
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import { stagePendingChange } from "@/lib/nova/pending-changes"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  featureId: z.string().min(5).max(100).describe("FeatureSpec.id from features.read"),
  // All editable fields, all optional.
  title:           z.string().min(1).max(200).optional(),
  purpose:         z.string().max(2000).optional(),
  actor:           z.string().max(100).optional(),
  workflow:        z.string().max(3000).optional(),
  inputs:          z.unknown().optional(),
  outputs:         z.unknown().optional(),
  validations:     z.unknown().optional(),
  rules:           z.unknown().optional(),
  states:          z.unknown().optional(),
  edgeCases:       z.unknown().optional(),
  adminControls:   z.unknown().optional(),
  analyticsEvents: z.unknown().optional(),
  permissions:     z.unknown().optional(),
  module:          z.string().max(100).optional(),
  order:           z.number().int().min(0).max(10_000).optional(),
}).strict().refine(
  (v) => Object.keys(v).filter(k => k !== "featureId").length > 0,
  { message: "Pass at least one field besides featureId to update." },
)

const OutputSchema = z.object({
  pendingChangeId: z.string(),
  changedFields:   z.array(z.string()),
  status:          z.literal("pending"),
  message:         z.string(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const featureUpdateTool: NovaTool<Input, Output> = {
  name: "feature.update",
  description:
    "Propose changes to ONE FeatureSpec by id. Pass featureId (from " +
    "features.read) plus only the fields you want to change. Use for " +
    "surgical edits to a single feature; for batch regeneration use a " +
    "regenerate tool instead. Stages as a pending change.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canWrite",
  intent:     "write",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId) return err(ERR.VALIDATION, "ToolContext.projectId is required")
    if (!ctx.sessionId) return err(ERR.UNAVAILABLE, "feature.update requires a chat session")

    const { featureId, ...changes } = input
    const changedFields = Object.keys(changes)

    // Defense-in-depth: confirm the spec is in a version belonging to
    // THIS project + non-deleted workspace.
    const spec = await db.featureSpec.findFirst({
      where: {
        id: featureId,
        featureSpecVersion: {
          project: {
            id:          ctx.projectId,
            workspaceId: ctx.workspaceId,
            workspace:   { deletedAt: null },
          },
        },
      },
    })

    if (!spec) {
      return err(ERR.NOT_FOUND, `FeatureSpec ${featureId} not found in this project`)
    }

    // No-op detection.
    const allMatch = changedFields.every(k => {
      const cur = (spec as Record<string, unknown>)[k]
      const next = (changes as Record<string, unknown>)[k]
      return JSON.stringify(cur) === JSON.stringify(next)
    })
    if (allMatch) {
      return err(ERR.VALIDATION, "Proposed values match existing feature; no change to stage.")
    }

    const oldValue: Record<string, unknown> = {}
    for (const k of changedFields) {
      oldValue[k] = (spec as Record<string, unknown>)[k] ?? null
    }

    const staged = await stagePendingChange({
      sessionId:   ctx.sessionId,
      projectId:   ctx.projectId,
      targetTable: "FeatureSpec",
      targetId:    featureId,
      op:          "update",
      oldValue,
      newValue:    changes as Record<string, unknown>,
    })

    return ok({
      pendingChangeId: staged.id,
      changedFields,
      status:          "pending" as const,
      message:
        `Staged update to feature "${spec.title}" (${changedFields.length} field(s)). ` +
        `User accepts at /pending.`,
    })
  },
}

registerTool(featureUpdateTool)
