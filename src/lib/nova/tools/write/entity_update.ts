/**
 * Tool: `entity.update`
 *
 * One tool for every surface declared in src/lib/nova/entities/registry.ts —
 * decisions, initiatives, event flows, change requests, bugs, improvements,
 * checklist items and architecture nodes today, and whatever is added to that
 * registry tomorrow without touching this file.
 *
 * It exists because the alternative was fifteen more copies of feature.update.
 * The surfaces that had no Nova tool at all were not hard to support; they were
 * simply never worth 129 lines each, so a founder asking Nova to "mark that
 * decision superseded" got nothing.
 *
 * The safety story is unchanged from the hand-written tools:
 *   • the registry is an allowlist of tables and columns — nothing else is
 *     reachable, whatever the model asks for;
 *   • the row is re-fetched through the entity's project scope before
 *     anything is staged, so an id guessed from another workspace is a
 *     not-found, not a write;
 *   • and nothing is written here either way. The change is staged as a
 *     NovaPendingChange for the founder to accept or reject at /pending.
 */

import { z } from "zod"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import { stagePendingChange } from "@/lib/nova/pending-changes"
import { findEntity, entityKeys, patchSchema, delegateFor, EDITABLE_ENTITIES } from "@/lib/nova/entities/registry"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  entity: z.string().min(2).max(40)
    .describe(`What kind of thing to edit. One of: ${entityKeys().join(", ")}`),
  id: z.string().min(5).max(100)
    .describe("Row id, from entity.list"),
  changes: z.record(z.string(), z.unknown())
    .describe("Only the fields to change. Field names come from entity.list."),
}).strict()

const OutputSchema = z.object({
  pendingChangeId: z.string(),
  entity:          z.string(),
  changedFields:   z.array(z.string()),
  status:          z.literal("pending"),
  message:         z.string(),
})

type Input = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const entityUpdateTool: NovaTool<Input, Output> = {
  name: "entity.update",
  description:
    "Propose a change to one record on any project surface that is not covered " +
    "by a dedicated tool: " +
    EDITABLE_ENTITIES.map(e => `${e.key} (${e.surface})`).join(", ") +
    ". Call entity.list first to get the id and the field names. Stages the " +
    "change for the user to accept — it does not write.",
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  capability: "canWrite",
  intent: "write",
  cost: { creditsCharged: 0 },
  annotations: { readOnlyHint: false, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId) return err(ERR.VALIDATION, "ToolContext.projectId is required")
    if (!ctx.sessionId) return err(ERR.UNAVAILABLE, "entity.update requires a chat session")

    const entity = findEntity(input.entity)
    if (!entity) {
      return err(ERR.VALIDATION, `Unknown entity "${input.entity}". Available: ${entityKeys().join(", ")}`)
    }

    // The registry decides what may be written. Unknown keys are rejected
    // rather than dropped, so the model is told it asked for something that
    // does not exist instead of silently getting a partial edit.
    const parsed = patchSchema(entity).safeParse(input.changes)
    if (!parsed.success) {
      const detail = parsed.error.issues
        .map(i => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ")
      return err(
        ERR.VALIDATION,
        `Invalid changes for ${entity.key}. Editable fields are: ` +
        `${Object.keys(entity.fields).join(", ")}. ${detail}`,
      )
    }

    const changes = parsed.data as Record<string, unknown>
    const changedFields = Object.keys(changes)
    if (changedFields.length === 0) {
      return err(ERR.VALIDATION, "Pass at least one field to change.")
    }

    const current = await delegateFor(entity).findFirst({
      where: entity.scope(ctx.projectId, input.id),
    })
    if (!current) {
      return err(ERR.NOT_FOUND, `No ${entity.label.toLowerCase()} ${input.id} in this project`)
    }

    const allMatch = changedFields.every(
      k => JSON.stringify(current[k]) === JSON.stringify(changes[k]),
    )
    if (allMatch) {
      return err(ERR.VALIDATION, `Proposed values match the existing ${entity.label.toLowerCase()}; nothing to stage.`)
    }

    const oldValue: Record<string, unknown> = {}
    for (const k of changedFields) oldValue[k] = current[k] ?? null

    const staged = await stagePendingChange({
      sessionId:   ctx.sessionId,
      projectId:   ctx.projectId,
      targetTable: entity.table,
      targetId:    input.id,
      op:          "update",
      oldValue,
      newValue:    changes,
    })

    return ok({
      pendingChangeId: staged.id,
      entity:          entity.key,
      changedFields,
      status:          "pending" as const,
      message:
        `Staged ${changedFields.length} change(s) to ${entity.label.toLowerCase()} ` +
        `"${entity.summarise(current)}". The user accepts or rejects it at /pending, ` +
        `and it shows under ${entity.surface} once accepted.`,
    })
  },
}

registerTool(entityUpdateTool)
