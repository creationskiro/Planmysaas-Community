/**
 * Tool: `entity.create`
 *
 * Lets Nova write a record where one does not exist yet — a bug the founder
 * just described, a piece of feedback they pasted in, an improvement they
 * asked for, a decision they made out loud.
 *
 * This is what makes the backlog usable from a conversation. Until now Nova
 * could edit records and could not open one, so "log that as a bug" had no
 * answer: the founder had to leave the chat, find the right tab, and retype
 * what they had just said.
 *
 * Same safety as entity.update, for the same reasons: the registry is the
 * allowlist of tables and columns, and nothing is written here — the new
 * record is staged as a NovaPendingChange for the founder to accept.
 */

import { z } from "zod"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import { stagePendingChange } from "@/lib/nova/pending-changes"
import { findEntity, entityKeys, patchSchema, EDITABLE_ENTITIES } from "@/lib/nova/entities/registry"
import type { NovaTool } from "../types"

/** Records it makes sense to open from a conversation. Editing an existing
 *  architecture node is reasonable; conjuring a new one mid-chat is not, so
 *  creation is deliberately narrower than editing. */
const CREATABLE = new Set(["feedback", "bug", "improvement", "change_request", "decision", "initiative", "checklist_item"])

const InputSchema = z.object({
  entity: z.string().min(2).max(40)
    .describe(`What to open. One of: ${[...CREATABLE].join(", ")}`),
  values: z.record(z.string(), z.unknown())
    .describe("The new record's fields. A title is always required."),
}).strict()

const OutputSchema = z.object({
  pendingChangeId: z.string(),
  entity:          z.string(),
  status:          z.literal("pending"),
  message:         z.string(),
})

type Input = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const entityCreateTool: NovaTool<Input, Output> = {
  name: "entity.create",
  description:
    "Open a new record from the conversation — " +
    EDITABLE_ENTITIES.filter(e => CREATABLE.has(e.key)).map(e => `${e.key} (${e.surface})`).join(", ") +
    ". Use when the user describes something that should be written down: a bug, " +
    "a piece of feedback, an improvement, a change they want. Stages it for the " +
    "user to accept — it does not write.",
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  capability: "canWrite",
  intent: "write",
  cost: { creditsCharged: 0 },
  annotations: { readOnlyHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId) return err(ERR.VALIDATION, "ToolContext.projectId is required")
    if (!ctx.sessionId) return err(ERR.UNAVAILABLE, "entity.create requires a chat session")

    if (!CREATABLE.has(input.entity)) {
      return err(
        ERR.VALIDATION,
        `Cannot open a new "${input.entity}" from chat. Creatable: ${[...CREATABLE].join(", ")}.`,
      )
    }
    const entity = findEntity(input.entity)
    if (!entity) {
      return err(ERR.VALIDATION, `Unknown entity "${input.entity}". Available: ${entityKeys().join(", ")}`)
    }

    const parsed = patchSchema(entity).safeParse(input.values)
    if (!parsed.success) {
      const detail = parsed.error.issues.map(i => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ")
      return err(
        ERR.VALIDATION,
        `Invalid values for ${entity.key}. Fields are: ${Object.keys(entity.fields).join(", ")}. ${detail}`,
      )
    }
    const values = parsed.data as Record<string, unknown>

    // Every one of these surfaces lists records by a name; one without a name
    // is a blank row the founder has to open to identify.
    const nameField = "title" in entity.fields ? "title" : "name" in entity.fields ? "name" : "label"
    if (!values[nameField] || typeof values[nameField] !== "string") {
      return err(ERR.VALIDATION, `A ${entity.label.toLowerCase()} needs a ${nameField}.`)
    }

    const staged = await stagePendingChange({
      sessionId:   ctx.sessionId,
      projectId:   ctx.projectId,
      targetTable: entity.table,
      op:          "create",
      oldValue:    null,
      newValue:    values,
    })

    return ok({
      pendingChangeId: staged.id,
      entity:          entity.key,
      status:          "pending" as const,
      message:
        `Staged a new ${entity.label.toLowerCase()}: "${values[nameField]}". ` +
        `The user accepts it at /pending, and it then appears under ${entity.surface}.`,
    })
  },
}

registerTool(entityCreateTool)
