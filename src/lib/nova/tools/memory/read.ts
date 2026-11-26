/**
 * Tool: `memory.read`
 *
 * v0 implementation — simple recency + filter retrieval. The full hybrid
 * (pgvector + tsvector + entity boost) per spec §15.3 lands in P1 once
 * pgvector is set up on the DB. For now: filter by scope + kind, sort by
 * recency, cap.
 *
 * Default scope returns project + workspace + user-level memories so the
 * model gets full personalization signal in one call.
 */

import { z } from "zod"
import { db } from "@/lib/db"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  /**
   * Filter by memory kind. Default returns ALL kinds so the model gets
   * facts + preferences + decisions + founder notes + summaries together.
   */
  kinds: z
    .array(z.enum(["fact", "preference", "decision", "founder_note", "summary"]))
    .optional(),
  /**
   * Optional substring match on content (case-insensitive). For v0 this
   * is plain SQL LIKE — pgvector + BM25 land in P1.
   */
  query: z.string().min(1).max(200).optional(),
  /** Cap on rows returned. */
  limit: z.number().int().min(1).max(50).default(15),
}).strict()

const MemSchema = z.object({
  id:         z.string(),
  kind:       z.string(),
  key:        z.string().nullable(),
  content:    z.string(),
  scope:      z.string(),
  scopeId:    z.string().nullable(),
  agentId:    z.string().nullable(),
  createdAt:  z.date(),
  updatedAt:  z.date(),
  expiresAt:  z.date().nullable(),
})

const OutputSchema = z.object({
  memories: z.array(MemSchema),
  count:    z.number(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const memoryReadTool: NovaTool<Input, Output> = {
  name: "memory.read",
  description:
    "Read durable memories scoped to the current user, workspace, and " +
    "project. Returns founder notes, facts, preferences, decisions, and " +
    "rolling summaries from past sessions. Use this BEFORE proposing " +
    "changes so suggestions respect prior decisions and stated preferences. " +
    "Pass `kinds` to filter (default: all) or `query` for a substring match.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: true },

  async execute(input, ctx) {
    // Triple-tag filter (§15.1): match memories scoped to ANY of:
    //   - this user (across all of their projects)
    //   - this workspace (workspace-wide notes)
    //   - this project (project-specific)
    // PLUS not-expired.
    const now = new Date()
    const scopes: Array<{ scope: string; scopeId: string | null }> = [
      { scope: "user",      scopeId: ctx.userId },
      { scope: "workspace", scopeId: ctx.workspaceId },
    ]
    if (ctx.projectId) scopes.push({ scope: "project", scopeId: ctx.projectId })

    try {
      const rows = await db.novaMemory.findMany({
        where: {
          AND: [
            { OR: scopes },
            { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
            ...(input.kinds && input.kinds.length > 0
              ? [{ kind: { in: input.kinds } }]
              : []),
            ...(input.query
              ? [{ content: { contains: input.query, mode: "insensitive" as const } }]
              : []),
          ],
        },
        orderBy: { updatedAt: "desc" },
        take: input.limit,
        select: {
          id: true, kind: true, key: true, content: true,
          scope: true, scopeId: true, agentId: true,
          createdAt: true, updatedAt: true, expiresAt: true,
        },
      })
      return ok({ memories: rows, count: rows.length })
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "memory.read failed"
      return err(ERR.INTERNAL, msg, { retryable: true })
    }
  },
}

registerTool(memoryReadTool)
