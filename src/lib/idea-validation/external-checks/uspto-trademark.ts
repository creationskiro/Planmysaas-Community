import { BOT_USER_AGENT } from "@/lib/edition"
/**
 * USPTO trademark availability check (free, no API key required).
 * ───────────────────────────────────────────────────────────────────────────
 * Phase E deterministic-tool. Adds depth to the brand-naming-check section,
 * which currently uses RDAP (domain) + social-handles (social) but does not
 * actually consult the trademark registry.
 *
 * Why USPTO's open data API (not the legacy TESS web UI):
 *   • The USPTO Trademark Status & Document Retrieval (TSDR) API and the
 *     newer "open data" trademark search API are both no-auth and free.
 *   • We use the open-data full-text search endpoint, which returns JSON.
 *   • Returns: { hits: [ { wordMark, status, serialNumber, registrationNumber,
 *     filingDate, owner, ... } ] } — enough to surface "name X is registered
 *     by Y, filed Z" warnings.
 *
 * Honest limitations:
 *   • US-only. International marks (Madrid, EUIPO, IPO India) not covered.
 *     A "no match found" result does NOT mean the name is globally available.
 *   • The API is rate-limited; for a single brand-naming check (1-3 lookups
 *     per validation run) we're well under the ceiling.
 *   • Match is full-text — partial / phonetic conflicts (Spotify vs Spotyfy)
 *     not detected. A human attorney is still the source of truth.
 *
 * Endpoint reference (Open Data Portal): https://developer.uspto.gov/api-catalog
 *
 * Failure semantics:
 *   • Never throws — returns structured result.
 *   • Empty hits = no match found = name appears available IN US ONLY.
 *   • Network/timeout/parse errors → empty hits + error populated.
 *
 * Disclaimer line baked in via the brand-naming-check prompt template:
 *   "Directional only — verify with a trademark attorney before launch."
 */

const USPTO_SEARCH_URL = "https://developer.uspto.gov/ibd-api/v1/application/publications"
const DEFAULT_TIMEOUT_MS = 10_000
const DEFAULT_HITS = 5
const MAX_HITS = 25

const USER_AGENT =
  BOT_USER_AGENT

export interface UsptoMark {
  /** Trademark text as registered (e.g. "STRIPE", "Slack"). */
  wordMark:           string | null
  /** Application or registration status: e.g. "Live", "Abandoned", "Cancelled". */
  status:             string | null
  /** Serial number assigned at filing. Stable forever. */
  serialNumber:       string | null
  /** Registration number once granted (null while pending). */
  registrationNumber: string | null
  /** Filing date (ISO 8601). */
  filingDate:         string | null
  /** Registration date (ISO 8601) — null while pending. */
  registrationDate:   string | null
  /** Owner name as registered. */
  owner:              string | null
  /** Nice-classification codes — narrows what categories the mark covers. */
  classes:            string[]
  /** USPTO TSDR link for the mark (for the founder to verify). */
  tsdrUrl:            string | null
}

export interface UsptoSearchResult {
  /** Up to `hitsPerPage` matches. */
  hits:      UsptoMark[]
  /** Set when the lookup failed. hits will be empty. */
  error:     string | null
  /** Wall-clock elapsed milliseconds. */
  elapsedMs: number
  /** True iff at least one returned mark is currently in force. */
  hasLiveMark: boolean
}

export interface UsptoSearchOptions {
  /** Default 5. Capped at 25. */
  hitsPerPage?: number
  /** Override default 10s timeout. */
  timeoutMs?:   number
}

/**
 * Search USPTO trademarks for a given brand-name candidate. Returns
 * structured result; never throws.
 *
 * Use with brand-naming-check to surface "STRIPE already taken by Stripe Inc
 * since 2010 (live)" — a hard-stop signal the founder needs before legal
 * counsel time gets billed.
 */
export async function searchTrademarks(
  query: string,
  opts: UsptoSearchOptions = {},
): Promise<UsptoSearchResult> {
  const t0 = Date.now()
  const timeoutMs = Math.min(30_000, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const hitsPerPage = Math.min(MAX_HITS, opts.hitsPerPage ?? DEFAULT_HITS)

  if (!query.trim()) {
    return { hits: [], error: "empty_query", elapsedMs: Date.now() - t0, hasLiveMark: false }
  }

  // USPTO IBD endpoint searches application publication records. Phrase-match
  // the word mark to avoid token-bag matches like "the" matching every record.
  const params = new URLSearchParams({
    searchText: `wordMark:"${query.toUpperCase()}"`,
    rows:       String(hitsPerPage),
    start:      "0",
  })

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(`${USPTO_SEARCH_URL}?${params.toString()}`, {
      signal:  controller.signal,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    })
    if (!res.ok) {
      return {
        hits:        [],
        error:       `http_${res.status}`,
        elapsedMs:   Date.now() - t0,
        hasLiveMark: false,
      }
    }
    const json = await res.json() as {
      results?: Array<{
        wordMark?:           string
        markCurrentStatusDescription?: string
        markCurrentStatusCategory?:    string
        serialNumber?:       string
        registrationNumber?: string
        filingDate?:         string
        registrationDate?:   string
        ownerLabel?:         string
        markIdentification?: string
        classCodes?:         string[]
      }>
    }

    const hits: UsptoMark[] = (json.results ?? []).map((r) => {
      const serial = r.serialNumber ?? null
      return {
        wordMark:           r.wordMark ?? r.markIdentification ?? null,
        status:             r.markCurrentStatusDescription ?? null,
        serialNumber:       serial,
        registrationNumber: r.registrationNumber ?? null,
        filingDate:         r.filingDate ?? null,
        registrationDate:   r.registrationDate ?? null,
        owner:              r.ownerLabel ?? null,
        classes:            Array.isArray(r.classCodes) ? r.classCodes : [],
        // USPTO Trademark Status & Document Retrieval public page.
        tsdrUrl:            serial
          ? `https://tsdr.uspto.gov/#caseNumber=${encodeURIComponent(serial)}&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch`
          : null,
      }
    })

    // "Live" status varies in wording (Live/Pending, Registered, Section 8
    // accepted, etc.) — any non-dead status counts as in-force for our
    // founder-warning purposes.
    const DEAD_TOKENS = ["Abandoned", "Cancelled", "Canceled", "Dead", "Expired"]
    const hasLiveMark = hits.some((h) => {
      const status = h.status ?? ""
      return !DEAD_TOKENS.some((tok) => status.includes(tok))
    })

    return {
      hits,
      error:     null,
      elapsedMs: Date.now() - t0,
      hasLiveMark,
    }
  } catch (e) {
    const err = e as Error & { name?: string }
    const reason =
      err.name === "AbortError" ? "timeout" : err.message || "unknown_error"
    return {
      hits:        [],
      error:       reason,
      elapsedMs:   Date.now() - t0,
      hasLiveMark: false,
    }
  } finally {
    clearTimeout(timer)
  }
}
