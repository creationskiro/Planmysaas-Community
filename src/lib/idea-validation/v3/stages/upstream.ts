/**
 * The upstream-context block, built once and shared by every stage that needs it.
 *
 * This is the single largest thing a section's prompts carry — a digest of, or
 * the full content of, every section completed before it — and draft and refine
 * both send it.
 *
 * They used to build it separately, and the two versions were not the same
 * bytes: draft sent the whole digest, refine sliced it to 8,000 characters;
 * draft's full-content path headed the block "Full content of completed
 * sections so far" and allowed 6,000 characters per section, refine's said
 * "Completed upstream sections" and allowed 3,000 across at most twelve.
 *
 * Anthropic's prompt cache keys on an exact prefix, so those small differences
 * meant refine could never hit the entry draft had just paid to create — the
 * same tens of thousands of tokens were billed twice per section, at full rate
 * the second time. One builder, one string, one cache entry.
 */

export interface UpstreamInput {
  upstreamDigest?: string
  upstreamFull: Record<string, unknown>
}

export interface UpstreamBlock {
  text: string
  /** Below roughly 1k tokens the cache write costs more than it saves. */
  cacheable: boolean
}

/** Chars per upstream section on the full-content path. */
const PER_SECTION_LIMIT = 6_000
/** Anthropic bills a cache write at a premium; under this it is not worth it. */
const CACHE_WORTH_IT_CHARS = 4_000

export function buildUpstreamBlock(input: UpstreamInput): UpstreamBlock {
  if (input.upstreamDigest && input.upstreamDigest.length > 0) {
    return {
      text: `# Digest of completed sections so far\n${input.upstreamDigest}`,
      cacheable: input.upstreamDigest.length > CACHE_WORTH_IT_CHARS,
    }
  }

  const keys = Object.keys(input.upstreamFull)
  if (keys.length === 0) return { text: "", cacheable: false }

  const blocks: string[] = [`# Full content of completed sections so far`]
  for (const key of keys) {
    blocks.push(``, `## ${key}`, JSON.stringify(input.upstreamFull[key], null, 2).slice(0, PER_SECTION_LIMIT))
  }
  const text = blocks.join("\n")
  return { text, cacheable: text.length > CACHE_WORTH_IT_CHARS }
}

/** What an entry section sends when nothing has been completed yet. */
export const NO_UPSTREAM = "(no upstream sections — this is an entry section)"
