/**
 * Tool: `prompts.read`
 *
 * Returns the LATEST PromptPack with all PromptPackItem rows (categories,
 * labels, content). The pack is what users copy-paste into Cursor / Claude
 * Code / Copilot to actually build their product.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  /** Optional: filter to a single category (case-insensitive exact match). */
  category: z.string().min(1).max(100).optional(),
}).strict()

const ItemSchema = z.object({
  id:       z.string(),
  category: z.string(),
  label:    z.string(),
  content:  z.string(),
  order:    z.number(),
})

const OutputSchema = z.object({
  id:             z.string(),
  versionTag:     z.string(),
  label:          z.string().nullable(),
  status:         z.string(),
  createdAt:      z.date(),
  items:          z.array(ItemSchema),
  itemCount:      z.number(),
  categoriesFound: z.array(z.string()),
}).nullable()

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const promptsReadTool: NovaTool<Input, Output> = {
  name: "prompts.read",
  description:
    "Read the latest PromptPack with all PromptPackItem rows (category, " +
    "label, content). The pack is what the founder copy-pastes into Cursor / " +
    "Claude Code / Copilot to build their product. Optionally filter by " +
    "category. Returns categoriesFound (full inventory even if filtered) and " +
    "itemCount. Null if no pack generated yet.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(input, ctx) {
    if (!ctx.projectId) {
      return err(ERR.VALIDATION, "ToolContext.projectId is required for prompts.read")
    }

    const pack = await db.promptPack.findFirst({
      where: {
        project: {
          id:          ctx.projectId,
          workspaceId: ctx.workspaceId,
          workspace:   { deletedAt: null },
        },
      },
      orderBy: { createdAt: "desc" },
      include: {
        items: {
          orderBy: { order: "asc" },
          ...(input.category
            ? { where: { category: { equals: input.category, mode: "insensitive" } } }
            : {}),
        },
      },
    })

    if (!pack) return ok(null)

    let categoriesFound: string[]
    if (input.category) {
      const allItems = await db.promptPackItem.findMany({
        where: { promptPackId: pack.id },
        select: { category: true },
      })
      categoriesFound = Array.from(new Set(allItems.map(i => i.category)))
    } else {
      categoriesFound = Array.from(new Set(pack.items.map(i => i.category)))
    }

    return ok({
      id:             pack.id,
      versionTag:     pack.versionTag,
      label:          pack.label,
      status:         pack.status,
      createdAt:      pack.createdAt,
      items:          pack.items,
      itemCount:      pack.items.length,
      categoriesFound,
    })
  },
}

registerTool(promptsReadTool)
