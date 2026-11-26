import { BOT_USER_AGENT } from "@/lib/edition"
/**
 * Reddit search via the public JSON endpoint.
 * ───────────────────────────────────────────────────────────────────────────
 * Phase E deterministic-tool. Used by sections that need genuine end-user
 * voice + complaints (not curated, not filtered through marketing):
 *   • demand-signals — "what subreddits complain about X?"
 *   • problem-validation — "are real people describing this pain in their own words?"
 *   • customer-personas — "what language do they use to describe themselves?"
 *
 * Why the public JSON endpoint, not the OAuth API:
 *   • No client_id / client_secret needed; works server-side without setup
 *   • Subject to rate limits (~60/min for unauthenticated) — fine for our volume
 *   • Returns the same data the website serves (posts, scores, comments count)
 *   • Stable URL pattern Reddit has supported for 10+ years
 *
 * REQUIRED: a real User-Agent header. Reddit returns 429 to default Node UAs.
 *
 * Honest limitations:
 *   • Reddit search relevance is mediocre vs Google — fewer, narrower queries do better
 *   • Subreddit moderation varies wildly — top results in r/SaaS look different
 *     from top results in r/Entrepreneur
 *   • selftext is truncated; full body requires a follow-up GET to permalink
 *
 * Endpoint reference: any subreddit + .json works, /search.json gives global search.
 *
 * Failure semantics (matches Phase E pattern):
 *   • Never throws — returns structured result with error field.
 *   • 429 / 503 → error="rate_limited" — caller can back off or retry later.
 *   • Empty hits is NOT an error — distinguish via posts.length.
 */

const REDDIT_SEARCH_URL = "https://www.reddit.com/search.json"
const DEFAULT_TIMEOUT_MS = 8_000
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100

// Reddit explicitly asks for a descriptive UA that identifies the script.
// They reject default Node UAs.
const USER_AGENT =
  BOT_USER_AGENT

export type RedditSort = "relevance" | "hot" | "top" | "new" | "comments"
export type RedditTimeWindow = "hour" | "day" | "week" | "month" | "year" | "all"

export interface RedditPost {
  /** Reddit base36 id (e.g. "t3_xxxxxx"). Stable forever. */
  id:          string
  /** Subreddit name without leading "r/". */
  subreddit:   string
  /** Post title. */
  title:       string
  /** The external URL the post links to. For text posts, this equals permalink. */
  url:         string
  /** Permalink path; prepend https://www.reddit.com to get full URL. */
  permalink:   string
  /** Net upvotes (ups minus downs, fuzzed by Reddit). */
  upvotes:     number | null
  /** Comment count. */
  numComments: number | null
  /** Reddit username of the poster. */
  author:      string | null
  /** Unix epoch seconds (UTC). */
  createdUtc:  number | null
  /** Self-post body text (truncated). Empty string for link posts. */
  selftext:    string
  /** True iff post is a text post (no external URL). */
  isSelf:      boolean
}

export interface RedditSearchResult {
  posts:     RedditPost[]
  /** Set when the request failed. posts will be empty. */
  error:     string | null
  /** Wall-clock elapsed milliseconds. */
  elapsedMs: number
}

export interface RedditSearchOptions {
  /** Restrict to one subreddit (no "r/" prefix). */
  subreddit?:  string
  /** Max posts to return. Capped at 100. Default 10. */
  limit?:      number
  /** Sort order. Default "relevance". */
  sort?:       RedditSort
  /** Time window for top/relevance. Ignored for hot/new. */
  time?:       RedditTimeWindow
  /** Restrict to NSFW-off results. Default true (cleaner for validation use). */
  safeSearch?: boolean
  /** Override default 8s timeout. */
  timeoutMs?:  number
}

/**
 * Search Reddit posts. Returns the top matches; never throws.
 */
export async function searchReddit(
  query: string,
  opts: RedditSearchOptions = {},
): Promise<RedditSearchResult> {
  const t0 = Date.now()
  const timeoutMs = Math.min(30_000, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)

  // Off until Reddit approves commercial access. Its Responsible Builder
  // Policy requires approval before any API access and written approval for
  // commercial use, and Idea Validation is a paid product. Callers already
  // treat an error as "no Reddit evidence", so they keep working without it.
  // Set REDDIT_API_APPROVED=true only once the approval is in hand.
  if (process.env.REDDIT_API_APPROVED !== "true") {
    return { posts: [], error: "disabled_pending_approval", elapsedMs: Date.now() - t0 }
  }

  if (!query.trim()) {
    return { posts: [], error: "empty_query", elapsedMs: Date.now() - t0 }
  }

  const params = new URLSearchParams({
    q:          opts.subreddit ? `${query} subreddit:${opts.subreddit}` : query,
    limit:      String(Math.min(MAX_LIMIT, opts.limit ?? DEFAULT_LIMIT)),
    sort:       opts.sort ?? "relevance",
    type:       "link", // explicitly want posts, not subreddits/users
    raw_json:   "1",    // disable HTML entity escaping in JSON output
  })
  if (opts.time) params.set("t", opts.time)
  if (opts.safeSearch !== false) params.set("include_over_18", "false")

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(`${REDDIT_SEARCH_URL}?${params.toString()}`, {
      signal:  controller.signal,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    })
    if (res.status === 429 || res.status === 503) {
      return {
        posts:     [],
        error:     "rate_limited",
        elapsedMs: Date.now() - t0,
      }
    }
    if (!res.ok) {
      return {
        posts:     [],
        error:     `http_${res.status}`,
        elapsedMs: Date.now() - t0,
      }
    }
    const json = await res.json() as {
      data?: {
        children?: Array<{
          data?: {
            id?:           string
            subreddit?:    string
            title?:        string
            url?:          string
            permalink?:    string
            ups?:          number
            num_comments?: number
            author?:       string
            created_utc?:  number
            selftext?:     string
            is_self?:      boolean
          }
        }>
      }
    }

    const posts: RedditPost[] = (json.data?.children ?? []).map((c) => {
      const d = c.data ?? {}
      const permalink = d.permalink ?? ""
      return {
        id:          d.id ?? "",
        subreddit:   d.subreddit ?? "",
        title:       d.title ?? "",
        url:         d.url ?? `https://www.reddit.com${permalink}`,
        permalink,
        upvotes:     typeof d.ups === "number" ? d.ups : null,
        numComments: typeof d.num_comments === "number" ? d.num_comments : null,
        author:      d.author ?? null,
        createdUtc:  typeof d.created_utc === "number" ? d.created_utc : null,
        selftext:    d.selftext ?? "",
        isSelf:      d.is_self === true,
      }
    })

    return { posts, error: null, elapsedMs: Date.now() - t0 }
  } catch (e) {
    const err = e as Error & { name?: string }
    const reason =
      err.name === "AbortError" ? "timeout" : err.message || "unknown_error"
    return {
      posts:     [],
      error:     reason,
      elapsedMs: Date.now() - t0,
    }
  } finally {
    clearTimeout(timer)
  }
}
