/**
 * Tool: `memory.search`
 *
 * Semantic retrieval over NovaMemory via pgvector cosine similarity.
 * Replaces the LIKE-substring path that v0 `memory.read` used for the
 * `query` param — but we keep `memory.read` alongside (kind/scope filter
 * + recency) so callers can still do exact-recency queries.
 *
 * When to use which:
 *   - `memory.read`   — "give me the latest 5 founder notes"
 *                       (filter + recency, no embedding)
 *   - `memory.search` — "what patterns / examples are relevant to
 *                       'agentic SaaS for solo founders'?"
 *                       (semantic across system + user + workspace + project)
 *
 * Output identical shape to memory.read so the model can swap calls
 * without re-learning. Adds a `similarity` 0..1 score per row.
 */

import { z } from "zod"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"
import { searchForGeneration } from "../../memory/search"

const InputSchema = z.object({
  /** Free-form query string. Will be embedded server-side. */
  query: z.string().min(3).max(500),

  /**
   * Optional kind filter. Most useful values:
   *   - "pattern"      — validated pattern from src/data/patterns.ts
   *   - "exemplar"     — published 80+ scored Project blueprint
   *   - "anti_pattern" — failure cause (avoid this)
   *   - "case_success" — public success case study
   *   - "lesson"       — past lesson from this workspace
   *   - "decision" / "preference" / "founder_note" — personal context
   * Pass [] or omit for all kinds.
   */
  kinds: z
    .array(z.enum([
      "fact", "preference", "decision", "founder_note", "summary",
      "pattern", "exemplar", "anti_pattern", "case_success", "lesson",
    ]))
    .optional(),

  /** 1-15 results. Default 5 — prompt-budget aware. */
  limit: z.number().int().min(1).max(15).default(5),

  /** Cosine sim floor (0-1). Default 0.25 — drops noisy near-zero matches. */
  minSimilarity: z.number().min(0).max(1).optional(),
}).strict()

const HitSchema = z.object({
  id:         z.string(),
  kind:       z.string(),
  content:    z.string(),
  scope:      z.string(),
  scopeId:    z.string().nullable(),
  similarity: z.number(),
  source:     z.string().nullable(),
  createdAt:  z.date(),
})

const OutputSchema = z.object({
  hits:  z.array(HitSchema),
  count: z.number(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const memorySearchTool: NovaTool<Input, Output> = {
  name: "memory.search",
  description:
    "Semantic search across the corpus: validated patterns, exemplar 80+ scored blueprints, " +
    "anti-patterns (causes of failure), success case studies, and personal context (founder " +
    "notes, decisions, preferences) for the current user/workspace/project. Use this BEFORE " +
    "generating any plan stage so the output is grounded in real validated examples instead " +
    "of generic AI scaffolding. Pass `kinds` to focus retrieval (e.g. ['pattern','exemplar'] " +
    "for architecture inspiration; ['anti_pattern'] for risk analysis).",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  // Embedding cost is real but tiny (~$0.000002 per call). Chargeable per
  // session ledger, not per call.
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: false },

  async execute(input, ctx) {
    try {
      const hits = await searchForGeneration({
        query:         input.query,
        userId:        ctx.userId,
        workspaceId:   ctx.workspaceId,
        projectId:     ctx.projectId ?? null,
        kinds:         input.kinds,
        limit:         input.limit,
        minSimilarity: input.minSimilarity,
      })

      return ok({
        hits: hits.map(h => ({
          id:         h.id,
          kind:       h.kind,
          content:    h.content,
          scope:      h.scope,
          scopeId:    h.scopeId,
          similarity: h.similarity,
          source:     typeof h.metadata?.source === "string" ? h.metadata.source : null,
          createdAt:  h.createdAt,
        })),
        count: hits.length,
      })
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "memory.search failed"
      return err(ERR.INTERNAL, msg, { retryable: true })
    }
  },
}

registerTool(memorySearchTool)
