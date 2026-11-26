import { BOT_USER_AGENT } from "@/lib/edition"
/**
 * Wayback Machine fallback for dead citation URLs.
 * ───────────────────────────────────────────────────────────────────────────
 * Phase E deterministic-tool. Companion to `url-validator.ts`:
 *
 *   const live = await validateUrl(url)
 *   if (!live.alive) {
 *     const snap = await nearestSnapshot(url)
 *     if (snap.available) {
 *       // surface snap.snapshotUrl as the "best we could rescue" link
 *     }
 *   }
 *
 * Why this exists:
 *   Citation URLs go dead. A founder reading a validation report 6 months
 *   later sees "this stat came from techcrunch.com/article/123" — but the
 *   URL 404s. Without a rescue path the report's credibility takes a hit.
 *   Wayback gives us the dated snapshot — the founder still gets the quote
 *   in context, the report stays honest about WHEN the data was true.
 *
 * Limits:
 *   • Wayback only has what it has — not every URL is archived
 *   • Snapshot can be old or thin (homepage only, no article body)
 *   • API is free + unlimited for our usage volume
 *   • The "available" endpoint is much lighter than the Memento API
 *
 * Endpoint reference: https://archive.org/help/wayback_api.php
 *
 * Failure semantics (matches Phase E pattern):
 *   • Never throws — returns structured result.
 *   • No snapshot found → available=false with no error.
 *   • Network/timeout/parse errors → available=false + error populated.
 */

const WAYBACK_AVAILABLE_URL = "https://archive.org/wayback/available"
const DEFAULT_TIMEOUT_MS = 8_000

const USER_AGENT =
  BOT_USER_AGENT

export interface WaybackResult {
  /** The URL the caller asked about (echoed for chained calls). */
  url:               string
  /** True iff Wayback has a snapshot it can return. */
  available:         boolean
  /** Full snapshot URL (browseable), or null when unavailable. */
  snapshotUrl:       string | null
  /** Wayback's 14-char timestamp YYYYMMDDHHMMSS, or null. */
  snapshotTimestamp: string | null
  /** Parsed Date of the snapshot, or null. */
  snapshotDate:      Date | null
  /** HTTP status the snapshot returned when Wayback archived it. */
  snapshotStatus:    number | null
  /** Set when the lookup itself failed. available will be false. */
  error:             string | null
  /** Wall-clock elapsed milliseconds. */
  elapsedMs:         number
}

export interface WaybackOptions {
  /** Target a snapshot taken AT-OR-BEFORE this date. Default: most recent. */
  targetDate?:    Date
  /** Override default 8s timeout. */
  timeoutMs?:     number
}

/**
 * Find the nearest Wayback snapshot of a URL. Returns structured result;
 * never throws.
 */
export async function nearestSnapshot(
  url: string,
  opts: WaybackOptions = {},
): Promise<WaybackResult> {
  const t0 = Date.now()
  const timeoutMs = Math.min(30_000, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)

  // Wayback accepts plain URLs (no scheme stripping required). Empty / invalid
  // URLs get a clean error response.
  try {
    new URL(url)
  } catch {
    return {
      url,
      available:         false,
      snapshotUrl:       null,
      snapshotTimestamp: null,
      snapshotDate:      null,
      snapshotStatus:    null,
      error:             "invalid_url",
      elapsedMs:         Date.now() - t0,
    }
  }

  const params = new URLSearchParams({ url })
  if (opts.targetDate) {
    params.set("timestamp", formatWaybackTimestamp(opts.targetDate))
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(`${WAYBACK_AVAILABLE_URL}?${params.toString()}`, {
      signal:  controller.signal,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    })
    if (!res.ok) {
      return errOut(url, t0, `http_${res.status}`)
    }
    const json = await res.json() as {
      archived_snapshots?: {
        closest?: {
          available?: boolean
          url?:       string
          timestamp?: string
          status?:    string  // wayback returns this as a string!
        }
      }
    }
    const closest = json.archived_snapshots?.closest
    if (!closest || closest.available !== true || !closest.url) {
      return {
        url,
        available:         false,
        snapshotUrl:       null,
        snapshotTimestamp: null,
        snapshotDate:      null,
        snapshotStatus:    null,
        error:             null,
        elapsedMs:         Date.now() - t0,
      }
    }
    return {
      url,
      available:         true,
      // Wayback returns URLs without scheme sometimes — normalise.
      snapshotUrl:       closest.url.startsWith("http") ? closest.url : `https:${closest.url}`,
      snapshotTimestamp: closest.timestamp ?? null,
      snapshotDate:      closest.timestamp ? parseWaybackTimestamp(closest.timestamp) : null,
      snapshotStatus:    closest.status ? Number(closest.status) : null,
      error:             null,
      elapsedMs:         Date.now() - t0,
    }
  } catch (e) {
    const err = e as Error & { name?: string }
    const reason =
      err.name === "AbortError" ? "timeout" : err.message || "unknown_error"
    return errOut(url, t0, reason)
  } finally {
    clearTimeout(timer)
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

function errOut(url: string, t0: number, error: string): WaybackResult {
  return {
    url,
    available:         false,
    snapshotUrl:       null,
    snapshotTimestamp: null,
    snapshotDate:      null,
    snapshotStatus:    null,
    error,
    elapsedMs:         Date.now() - t0,
  }
}

/** YYYYMMDDHHMMSS in UTC — Wayback's required timestamp format. */
function formatWaybackTimestamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return (
    String(d.getUTCFullYear()) +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds())
  )
}

/** Parse Wayback's 14-char timestamp back to a Date. */
function parseWaybackTimestamp(ts: string): Date | null {
  if (ts.length !== 14) return null
  const y = Number(ts.slice(0, 4))
  const mo = Number(ts.slice(4, 6)) - 1
  const d = Number(ts.slice(6, 8))
  const h = Number(ts.slice(8, 10))
  const mi = Number(ts.slice(10, 12))
  const s = Number(ts.slice(12, 14))
  if ([y, mo, d, h, mi, s].some(Number.isNaN)) return null
  return new Date(Date.UTC(y, mo, d, h, mi, s))
}
