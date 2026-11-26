import { BOT_USER_AGENT } from "@/lib/edition"
/**
 * Hacker News search via Algolia's public HN API.
 * ───────────────────────────────────────────────────────────────────────────
 * Phase E deterministic-tool. Used by sections that benefit from real
 * developer/founder discourse:
 *   • demand-signals  — "are people actually complaining about X on HN?"
 *   • analogies-postmortems — "any HN postmortems for adjacent products?"
 *   • why-now — "is HN volume around this topic rising?"
 *
 * Why Algolia, not the raw HN firebase API:
 *   • Algolia gives us full-text search across stories + comments
 *   • Returns clean JSON with score, comment count, timestamps
 *   • No auth, generous limits (effectively unlimited for our volume)
 *   • Maintained by Algolia + YC, won't disappear
 *
 * Honest limitations:
 *   • HN audience skews technical/early-adopter — bad demand-signal proxy
 *     for non-tech B2B markets (accounting, healthcare admin, etc.)
 *   • Score reflects HN's voting, not market truth
 *   • For SEO/keyword volume use a different tool (Phase E later)
 *
 * Endpoint reference: https://hn.algolia.com/api
 *
 * Failure semantics (matches Phase E pattern):
 *   • Never throws — returns structured result with error field.
 *   • Network/timeout/parse errors → empty hits + error populated.
 *   • Empty result set is NOT an error — caller distinguishes via hits.length.
 */

const HN_SEARCH_URL = "https://hn.algolia.com/api/v1/search"
const DEFAULT_TIMEOUT_MS = 8_000
const DEFAULT_HITS = 10
const MAX_HITS = 50

const USER_AGENT =
  BOT_USER_AGENT

export type HNTag = "story" | "comment" | "poll" | "show_hn" | "ask_hn" | "front_page"

export interface HNHit {
  /** Algolia object id — also the HN item id. Stable forever. */
  objectId:    string
  /** Story title. Null on comments (use storyText). */
  title:       string | null
  /** External URL the story points to. Null on Ask HN / Show HN text posts. */
  url:         string | null
  /** Hacker News upvotes at time of search (NOT live — updates eventually). */
  points:      number | null
  /** Comment count. */
  numComments: number | null
  /** HN username of the submitter. */
  author:      string | null
  /** ISO 8601 timestamp the story was posted. */
  createdAt:   string | null
  /** Inline text for Ask HN / Show HN; null on link submissions. */
  storyText:   string | null
  /** Direct link to the HN thread (item id). Always present. */
  hnUrl:       string
}

export interface HNSearchResult {
  /** Up to `hitsPerPage` matches, ordered per the supplied sort criterion. */
  hits:        HNHit[]
  /** Total matches Algolia found (may exceed hits.length). */
  totalHits:   number
  /** Set when the request failed. hits will be empty. */
  error:       string | null
  /** Wall-clock elapsed milliseconds. */
  elapsedMs:   number
}

export interface HNSearchOptions {
  /** Default "story". Use "comment" for comment-content search. */
  tags?:           HNTag | HNTag[]
  /** Max hits to return. Capped at 50. Default 10. */
  hitsPerPage?:    number
  /** Sort by "relevance" (default) or "recent_date". */
  sort?:           "relevance" | "recent_date"
  /** Restrict to stories with at least N points. */
  minPoints?:      number
  /** Restrict to stories with at least N comments. */
  minNumComments?: number
  /** Restrict to posts newer than this Unix epoch (seconds). */
  sinceUnixSec?:   number
  /** Restrict to posts older than this Unix epoch (seconds). */
  untilUnixSec?:   number
  /** Override default 8s timeout. */
  timeoutMs?:      number
}

/**
 * Search Hacker News. Returns the top matches; never throws.
 */
export async function searchHN(
  query: string,
  opts: HNSearchOptions = {},
): Promise<HNSearchResult> {
  const t0 = Date.now()
  const timeoutMs = Math.min(30_000, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)

  if (!query.trim()) {
    return { hits: [], totalHits: 0, error: "empty_query", elapsedMs: Date.now() - t0 }
  }

  // Build query params. Algolia accepts arrays via comma-joined tags.
  const params = new URLSearchParams({
    query,
    hitsPerPage: String(Math.min(MAX_HITS, opts.hitsPerPage ?? DEFAULT_HITS)),
  })
  const tagsParam = Array.isArray(opts.tags)
    ? opts.tags.join(",")
    : (opts.tags ?? "story")
  params.set("tags", tagsParam)

  // Algolia filter syntax — numeric filters chained with commas.
  const numericFilters: string[] = []
  if (opts.minPoints      !== undefined) numericFilters.push(`points>=${opts.minPoints}`)
  if (opts.minNumComments !== undefined) numericFilters.push(`num_comments>=${opts.minNumComments}`)
  if (opts.sinceUnixSec   !== undefined) numericFilters.push(`created_at_i>=${opts.sinceUnixSec}`)
  if (opts.untilUnixSec   !== undefined) numericFilters.push(`created_at_i<${opts.untilUnixSec}`)
  if (numericFilters.length > 0) params.set("numericFilters", numericFilters.join(","))

  // Sort: Algolia exposes a parallel index for date-sorted results.
  const baseUrl = opts.sort === "recent_date"
    ? `${HN_SEARCH_URL}_by_date`
    : HN_SEARCH_URL

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(`${baseUrl}?${params.toString()}`, {
      signal:  controller.signal,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    })
    if (!res.ok) {
      return {
        hits:      [],
        totalHits: 0,
        error:     `http_${res.status}`,
        elapsedMs: Date.now() - t0,
      }
    }
    const json = await res.json() as {
      hits?: Array<{
        objectID?:           string
        title?:              string | null
        url?:                string | null
        points?:             number | null
        num_comments?:       number | null
        author?:             string | null
        created_at?:         string | null
        story_text?:         string | null
      }>
      nbHits?: number
    }

    const hits: HNHit[] = (json.hits ?? []).map((h) => ({
      objectId:    String(h.objectID ?? ""),
      title:       h.title ?? null,
      url:         h.url ?? null,
      points:      typeof h.points === "number" ? h.points : null,
      numComments: typeof h.num_comments === "number" ? h.num_comments : null,
      author:      h.author ?? null,
      createdAt:   h.created_at ?? null,
      storyText:   h.story_text ?? null,
      hnUrl:       `https://news.ycombinator.com/item?id=${h.objectID}`,
    }))

    return {
      hits,
      totalHits: typeof json.nbHits === "number" ? json.nbHits : hits.length,
      error:     null,
      elapsedMs: Date.now() - t0,
    }
  } catch (e) {
    const err = e as Error & { name?: string }
    const reason =
      err.name === "AbortError" ? "timeout" : err.message || "unknown_error"
    return {
      hits:      [],
      totalHits: 0,
      error:     reason,
      elapsedMs: Date.now() - t0,
    }
  } finally {
    clearTimeout(timer)
  }
}
