/**
 * src/lib/nova/memory/embed.ts — server-only
 * ─────────────────────────────────────────────────────────────────────────────
 * OpenAI text-embedding-3-small wrapper (1536 dimensions).
 *
 * Why this model:
 *   - 1536 dim is the same shape we provisioned in pgvector(1536)
 *   - Cheap: $0.02 / 1M tokens — embedding the full corpus + lifetime of
 *     memory writes will run at <$1/month at our scale
 *   - Well-understood baseline; can swap for Voyage / text-3-large later
 *     by re-embedding (column type stays vector(1536)/3072 if upgraded)
 *
 * Two surfaces:
 *   - embedOne(text) — single-string, returns Float32Array of length 1536
 *   - embedBatch(texts[]) — chunks into batches of 100, single OpenAI call
 *     each, returns one array per input
 *
 * Failure policy:
 *   - All errors thrown — caller decides whether retrieval is critical
 *     (search) or best-effort (memory.append on writes)
 *   - One internal retry on 429 / 5xx with 2s backoff
 *
 * No external SDK — fetch directly to keep cold-start small + match the
 * pattern used in src/lib/ai/router.ts.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { recordUsage } from "@/lib/ai/usage"

const EMBED_MODEL = process.env.OPENAI_EMBED_MODEL ?? "text-embedding-3-small"
const EMBED_DIM = 1536
const BATCH_SIZE = 100  // OpenAI hard cap is 2048; we stay well under for headroom

// Used for input sanitization — OpenAI rejects empty strings + chokes on
// extreme lengths. ~8000 tokens = ~32KB of English text. We cap at 24KB
// safe-margin since we always pre-compose summaries to be terse.
const MAX_CHARS = 24_000

export interface EmbedOptions {
  /** Model override — only useful when testing alternate sizes. */
  model?: string
}

export type Embedding = number[]

/**
 * Embed a single string. Returns a 1536-element vector. Throws on:
 *   - missing OPENAI_API_KEY
 *   - OpenAI API failure after one retry
 *   - empty input (the model returns 400)
 *
 * Strips trailing whitespace + clips to MAX_CHARS to avoid token-count
 * shocks on long memories.
 */
export async function embedOne(text: string, opts?: EmbedOptions): Promise<Embedding> {
  const cleaned = sanitize(text)
  if (!cleaned) {
    throw new Error("[nova/memory/embed] cannot embed empty text")
  }
  const [vec] = await embedBatch([cleaned], opts)
  return vec
}

/**
 * Embed N strings, returning N vectors aligned by index. Empty inputs are
 * preserved as zero-vectors so the caller's index alignment doesn't drift
 * — but they will never match anything semantically, which is the desired
 * safety behaviour for malformed corpus rows.
 */
export async function embedBatch(texts: string[], opts?: EmbedOptions): Promise<Embedding[]> {
  if (texts.length === 0) return []

  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw new Error("[nova/memory/embed] OPENAI_API_KEY is not configured")
  }

  // Pre-clean. If any input is empty post-clean, mark it so we can splice
  // back in a zero vector without making OpenAI reject the whole batch.
  const cleaned = texts.map(sanitize)
  const indices: number[] = []
  const inputs: string[] = []
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i].length > 0) {
      indices.push(i)
      inputs.push(cleaned[i])
    }
  }

  const out: Embedding[] = new Array(texts.length).fill(null).map(() => zeroVec())

  // Batch — single OpenAI call per BATCH_SIZE chunk.
  for (let start = 0; start < inputs.length; start += BATCH_SIZE) {
    const slice = inputs.slice(start, start + BATCH_SIZE)
    const sliceIdx = indices.slice(start, start + BATCH_SIZE)
    const vectors = await callOpenAI(slice, apiKey, opts?.model ?? EMBED_MODEL)
    for (let j = 0; j < vectors.length; j++) {
      out[sliceIdx[j]] = vectors[j]
    }
  }

  return out
}

// ── Internal ───────────────────────────────────────────────────────────────

function sanitize(text: string): string {
  return (text ?? "").trim().slice(0, MAX_CHARS)
}

function zeroVec(): Embedding {
  return new Array<number>(EMBED_DIM).fill(0)
}

async function callOpenAI(input: string[], apiKey: string, model: string): Promise<Embedding[]> {
  const attempt = async () => {
    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type":  "application/json",
      },
      body: JSON.stringify({
        model,
        input,
        // Encode as float32 list — keeps response compact + matches what
        // pg expects when we cast to vector.
        encoding_format: "float",
      }),
    })

    if (!res.ok) {
      const text = await res.text().catch(() => "")
      const err = new Error(
        `[nova/memory/embed] OpenAI ${res.status}: ${text.slice(0, 280)}`,
      ) as Error & { retryable?: boolean }
      // 429 / 5xx are transient — opt in to retry.
      err.retryable = res.status === 429 || res.status >= 500
      throw err
    }

    const data = await res.json()
    // Embeddings run on every memory write and were invisible to every cost
    // surface in the app — cheap per call, unbounded in number.
    recordUsage({
      provider: "openai",
      model,
      purpose: "nova.memory.embed",
      input: data?.usage?.prompt_tokens ?? 0,
    })
    const vectors = (data?.data ?? []) as Array<{ index: number; embedding: number[] }>
    if (vectors.length !== input.length) {
      throw new Error(
        `[nova/memory/embed] expected ${input.length} vectors, got ${vectors.length}`,
      )
    }
    // Sort by `index` so the output array matches our input order — OpenAI
    // does this already in practice but the API contract doesn't promise it.
    return vectors
      .slice()
      .sort((a, b) => a.index - b.index)
      .map(v => {
        if (v.embedding.length !== EMBED_DIM) {
          throw new Error(
            `[nova/memory/embed] expected ${EMBED_DIM}-dim, got ${v.embedding.length}`,
          )
        }
        return v.embedding
      })
  }

  try {
    return await attempt()
  } catch (err) {
    const e = err as Error & { retryable?: boolean }
    if (!e.retryable) throw err
    // One retry, 2s backoff. Embeddings are cheap; better to retry once
    // than to surface a 429 to the caller and break a regenerate.
    await new Promise(r => setTimeout(r, 2000))
    return attempt()
  }
}

/**
 * Convert a plain JS number array into the pgvector literal text form,
 * e.g. `[0.012,-0.387,0.001,…]`. Used by every raw-SQL path that writes
 * or compares against the `vector(1536)` column. Postgres can't bind
 * embeddings as parameter arrays directly — we cast text → vector.
 */
export function embeddingToSql(vec: Embedding): string {
  return `[${vec.join(",")}]`
}

export const EMBED_DIMENSIONS = EMBED_DIM
export const EMBED_MODEL_NAME = EMBED_MODEL
