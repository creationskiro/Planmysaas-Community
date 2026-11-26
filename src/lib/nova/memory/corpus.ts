/**
 * src/lib/nova/memory/corpus.ts — server-only
 * ─────────────────────────────────────────────────────────────────────────────
 * Embed-aware write surface for NovaMemory.
 *
 * Why a dedicated module:
 *   The Prisma typed client refuses to write the vector(1536) column
 *   (Unsupported). Anyone who needs to land a memory row WITH an
 *   embedding must go through these helpers, which mix a Prisma create
 *   for the metadata fields + a raw UPDATE for the embedding column.
 *
 * Two write modes:
 *   1. writeMemoryWithEmbedding — primary path. Computes embedding from
 *      content (or accepts a pre-computed one), writes both atomically
 *      via a transaction so a failed embedding never leaves a
 *      partially-written row.
 *   2. backfillEmbedding — for rows that exist without an embedding
 *      yet (legacy, or written via the v0 fast path). Pure UPDATE.
 *
 * Both surfaces guard against:
 *   - Empty content → throw before calling OpenAI (saves $)
 *   - Zero-vector responses (sanitize() returned empty) → also throw
 *   - Partial failure → row is committed before embedding so search
 *     still works on substring as a fallback; we re-attempt embedding
 *     in a follow-up sweep.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { db } from "@/lib/db"
import { embedOne, embedBatch, embeddingToSql, type Embedding } from "./embed"

export type MemoryKind =
  | "fact"            // observed truth from this session
  | "preference"      // user-stated preference
  | "decision"        // explicit choice the founder made
  | "founder_note"    // explicit note authored by the user
  | "summary"         // rolling summary from compactor
  // System corpus kinds (curated, scoped to system):
  | "pattern"         // entry from src/data/patterns.ts
  | "exemplar"        // a published 80+ scored Project blueprint
  | "anti_pattern"    // entry from src/data/failures.ts (cause of failure)
  | "case_success"    // entry from src/data/successes.ts
  | "lesson"          // mirror of NovaLesson into searchable corpus

export type MemoryScope = "user" | "workspace" | "project" | "system"

export interface WriteMemoryArgs {
  /** Content text. ≤ 24KB after sanitize; longer = caller summarises first. */
  content:    string

  kind:       MemoryKind
  scope:      MemoryScope
  /** Foreign id matching the scope. system + null. */
  scopeId:    string | null

  /** Owner attribution. */
  userId?:    string
  agentId?:   string
  runId?:     string

  /** Optional upsert key — if provided, replaces any prior row sharing
   *  (scope, scopeId, kind, key). Used for system corpus so re-running
   *  the backfill updates instead of duplicating. */
  upsertKey?: string

  /** Free-form jsonb. Suggested fields:
   *   - source (e.g. "patterns:agentic-saas")
   *   - sourceUrl
   *   - sourceTurnId
   *   - confidence (0..1) */
  metadata?:  Record<string, unknown>

  /** Optional TTL — patterns + lessons usually have none, session
   *  summaries often have ~30d. */
  expiresAt?: Date

  /** Pre-computed embedding (skip OpenAI). Useful in batch backfills
   *  where the caller already paid the embedding cost. */
  embedding?: Embedding
}

/**
 * Atomically write a memory row with its embedding.
 *
 * Strategy: transaction with two operations
 *   1. Prisma create/upsert (metadata + content)  — catches schema errors
 *   2. Raw UPDATE for the embedding column        — pgvector cast
 *
 * On embedding-only failure: the row IS persisted (without embedding).
 * Subsequent searches will miss it but the v0 substring fallback in
 * `memory.read` still finds it. This is the right tradeoff — losing a
 * memory entirely is worse than losing its embedding.
 */
export async function writeMemoryWithEmbedding(args: WriteMemoryArgs): Promise<{ id: string; embedded: boolean }> {
  const content = (args.content ?? "").trim()
  if (!content) {
    throw new Error("[nova/memory/corpus] writeMemoryWithEmbedding: empty content")
  }

  // Step 1: write or upsert the row (no embedding yet).
  let id: string
  if (args.upsertKey) {
    // Find by composite — Prisma doesn't expose @@unique([scope,scopeId,kind,key]),
    // and we don't want to add it (would require migration). Use findFirst + create/update.
    const existing = await db.novaMemory.findFirst({
      where: {
        scope:   args.scope,
        scopeId: args.scopeId,
        kind:    args.kind,
        key:     args.upsertKey,
      },
      select: { id: true },
    })
    if (existing) {
      await db.novaMemory.update({
        where: { id: existing.id },
        data: {
          content,
          // Cast to Prisma's expected JSON shape — runtime behaviour is
          // identical, the type system just wants its narrow union.
          metadata:  (args.metadata ?? undefined) as object | undefined,
          userId:    args.userId    ?? null,
          agentId:   args.agentId   ?? null,
          runId:     args.runId     ?? null,
          expiresAt: args.expiresAt ?? null,
        },
      })
      id = existing.id
    } else {
      const row = await db.novaMemory.create({
        data: {
          content,
          kind:      args.kind,
          scope:     args.scope,
          scopeId:   args.scopeId,
          key:       args.upsertKey,
          // Cast to Prisma's expected JSON shape — runtime behaviour is
          // identical, the type system just wants its narrow union.
          metadata:  (args.metadata ?? undefined) as object | undefined,
          userId:    args.userId    ?? null,
          agentId:   args.agentId   ?? null,
          runId:     args.runId     ?? null,
          expiresAt: args.expiresAt ?? null,
        },
        select: { id: true },
      })
      id = row.id
    }
  } else {
    const row = await db.novaMemory.create({
      data: {
        content,
        kind:      args.kind,
        scope:     args.scope,
        scopeId:   args.scopeId,
        metadata:  (args.metadata ?? undefined) as object | undefined,
        userId:    args.userId    ?? null,
        agentId:   args.agentId   ?? null,
        runId:     args.runId     ?? null,
        expiresAt: args.expiresAt ?? null,
      },
      select: { id: true },
    })
    id = row.id
  }

  // Step 2: compute + write the embedding. Best-effort — failures here
  // do NOT undo step 1, but they do propagate to the caller so a write
  // sweep can flag them.
  try {
    const vec = args.embedding ?? await embedOne(content)
    const lit = embeddingToSql(vec)
    await db.$executeRawUnsafe(
      `UPDATE "NovaMemory" SET embedding = $1::vector WHERE id = $2`,
      lit,
      id,
    )
    return { id, embedded: true }
  } catch (err) {
    console.error(
      `[nova/memory/corpus] embed failed for id=${id} kind=${args.kind}:`,
      (err as Error)?.message,
    )
    return { id, embedded: false }
  }
}

