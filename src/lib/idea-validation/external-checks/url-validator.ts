import { BOT_USER_AGENT } from "@/lib/edition"
/**
 * URL validator — Phase E foundational tool.
 * ───────────────────────────────────────────────────────────────────────────
 * Every validation section that cites a URL leans on this. Citations
 * extraction already runs a basic liveness probe inside `citations.ts`
 * (HEAD with 5s timeout) — this module is the same primitive surfaced as a
 * standalone tool so:
 *
 *   • Future "fetch → think → validate" pipelines (per the v2 rebuild memory)
 *     can pre-check candidate URLs before handing them to a generator.
 *   • Admin / Nova tools can re-verify any single URL on demand.
 *   • Wayback Machine fallback (companion file in this dir) can be invoked
 *     ONLY when validateUrl returns `alive: false` — saving API calls and
 *     keeping the "honest gap" semantics: a dead URL is dead until rescued.
 *
 * Failure semantics (matches `citations.ts` philosophy):
 *   • Never throws — always returns a structured result.
 *   • Network/timeout/DNS errors → alive=false with error field populated.
 *   • Never marks alive=true on uncertainty — treat unknowns as dead so
 *     downstream readers know to surface the gap.
 *
 * Why HEAD-then-GET fallback:
 *   Some servers (Cloudfront, custom CDNs, paywalled sites) reject HEAD with
 *   405 or just don't bother implementing it. A subsequent Range-limited
 *   GET (`bytes=0-1023`) is the gentlest way to get a real status code
 *   without downloading anything substantial.
 */

const DEFAULT_TIMEOUT_MS = 5_000
const FALLBACK_TIMEOUT_MS = 8_000
const RANGE_HEADER = "bytes=0-1023" // 1 KB max — enough for a status code

// Pretend to be a real browser so anti-bot middleware doesn't reject our
// probe. NOT a workaround for explicit deny-lists — those return 403/429
// which we surface honestly. This is for sites that default-block "Node" UAs.
const USER_AGENT =
  BOT_USER_AGENT

export interface UrlCheckResult {
  /** The URL as supplied by the caller (not the final URL after redirects). */
  url:          string
  /** True iff we got a 2xx response. 3xx without a successful follow-through is false. */
  alive:        boolean
  /** HTTP status of the final response, or null on network failure. */
  status:       number | null
  /** Where redirects landed us, or null when no redirect. */
  finalUrl:     string | null
  /** Captured from response headers. Helpful for distinguishing HTML pages from PDFs/JSON. */
  contentType:  string | null
  /** True iff a redirect occurred. */
  redirected:   boolean
  /** Set when alive=false — short human-readable reason. */
  error:        string | null
  /** Wall-clock elapsed milliseconds (probe end - probe start). */
  elapsedMs:    number
  /** Which method finally returned a usable result. */
  methodUsed:   "HEAD" | "GET" | null
}

export interface UrlValidateOptions {
  /** Override the 5s default. Hard cap at 30s. */
  timeoutMs?:       number
  /** Custom UA. Defaults to a browsery PlanMySaaS-attributed string. */
  userAgent?:       string
  /** Skip HEAD attempt; go straight to Range GET. Used when caller knows the
   *  target rejects HEAD (e.g. archive.org, some CDNs). */
  skipHead?:        boolean
}

/**
 * Validate a single URL. Returns a structured result; never throws.
 */
export async function validateUrl(
  url: string,
  opts: UrlValidateOptions = {},
): Promise<UrlCheckResult> {
  const t0 = Date.now()
  const userAgent = opts.userAgent ?? USER_AGENT
  const timeoutMs = Math.min(30_000, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)

  // 1. Parse URL — invalid URLs short-circuit. Caller may have passed an
  //    intentionally malformed string (e.g. "TBD" or "example.com" without
  //    scheme) — surface that as a clean failure, not a thrown error.
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return {
      url,
      alive:       false,
      status:      null,
      finalUrl:    null,
      contentType: null,
      redirected:  false,
      error:       "invalid_url",
      elapsedMs:   Date.now() - t0,
      methodUsed:  null,
    }
  }

  // Only http(s) is meaningful for a validation probe. mailto/file/data
  // schemes are not "live" in the citation sense.
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      url,
      alive:       false,
      status:      null,
      finalUrl:    null,
      contentType: null,
      redirected:  false,
      error:       `unsupported_scheme:${parsed.protocol.replace(":", "")}`,
      elapsedMs:   Date.now() - t0,
      methodUsed:  null,
    }
  }

  // 2. HEAD attempt (unless skipped). Most sites support it and return a
  //    full status + headers without a body.
  if (!opts.skipHead) {
    const headResult = await probe(url, "HEAD", { userAgent, timeoutMs })
    // 405 / 501 → method not allowed → fall through to GET. Anything else
    // (2xx, 3xx, 4xx, 5xx, network err) gets returned.
    if (headResult.status !== 405 && headResult.status !== 501) {
      return { ...headResult, elapsedMs: Date.now() - t0 }
    }
  }

  // 3. Range-limited GET fallback. We download at most 1 KB. Servers that
  //    ignore Range still hand us a status code in the first packet, which
  //    is all we need for liveness.
  const getResult = await probe(url, "GET", {
    userAgent,
    timeoutMs: Math.max(timeoutMs, FALLBACK_TIMEOUT_MS),
    extraHeaders: { Range: RANGE_HEADER },
  })
  return { ...getResult, elapsedMs: Date.now() - t0 }
}

/**
 * Convenience: validate many URLs concurrently with a hard cap on parallelism
 * to avoid blowing up a destination server (or our own outbound socket pool).
 */
export async function validateUrls(
  urls: readonly string[],
  opts: UrlValidateOptions & { concurrency?: number } = {},
): Promise<UrlCheckResult[]> {
  const concurrency = Math.max(1, Math.min(20, opts.concurrency ?? 5))
  const results: UrlCheckResult[] = new Array(urls.length)
  let cursor = 0

  async function worker(): Promise<void> {
    while (true) {
      const idx = cursor++
      if (idx >= urls.length) return
      results[idx] = await validateUrl(urls[idx], opts)
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker))
  return results
}

// ── Internal probe ─────────────────────────────────────────────────────────

interface ProbeArgs {
  userAgent:     string
  timeoutMs:     number
  extraHeaders?: Record<string, string>
}

async function probe(
  url: string,
  method: "HEAD" | "GET",
  args: ProbeArgs,
): Promise<Omit<UrlCheckResult, "elapsedMs">> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), args.timeoutMs)

  try {
    const res = await fetch(url, {
      method,
      redirect: "follow",
      signal:   controller.signal,
      headers: {
        "User-Agent": args.userAgent,
        Accept:       "*/*",
        ...args.extraHeaders,
      },
    })

    const alive    = res.status >= 200 && res.status < 300
    const finalUrl = res.url || null
    return {
      url,
      alive,
      status:      res.status,
      finalUrl:    finalUrl !== url ? finalUrl : null,
      contentType: res.headers.get("content-type"),
      redirected:  finalUrl !== null && finalUrl !== url,
      error:       alive ? null : `http_${res.status}`,
      methodUsed:  method,
    }
  } catch (e) {
    const err = e as Error & { name?: string }
    const reason =
      err.name === "AbortError"
        ? "timeout"
        : err.name === "TypeError"
        ? "network_unreachable"
        : err.message || "unknown_error"
    return {
      url,
      alive:       false,
      status:      null,
      finalUrl:    null,
      contentType: null,
      redirected:  false,
      error:       reason,
      methodUsed:  null,
    }
  } finally {
    clearTimeout(timer)
  }
}
