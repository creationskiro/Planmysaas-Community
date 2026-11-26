/**
 * Tool: `change_request.apply`
 *
 * The last link in the chain a founder actually wants: they say what they want
 * changed, Nova writes it down, and then it reaches the plan.
 *
 * Without this, Nova could open a change request and stop there — which is
 * exactly the dead end the backlog already had, just reached by conversation
 * instead of by clicking. This runs the same mechanism the "Apply to project"
 * button runs: work out which features, architecture nodes, decisions and
 * initiatives the change touches, and stage an edit to each.
 *
 * It stages; it does not write. Every proposed edit lands in the same review
 * queue with its own before/after, so the founder still decides.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import { applyChangeRequest } from "@/lib/change-requests/apply"
import type { ClientAction } from "../client-actions"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  changeRequestId: z.string().min(5).max(100)
    .describe("ChangeRequest id, from entity.list with entity=\"change_request\""),
}).strict()

const OutputSchema = z.object({
  staged:  z.number(),
  skipped: z.array(z.object({ target: z.string(), reason: z.string() })),
  message: z.string(),
  /** Takes the founder to the queue when there is something waiting there. */
  clientAction: z.custom<ClientAction>().optional(),
})

type Input = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const changeRequestApplyTool: NovaTool<Input, Output> = {
  name: "change_request.apply",
  description:
    "Work out what an approved change request means for the project and propose " +
    "the specific edits — to features, architecture nodes, decisions and " +
    "initiatives — that carry it out. Call after the user has agreed to a change " +
    "that exists as a change request. Stages the edits for the user to accept.",
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  capability: "canWrite",
  intent: "write",
  // One AI pass over the project's records, so it is not free the way a
  // staging-only tool is; the founder should be asked before it runs.
  requireApproval: true,
  cost: { creditsCharged: 0 },
  annotations: { readOnlyHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId) return err(ERR.VALIDATION, "ToolContext.projectId is required")
    if (!ctx.sessionId) return err(ERR.UNAVAILABLE, "change_request.apply requires a chat session")

    const cr = await db.changeRequest.findFirst({
      where: { id: input.changeRequestId, projectId: ctx.projectId },
      select: { id: true, title: true, status: true },
    })
    if (!cr) return err(ERR.NOT_FOUND, `No change request ${input.changeRequestId} in this project`)
    if (cr.status === "rejected") {
      return err(ERR.VALIDATION, `"${cr.title}" was rejected — reopen it before applying.`)
    }

    try {
      const result = await applyChangeRequest({
        projectId:       ctx.projectId,
        changeRequestId: cr.id,
        sessionId:       ctx.sessionId,
      })

      if (result.staged > 0) {
        await db.changeRequest.update({ where: { id: cr.id }, data: { status: "applied" } }).catch(() => null)
      }

      return ok({
        staged:  result.staged,
        skipped: result.skipped,
        message: result.summary,
        // Staging several edits and leaving the founder in the chat hides the
        // thing they now have to decide on. Only sent when there is one.
        ...(result.staged > 0
          ? {
              clientAction: {
                kind: "review" as const,
                href: `/app/projects/${ctx.projectId}/pending`,
                count: result.staged,
              },
            }
          : {}),
      })
    } catch (e: any) {
      return err(ERR.INTERNAL, e?.message ?? "Could not apply this change request")
    }
  },
}

registerTool(changeRequestApplyTool)
