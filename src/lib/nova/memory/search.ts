/**
 * src/lib/nova/memory/search.ts — server-only
 * ─────────────────────────────────────────────────────────────────────────────
 * Cosine-similarity retrieval over NovaMemory.embedding via raw SQL.
 *
 * Why raw SQL:
 *   Prisma's typed client doesn't natively support pgvector — the column
 *   is `vector(1536)` and Prisma sees `Unsupported`. Raw SQL is the only
 *   way to (a) write the embedding (b) ORDER BY cosine distance.
 *
 * Cursor's "follow imports" insight applied to plans:
 *   Search isn't just "find closest by meaning" — it's also a structured
 *   filter that scopes to (kind, scope, scopeId, expiresAt). The model
 *   asking for architecture inspiration shouldn't pull random user notes.
 *
 * Output shape mirrors what `memory.read` v0 returned, plus a `similarity`
 * score (0..1, higher = closer) so callers can dedupe / threshold.
 *
 * Performance:
 *   - HNSW index on `embedding vector_cosine_ops` (m=16, ef_construction=64)
 *     in pg = sub-100ms typical for top-K up to 50.
 *   - Pre-filter via WHERE on indexed columns (scope, kind, expiresAt)
 *     runs first so HNSW only ranks candidates that pass the policy.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { db } from "@/lib/db"
import { embedOne, embeddingToSql, type Embedding } from "./embed"

export interface MemorySearchArgs {
  /** Query string OR pre-computed embedding (skip the OpenAI roundtrip). */
  query?: string
  embedding?: Embedding

  /** Filter — by memory kind. Common: ["fact","preference","decision",
   *  "founder_note","summary","pattern","exemplar","anti_pattern","lesson"]. */
  kinds?: string[]

  /**
   * Scope filter. Pass any subset of:
   *   { scope: "user",      scopeId: userId      }
   *   { scope: "workspace", scopeId: workspaceId }
   *   { scope: "project",   scopeId: projectId   }
   *   { scope: "system",    scopeId: null        }   // patterns / curated corpus
   *
   * Default: empty array = no scope filter (system-only-style search).
   */
  scopes?: Array<{ scope: string; scopeId: string | null }>

  /** Min similarity (0..1) to return — drops noisy near-zero hits. */
  minSimilarity?: number

  /** Max results. Default 5 (prompt budget aware). Hard cap 50. */
  limit?: number
}

export interface MemoryHit {
  id:          string
  kind:        string
  content:     string
  scope:       string
  scopeId:     string | null
  similarity:  number  // cosine sim, 1 = identical, 0 = orthogonal
  /** Optional metadata jsonb passthrough — useful for source tracing. */
  metadata:    Record<string, unknown> | null
  createdAt:   Date
}

const HARD_CAP = 50

/**
 * Top-K nearest memories to a query. The query is either an arbitrary
 * string (we embed it server-side) or a pre-computed vector when the
 * caller already has one (skip the OpenAI roundtrip).
 *
 * Returns sorted by descending similarity. Each hit ≥ minSimilarity.
 */
