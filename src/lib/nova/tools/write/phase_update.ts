/**
 * Tool: `phase.update`
 *
 * Stages an update to ONE DevelopmentPhase row (by id). Same pattern as
 * feature.update — surgical edits, not bulk regeneration.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import { stagePendingChange } from "@/lib/nova/pending-changes"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  phaseId: z.string().min(5).max(100).describe("DevelopmentPhase.id from phases.read"),
  // Editable fields (phaseNumber + name require careful sequencing — kept editable
  // but UI should warn when changing phaseNumber).
  phaseNumber:      z.number().int().min(1).max(20).optional(),
  name:             z.string().min(1).max(120).optional(),
  description:      z.string().max(2000).optional(),
  milestones:       z.array(z.string().max(280)).max(20).optional(),
  dependencies:     z.array(z.string().max(280)).max(20).optional(),
  risks:            z.array(z.string().max(280)).max(20).optional(),
  definitionOfDone: z.array(z.string().max(280)).max(20).optional(),
  estimatedWeeks:   z.number().int().min(1).max(52).optional(),
}).strict().refine(
  (v) => Object.keys(v).filter(k => k !== "phaseId").length > 0,
  { message: "Pass at least one field besides phaseId to update." },
)

const OutputSchema = z.object({
  pendingChangeId: z.string(),
  changedFields:   z.array(z.string()),
  status:          z.literal("pending"),
  message:         z.string(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const phaseUpdateTool: NovaTool<Input, Output> = {
  name: "phase.update",
  description:
    "Propose changes to ONE DevelopmentPhase by id. Pass phaseId (from " +
    "phases.read) plus only the fields to change. Useful for re-scoping " +
    "a phase, adjusting estimated weeks, or refining milestones. Stages " +
    "as pending change. To rebuild the whole phase plan use a regenerate tool.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canWrite",
  intent:     "write",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId) return err(ERR.VALIDATION, "ToolContext.projectId is required")
    if (!ctx.sessionId) return err(ERR.UNAVAILABLE, "phase.update requires a chat session")

    const { phaseId, ...changes } = input
    const changedFields = Object.keys(changes)

    const phase = await db.developmentPhase.findFirst({
      where: {
        id: phaseId,
        phasePlanVersion: {
          project: {
            id:          ctx.projectId,
            workspaceId: ctx.workspaceId,
            workspace:   { deletedAt: null },
          },
        },
      },
    })

    if (!phase) {
      return err(ERR.NOT_FOUND, `DevelopmentPhase ${phaseId} not found in this project`)
    }

    const allMatch = changedFields.every(k => {
      const cur = (phase as Record<string, unknown>)[k]
      const next = (changes as Record<string, unknown>)[k]
      return JSON.stringify(cur) === JSON.stringify(next)
    })
    if (allMatch) {
      return err(ERR.VALIDATION, "Proposed values match existing phase; no change to stage.")
    }

    const oldValue: Record<string, unknown> = {}
    for (const k of changedFields) {
      oldValue[k] = (phase as Record<string, unknown>)[k] ?? null
    }

    const staged = await stagePendingChange({
      sessionId:   ctx.sessionId,
      projectId:   ctx.projectId,
      targetTable: "DevelopmentPhase",
      targetId:    phaseId,
      op:          "update",
      oldValue,
      newValue:    changes as Record<string, unknown>,
    })

    return ok({
      pendingChangeId: staged.id,
      changedFields,
      status:          "pending" as const,
      message:
        `Staged update to phase ${phase.phaseNumber} "${phase.name}" ` +
        `(${changedFields.length} field(s)). User accepts at /pending.`,
    })
  },
}

registerTool(phaseUpdateTool)