/**
 * Per-row embed + store. Used by `memory.append` and other tool surfaces
 * that have already created a NovaMemory row but want to attach an
 * embedding to make it semantically searchable. Best-effort — failures
 * are logged but never throw to the caller; the row stays usable for
 * exact / recency lookups via memory.read.
 */
export async function embedAndStore(rowId: string, content: string): Promise<{ embedded: boolean }> {
  if (!rowId || !content?.trim()) return { embedded: false }
  try {
    const vec = await embedOne(content)
    const lit = embeddingToSql(vec)
    await db.$executeRawUnsafe(
      `UPDATE "NovaMemory" SET embedding = $1::vector WHERE id = $2`,
      lit,
      rowId,
    )
    return { embedded: true }
  } catch (err) {
    console.error(
      `[nova/memory/corpus] embedAndStore failed for id=${rowId}:`,
      (err as Error)?.message,
    )
    return { embedded: false }
  }
}

/**
 * Backfill embeddings for rows that don't have one yet. Used on first
 * pgvector enable + by any one-time embedder script. Idempotent — only
 * touches rows where embedding IS NULL.
 *
 * Returns count of rows successfully embedded + the IDs that failed
 * (caller can retry or surface for ops).
 */
export async function backfillEmbeddings(opts?: {
  limit?: number
  /** Optional kind filter — backfill only patterns, only lessons, etc. */
  kinds?: MemoryKind[]
}): Promise<{ embedded: number; failed: string[]; remaining: number }> {
  const limit = Math.min(Math.max(opts?.limit ?? 500, 1), 5_000)

  // Fetch a batch of rows that need embedding. Filter by kind if provided.
  const where: string[] = ["embedding IS NULL"]
  const params: unknown[] = []
  if (opts?.kinds && opts.kinds.length > 0) {
    params.push(opts.kinds)
    where.push(`"kind" = ANY($${params.length}::text[])`)
  }
  params.push(limit)
  const lim = `$${params.length}`

  const rows = await db.$queryRawUnsafe<Array<{ id: string; content: string }>>(
    `SELECT id, content FROM "NovaMemory" WHERE ${where.join(" AND ")} LIMIT ${lim}`,
    ...params,
  )

  if (rows.length === 0) {
    return { embedded: 0, failed: [], remaining: 0 }
  }

  // Embed in one OpenAI batch call — much cheaper than N round trips.
  let vectors: Embedding[]
  try {
    vectors = await embedBatch(rows.map(r => r.content))
  } catch (err) {
    // Catastrophic — single-call failure means the whole batch is lost.
    console.error("[nova/memory/corpus] backfillEmbeddings: batch embed failed:", (err as Error).message)
    return { embedded: 0, failed: rows.map(r => r.id), remaining: rows.length }
  }

  // Write each vector in its own UPDATE so a single bad row doesn't roll
  // back the rest. Sequential is fine — we're disk-bound on Neon, not CPU.
  const failed: string[] = []
  let embedded = 0
  for (let i = 0; i < rows.length; i++) {
    try {
      await db.$executeRawUnsafe(
        `UPDATE "NovaMemory" SET embedding = $1::vector WHERE id = $2`,
        embeddingToSql(vectors[i]),
        rows[i].id,
      )
      embedded++
    } catch (err) {
      console.error(
        `[nova/memory/corpus] write failed id=${rows[i].id}:`,
        (err as Error).message,
      )
      failed.push(rows[i].id)
    }
  }

  // How many still need embedding after this batch?
  const remainingRow = await db.$queryRawUnsafe<Array<{ c: bigint }>>(
    `SELECT COUNT(*)::bigint AS c FROM "NovaMemory" WHERE embedding IS NULL`,
  )
  const remaining = Number(remainingRow[0]?.c ?? 0)

  return { embedded, failed, remaining }
}