export async function searchMemory(args: MemorySearchArgs): Promise<MemoryHit[]> {
  const limit = Math.min(Math.max(args.limit ?? 5, 1), HARD_CAP)
  const minSim = args.minSimilarity ?? 0.0

  // Step 1: get the query embedding.
  let queryEmbedding: Embedding
  if (args.embedding) {
    queryEmbedding = args.embedding
  } else if (args.query) {
    queryEmbedding = await embedOne(args.query)
  } else {
    throw new Error("[nova/memory/search] either `query` or `embedding` is required")
  }
  const vecLit = embeddingToSql(queryEmbedding)

  // Step 2: build filter clauses. Each clause appends to a parameterised
  // WHERE chain; we compose carefully because we mix Prisma.sql tagged
  // template + raw fragments. Using $queryRaw with explicit params for
  // safety (Prisma escapes).

  // Kind filter — array containment via ANY.
  const kindFilter = args.kinds && args.kinds.length > 0 ? args.kinds : null

  // Scope filter — OR of (scope=$X AND scopeId=$Y). Postgres handles
  // null scopeId by IS NULL because parameter binding doesn't equate NULL.
  const scopes = args.scopes ?? []

  // We need to build the SQL dynamically; Prisma's $queryRaw with tagged
  // template forces a single SQL string. Use $queryRawUnsafe for the
  // parts that vary, with manual escape — but kinds + scopeIds are arrays
  // we control, never user input. Caller-supplied IDs come from session,
  // not request body, so injection surface is nil.

  const params: unknown[] = []
  const where: string[] = ["embedding IS NOT NULL"]
  // Drop expired rows.
  where.push(`("expiresAt" IS NULL OR "expiresAt" > NOW())`)

  if (kindFilter) {
    params.push(kindFilter)
    where.push(`"kind" = ANY($${params.length}::text[])`)
  }

  if (scopes.length > 0) {
    const scopeClauses: string[] = []
    for (const s of scopes) {
      params.push(s.scope)
      const pScope = `$${params.length}`
      if (s.scopeId === null) {
        scopeClauses.push(`("scope" = ${pScope} AND "scopeId" IS NULL)`)
      } else {
        params.push(s.scopeId)
        const pId = `$${params.length}`
        scopeClauses.push(`("scope" = ${pScope} AND "scopeId" = ${pId})`)
      }
    }
    where.push(`(${scopeClauses.join(" OR ")})`)
  }

  // Embedding param last — gives us $N for the ORDER BY clause.
  params.push(vecLit)
  const pVec = `$${params.length}::vector`

  const sql = `
    SELECT
      id,
      kind,
      content,
      scope,
      "scopeId",
      metadata,
      "createdAt",
      1 - (embedding <=> ${pVec}) AS similarity
    FROM "NovaMemory"
    WHERE ${where.join(" AND ")}
    ORDER BY embedding <=> ${pVec}
    LIMIT ${limit}
  `

  // Cast through unknown — the typed return shape lives in MemoryHit.
  const rows = await db.$queryRawUnsafe<Array<{
    id:         string
    kind:       string
    content:    string
    scope:      string
    scopeId:    string | null
    metadata:   Record<string, unknown> | null
    createdAt:  Date
    similarity: number
  }>>(sql, ...params)

  return rows
    .filter(r => r.similarity >= minSim)
    .map(r => ({
      id:         r.id,
      kind:       r.kind,
      content:    r.content,
      scope:      r.scope,
      scopeId:    r.scopeId,
      similarity: Number(r.similarity),
      metadata:   r.metadata,
      createdAt:  r.createdAt,
    }))
}

/**
 * Convenience wrapper that fans the typical "give me top-K relevant
 * memories for THIS user on THIS project on THIS stage" query.
 *
 * Composes scopes = [user, workspace, project, system] so the model sees
 * personalisation + curated corpus together, weighted purely by semantic
 * relevance to the query.
 */
export async function searchForGeneration(args: {
  query:       string
  userId?:     string
  workspaceId?:string
  projectId?:  string | null
  stage?:      string
  kinds?:      string[]
  limit?:      number
  minSimilarity?: number
}): Promise<MemoryHit[]> {
  const scopes: Array<{ scope: string; scopeId: string | null }> = [
    // System corpus — patterns, exemplars, anti-patterns. Never user-scoped.
    { scope: "system",    scopeId: null },
  ]
  if (args.userId)      scopes.push({ scope: "user",      scopeId: args.userId })
  if (args.workspaceId) scopes.push({ scope: "workspace", scopeId: args.workspaceId })
  if (args.projectId)   scopes.push({ scope: "project",   scopeId: args.projectId })

  return searchMemory({
    query:         args.query,
    scopes,
    kinds:         args.kinds,
    limit:         args.limit         ?? 5,
    minSimilarity: args.minSimilarity ?? 0.25,
  })
}
