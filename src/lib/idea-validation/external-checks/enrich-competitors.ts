/**
 * Competitor enrichment helpers — post-generation URL liveness.
 * ───────────────────────────────────────────────────────────────────────────
 * Phase E. Takes the AI-generated competitor list (from competitive-landscape
 * or upgrade-positioning sections) and:
 *
 *   1. Validates each URL is alive (HEAD-then-GET via validateUrl)
 *   2. For dead URLs, looks up the Wayback Machine snapshot
 *   3. Returns enriched competitors with `urlStatus` metadata
 *
 * Stays a STANDALONE PURE FUNCTION (no DB writes, no orchestrator coupling)
 * so it can be wired into:
 *   • Section parse() — after async parse() lands in SectionDef
 *   • Orchestrator post-section hook
 *   • Nova "verify this competitor list" tool
 *   • Admin "re-check competitor URLs" runbook
 *
 * Honest about uncertainty:
 *   • Missing URL → urlStatus is null (no probe attempted)
 *   • validateUrl error → urlStatus carries the error string
 *   • Wayback unavailable → snapshotUrl stays null
 *
 * Concurrency: 5 parallel probes by default. Some hosts (Cloudfront-fronted
 * SaaS landing pages) take 3-5s for a HEAD; serialising 8 competitors would
 * add 30+ seconds to validation. Parallel keeps the enrichment under ~6s
 * even on a worst-case competitor list.
 */

import { validateUrl } from "./url-validator"
import { nearestSnapshot } from "./wayback"

export interface CompetitorWithUrl {
  /** Competitor name as the generator produced it. */
  name: string
  /** External URL. Optional — many generators emit name-only entries. */
  url?: string
  /** Any other fields are passed through untouched (TS allows arbitrary keys). */
  [extra: string]: unknown
}

export interface CompetitorUrlStatus {
  /** True iff validateUrl returned alive=true (2xx). */
  alive:         boolean
  /** HTTP status of the final response. */
  status:        number | null
  /** Where redirects landed us. */
  finalUrl:      string | null
  /** Short reason when alive=false. */
  error:         string | null
  /** Set only when alive=false AND Wayback rescued a snapshot. */
  snapshotUrl:   string | null
  /** ISO date of the Wayback snapshot, if any. */
  snapshotDate:  string | null
  /** Wall-clock ms spent on this competitor's enrichment. */
  elapsedMs:     number
}

export type EnrichedCompetitor<T extends CompetitorWithUrl = CompetitorWithUrl> = T & {
  /** Null when no URL was supplied. */
  urlStatus: CompetitorUrlStatus | null
}

export interface EnrichOptions {
  /** Concurrent probes. Default 5. Hard cap 12 (don't hammer hosts). */
  concurrency?: number
  /** Skip the Wayback rescue (e.g. when caller wants a fast pre-check). */
  skipWayback?: boolean
  /** Per-probe timeout. Default 5s for validateUrl, 8s for wayback. */
  timeoutMs?:   number
}

/**
 * Enrich a list of competitors with URL liveness + Wayback fallback.
 * Pure function — does not mutate inputs. Never throws.
 *
 *   const enriched = await enrichCompetitorUrls(parsed.competitors)
 *   for (const c of enriched) {
 *     if (c.urlStatus && !c.urlStatus.alive) {
 *       // surface c.urlStatus.snapshotUrl as fallback link
 *     }
 *   }
 */
export async function enrichCompetitorUrls<T extends CompetitorWithUrl>(
  competitors: readonly T[],
  opts: EnrichOptions = {},
): Promise<EnrichedCompetitor<T>[]> {
  const concurrency = Math.max(1, Math.min(12, opts.concurrency ?? 5))
  const out: EnrichedCompetitor<T>[] = new Array(competitors.length)
  let cursor = 0

  async function worker(): Promise<void> {
    while (true) {
      const idx = cursor++
      if (idx >= competitors.length) return
      const c = competitors[idx]
      out[idx] = await enrichOne(c, opts)
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker))
  return out
}

/**
 * Enrich one competitor. Exposed so callers can do their own concurrency
 * control (e.g. via Promise.allSettled with mixed enrichment kinds).
 */
export async function enrichOne<T extends CompetitorWithUrl>(
  competitor: T,
  opts: EnrichOptions = {},
): Promise<EnrichedCompetitor<T>> {
  const t0 = Date.now()

  // No URL → nothing to probe. Return as-is with urlStatus=null.
  if (!competitor.url || typeof competitor.url !== "string") {
    return { ...competitor, urlStatus: null }
  }

  const probe = await validateUrl(competitor.url, { timeoutMs: opts.timeoutMs })

  // Alive → no rescue needed.
  if (probe.alive) {
    return {
      ...competitor,
      urlStatus: {
        alive:        true,
        status:       probe.status,
        finalUrl:     probe.finalUrl,
        error:        null,
        snapshotUrl:  null,
        snapshotDate: null,
        elapsedMs:    Date.now() - t0,
      },
    }
  }

  // Dead → optionally try Wayback.
  let snapshotUrl: string | null = null
  let snapshotDate: string | null = null
  if (!opts.skipWayback) {
    const snap = await nearestSnapshot(competitor.url, { timeoutMs: opts.timeoutMs })
    if (snap.available && snap.snapshotUrl) {
      snapshotUrl = snap.snapshotUrl
      snapshotDate = snap.snapshotDate?.toISOString() ?? null
    }
  }

  return {
    ...competitor,
    urlStatus: {
      alive:        false,
      status:       probe.status,
      finalUrl:     probe.finalUrl,
      error:        probe.error,
      snapshotUrl,
      snapshotDate,
      elapsedMs:    Date.now() - t0,
    },
  }
}
