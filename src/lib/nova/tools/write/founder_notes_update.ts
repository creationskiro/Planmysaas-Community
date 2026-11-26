/**
 * Tool: `founder_notes.update`
 *
 * First STAGED write tool — proves the pending-change pipeline end-to-end.
 *
 * The model proposes new founderNotes; we stage it as a NovaPendingChange
 * row instead of committing immediately. The user reviews at /pending
 * (or via UI surfaced inline) and accepts/rejects.
 *
 * Why staged (vs. direct write):
 *   - Builds trust: nothing the model writes lands without review until
 *     the user explicitly raises HITL mode to full-auto for this tool.
 *   - Diff visibility: oldValue + newValue let the UI show before/after.
 *   - Reversibility: rejected change leaves DB unchanged.
 *
 * Capability: canWrite. Intent: "write" (so a permission tuple of
 * {read:"allow", write:"ask"} forces approval; default "allow" stages
 * silently then awaits review at the pending UI).
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import { stagePendingChange } from "@/lib/nova/pending-changes"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  /**
   * The new founder-notes text. Hard cap matches the existing 4000-char
   * Project.founderNotes column cap (settings UI also enforces this).
   * Pass empty string to clear.
   */
  notes: z.string().min(0).max(4000),
}).strict()

const OutputSchema = z.object({
  pendingChangeId: z.string(),
  oldNotes:        z.string().nullable(),
  newNotes:        z.string(),
  status:          z.literal("pending"),
  message:         z.string(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const founderNotesUpdateTool: NovaTool<Input, Output> = {
  name: "founder_notes.update",
  description:
    "Propose a change to the founder notes (the durable preferences Nova " +
    "respects on every call — analog of CLAUDE.md). The change is STAGED " +
    "as a pending change for the user to review and accept; nothing is " +
    "written to the project until they confirm. Returns the pendingChangeId " +
    "+ a summary the user can decide on. Always confirm with the user " +
    "WHAT you're about to propose before calling this tool.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canWrite",
  intent:     "write",
  cost:       { creditsCharged: 0 },  // staging is cheap; charge happens on apply (later)
  annotations: { readOnlyHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required")
    }
    if (!ctx.sessionId) {
      return err(
        ERR.UNAVAILABLE,
        "founder_notes.update requires a chat session (sessionId). " +
        "Direct API calls without a session can't stage pending changes.",
      )
    }

    // Pull current value for the diff snapshot — defense-in-depth scope
    // by workspace.
    const project = await db.project.findFirst({
      where: {
        id:          ctx.projectId,
        workspaceId: ctx.workspaceId,
        workspace:   { deletedAt: null },
      },
      select: { id: true, founderNotes: true },
    })

    if (!project) {
      return err(ERR.NOT_FOUND, `Project ${ctx.projectId} not found`)
    }

    // Identical content → no-op (avoid noise pending changes).
    const trimmed = input.notes.trim()
    const current = (project.founderNotes ?? "").trim()
    if (trimmed === current) {
      return err(
        ERR.VALIDATION,
        "Proposed notes are identical to current; no change to stage.",
        { retryable: false },
      )
    }

    // Stage the change. Apply runs later via /pending UI or the
    // apply API (#5.3).
    const staged = await stagePendingChange({
      sessionId:   ctx.sessionId,
      projectId:   project.id,
      targetTable: "Project",
      targetId:    project.id,
      op:          "update",
      oldValue:    { founderNotes: project.founderNotes },
      newValue:    { founderNotes: trimmed.length > 0 ? trimmed : null },
    })

    return ok({
      pendingChangeId: staged.id,
      oldNotes:        project.founderNotes,
      newNotes:        trimmed,
      status:          "pending" as const,
      message:
        "Staged. The user must accept this at /pending before the project " +
        "is updated. Tell the user briefly what changed and ask them to confirm.",
    })
  },
}

registerTool(founderNotesUpdateTool)
