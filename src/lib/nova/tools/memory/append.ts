/**
 * Tool: `memory.append`
 *
 * v0 implementation — literal-store only (no LLM-extract / `infer:true`
 * mode yet, that lands in P1 with the dedicated lesson-extractor agent).
 * Caps content at 2,000 chars per spec §15.1.
 *
 * Default scope = project (most useful for in-conversation note-taking).
 * For workspace-wide or user-wide notes pass `scope` explicitly.
 *
 * Capability: canWrite — anyone with edit access can save notes.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"
import { embedAndStore } from "../../memory/corpus"

const InputSchema = z.object({
  /** Free-text content. Hard cap 2,000 chars (spec §15.1). */
  content: z.string().min(3).max(2000),
  /** Memory kind classification. */
  kind: z.enum(["fact", "preference", "decision", "summary"]).default("fact"),
  /** Optional dedup key — if set, upserts instead of inserts. */
  key: z.string().min(1).max(80).optional(),
  /**
   * Scope. Defaults to "project" so chat-driven notes attach to the
   * current project. Pass "workspace" or "user" to widen.
   */
  scope: z.enum(["project", "workspace", "user"]).default("project"),
  /** Optional TTL in days. Default null = never expires. */
  ttlDays: z.number().int().min(1).max(365).optional(),
}).strict()

const OutputSchema = z.object({
  id:        z.string(),
  kind:      z.string(),
  key:       z.string().nullable(),
  content:   z.string(),
  scope:     z.string(),
  scopeId:   z.string().nullable(),
  upserted:  z.boolean().describe("True if dedup'd by key, false if new row."),
  expiresAt: z.date().nullable(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const memoryAppendTool: NovaTool<Input, Output> = {
  name: "memory.append",
  description:
    "Save a durable memory to be available in future sessions. Use for: " +
    "facts the founder told you (kind:fact), expressed preferences " +
    "(kind:preference), decisions made (kind:decision), or summaries of " +
    "long discussions (kind:summary). Default scope is the current project. " +
    "Pass `key` to upsert (replace) instead of accumulating duplicates. " +
    "Optional `ttlDays` for self-expiring notes.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canWrite",
  intent:     "write",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: false, cacheableHint: false },

  async execute(input, ctx) {
    // Resolve scopeId from chosen scope.
    const scopeId =
      input.scope === "project"   ? ctx.projectId   :
      input.scope === "workspace" ? ctx.workspaceId :
      /* user */                    ctx.userId

    if (input.scope === "project" && !ctx.projectId) {
      return err(
        ERR.VALIDATION,
        "memory.append: scope='project' requires ToolContext.projectId",
      )
    }

    const expiresAt = input.ttlDays
      ? new Date(Date.now() + input.ttlDays * 86_400_000)
      : null

    try {
      // Upsert path: dedup by (scope, scopeId, key) when key provided.
      // Plain insert path: when no key, just create a new row.
      if (input.key) {
        // Manually do find-or-update because we don't have a composite
        // unique constraint on (scope, scopeId, key) and adding one
        // requires a migration. For v0 this is fine — read tools also
        // do per-row writes routinely.
        const existing = await db.novaMemory.findFirst({
          where: {
            scope:   input.scope,
            scopeId: scopeId ?? null,
            key:     input.key,
            userId:  ctx.userId,
          },
          select: { id: true },
        })

        const data = {
          userId:    ctx.userId,
          scope:     input.scope,
          scopeId:   scopeId ?? null,
          kind:      input.kind,
          key:       input.key,
          content:   input.content,
          expiresAt,
        }

        const row = existing
          ? await db.novaMemory.update({
              where: { id: existing.id },
              data:  { content: input.content, kind: input.kind, expiresAt },
            })
          : await db.novaMemory.create({ data })

        // v1: auto-embed so the row is immediately searchable. Best-effort —
        // an embedder failure is logged but doesn't fail the write (the
        // row still answers exact-recency queries via memory.read).
        await embedAndStore(row.id, row.content)

        return ok({
          id:        row.id,
          kind:      row.kind,
          key:       row.key,
          content:   row.content,
          scope:     row.scope,
          scopeId:   row.scopeId,
          upserted:  !!existing,
          expiresAt: row.expiresAt,
        })
      }

      const row = await db.novaMemory.create({
        data: {
          userId:    ctx.userId,
          scope:     input.scope,
          scopeId:   scopeId ?? null,
          kind:      input.kind,
          content:   input.content,
          expiresAt,
        },
      })

      // v1: auto-embed (see above).
      await embedAndStore(row.id, row.content)

      return ok({
        id:        row.id,
        kind:      row.kind,
        key:       row.key,
        content:   row.content,
        scope:     row.scope,
        scopeId:   row.scopeId,
        upserted:  false,
        expiresAt: row.expiresAt,
      })
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "memory.append failed"
      return err(ERR.INTERNAL, msg, { retryable: true })
    }
  },
}

registerTool(memoryAppendTool)
