/**
 * Tool: `entity.list`
 *
 * The discovery half of entity.update. Without it the model has an id-shaped
 * hole: it can be told "mark that decision superseded" but has no way to learn
 * which row that is, or what the row's fields are called.
 *
 * Called with no entity it answers "here is everything you can edit in this
 * project, and how many of each there are" — which is also the honest answer
 * to a founder asking Nova what it can change.
 */

import { z } from "zod"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import { EDITABLE_ENTITIES, findEntity, entityKeys, delegateFor } from "@/lib/nova/entities/registry"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  entity: z.string().min(2).max(40).optional()
    .describe(`Which kind to list. Omit to see every kind with its count. One of: ${entityKeys().join(", ")}`),
  limit: z.number().int().min(1).max(100).optional()
    .describe("How many rows to return. Default 50."),
}).strict()

const OutputSchema = z.object({
  entity: z.string().nullable(),
  kinds: z.array(z.object({
    key: z.string(), label: z.string(), surface: z.string(),
    description: z.string(), count: z.number(),
  })).optional(),
  editableFields: z.array(z.string()).optional(),
  rows: z.array(z.record(z.string(), z.unknown())).optional(),
  message: z.string(),
})

type Input = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const entityListTool: NovaTool<Input, Output> = {
  name: "entity.list",
  description:
    "List what can be edited on the project's secondary surfaces (decisions, " +
    "initiatives, event flows, change requests, bugs, improvements, checklist " +
    "items, architecture nodes). Omit `entity` to see every kind and its count; " +
    "pass one to get rows with their ids and the field names entity.update takes.",
  inputSchema: InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent: "read",
  cost: { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: false },

  async execute(input, ctx) {
    if (!ctx.projectId) return err(ERR.VALIDATION, "ToolContext.projectId is required")
    const projectId = ctx.projectId

    // No entity named → the catalogue, with counts so the model can tell what
    // actually exists in this project rather than guessing from the menu.
    if (!input.entity) {
      const kinds = await Promise.all(
        EDITABLE_ENTITIES.map(async e => ({
          key: e.key,
          label: e.labelPlural,
          surface: e.surface,
          description: e.description,
          count: await delegateFor(e).count({ where: e.scope(projectId) }).catch(() => 0),
        })),
      )
      const populated = kinds.filter(k => k.count > 0)
      return ok({
        entity: null,
        kinds,
        message:
          populated.length > 0
            ? `This project has: ${populated.map(k => `${k.count} ${k.label.toLowerCase()}`).join(", ")}.`
            : "None of these surfaces have any records in this project yet.",
      })
    }

    const entity = findEntity(input.entity)
    if (!entity) {
      return err(ERR.VALIDATION, `Unknown entity "${input.entity}". Available: ${entityKeys().join(", ")}`)
    }

    const select: Record<string, boolean> = { id: true }
    for (const f of entity.listFields) select[f] = true

    const rows = await delegateFor(entity).findMany({
      where: entity.scope(projectId),
      select,
      orderBy: entity.orderBy ?? undefined,
      take: input.limit ?? 50,
    })

    return ok({
      entity: entity.key,
      editableFields: Object.keys(entity.fields),
      rows,
      message:
        rows.length === 0
          ? `No ${entity.labelPlural.toLowerCase()} in this project yet.`
          : `${rows.length} ${entity.labelPlural.toLowerCase()}: ` +
            rows.slice(0, 8).map((r: Record<string, any>) => entity.summarise(r)).join("; ") +
            (rows.length > 8 ? ` … and ${rows.length - 8} more.` : ""),
    })
  },
}

registerTool(entityListTool)
