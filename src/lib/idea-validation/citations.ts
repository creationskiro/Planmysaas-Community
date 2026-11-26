/**
 * Citation extractor + persistence
 * ───────────────────────────────────────────────────────────────────────────
 * Walks a section's parsed content tree and extracts every `Source`-shaped
 * object into the IdeaSource table for:
 *   • Liveness checks (daily cron HEADs each URL — Sprint 8)
 *   • Cross-report URL deduplication
 *   • Domain-reputation analytics ("how often do we cite techcrunch?")
 *   • Audit trail when a founder asks "where did this number come from?"
 *
 * A "Source" is any object that has a `sourceType` field matching our SOURCE_TYPES
 * enum. We walk the entire section content recursively so we don't miss
 * nested sources (e.g., inside arrays of competitors, each with their own
 * pricing.source).
 */

import { db } from "@/lib/db"
import {
  type Source,
  type SourceType,
  SOURCE_TYPES,
} from "./types"
import { validateUrl } from "./external-checks/url-validator"

const SOURCE_TYPE_SET = new Set<string>(SOURCE_TYPES)

/**
 * Detects whether an arbitrary object looks like our Source shape. We're
 * intentionally permissive on extra fields (sections may add titles,
 * confidence flags, etc.) but strict on `sourceType`.
 */
function looksLikeSource(value: unknown): value is Source {
  if (!value || typeof value !== "object") return false
  const obj = value as Record<string, unknown>
  return (
    typeof obj.sourceType === "string" &&
    SOURCE_TYPE_SET.has(obj.sourceType)
  )
}

/**
 * Recursively walks any value, yielding every Source object it finds.
 * Cycle-safe via a `seen` WeakSet. Non-object values are skipped.
 */
export function extractSources(content: unknown): Source[] {
  const out: Source[] = []
  const seen = new WeakSet<object>()

  function walk(node: unknown): void {
    if (node === null || typeof node !== "object") return
    if (seen.has(node)) return
    seen.add(node)

    if (looksLikeSource(node)) {
      // Push a clean copy with only the fields we persist.
      const src = node as Source
      out.push({
        url: src.url,
        title: src.title,
        quote: src.quote,
        sourceType: src.sourceType,
      })
      // Sources can themselves have nested objects (rare); keep walking.
    }

    if (Array.isArray(node)) {
      for (const item of node) walk(item)
    } else {
      for (const value of Object.values(node)) walk(value)
    }
  }

  walk(content)
  return out
}

/**
 * Extracts the bare hostname from a URL for domain-grouping. Returns null
 * for malformed URLs (we still store the source row, just without domain).
 */
function urlDomain(url: string | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
}

/**
 * Persist sources for a given section. Idempotent: re-running does not
 * duplicate rows for the same (ideaId, sectionId, url) triplet — rerunning
 * a section on retry just adds any NEW sources, leaving the old ones in place.
 *
 * Sources without a URL (calculation, founder, industry-knowledge) are also
 * stored — they document the rationale even when there's no link to verify.
 */
export async function persistSources(
  ideaId: string,
  sectionId: string,
  sources: Source[],
): Promise<{ stored: number; skipped: number }> {
  if (sources.length === 0) return { stored: 0, skipped: 0 }

  // De-dup within the section first — sometimes the AI cites the same URL
  // in multiple places.
  const dedupKey = (s: Source): string =>
    `${s.url ?? ""}::${s.sourceType}::${(s.quote ?? "").slice(0, 80)}`
  const unique = Array.from(
    new Map(sources.map((s) => [dedupKey(s), s])).values(),
  )

  // Find existing rows for this section so we don't insert duplicates on
  // a retry. This is a single round-trip + we filter in memory; for a
  // section with <50 sources this is far cheaper than per-source upserts.
  const existing = await db.ideaSource.findMany({
    where: { ideaId, sectionId },
    select: { url: true, sourceType: true, quote: true },
  })
  const existingKeys = new Set(
    existing.map((e) =>
      `${e.url ?? ""}::${e.sourceType}::${(e.quote ?? "").slice(0, 80)}`,
    ),
  )

  const toInsert = unique.filter((s) => !existingKeys.has(dedupKey(s)))
  if (toInsert.length === 0) {
    return { stored: 0, skipped: unique.length }
  }

  await db.ideaSource.createMany({
    data: toInsert.map((s) => ({
      ideaId,
      sectionId,
      url: s.url ?? null,
      title: s.title ?? null,
      domain: urlDomain(s.url),
      sourceType: s.sourceType as SourceType,
      quote: s.quote?.slice(0, 500) ?? null,
      // Liveness fields default — cron will populate later.
      isAlive: true,
      fetchedAt: null,
      lastCheckedAt: null,
      httpStatus: null,
    })),
    skipDuplicates: true,           // belt + braces with the existing-keys check
  })

  return { stored: toInsert.length, skipped: unique.length - toInsert.length }
}

/**
 * Fire-and-forget URL liveness check. Called from the orchestrator AFTER
 * sources are persisted — does NOT block section completion, since URL
 * checks can take seconds. Failures just leave isAlive=true (default);
 * the daily cron is the authoritative source of liveness state.
 *
 * For sources without a URL, no-op.
 */
export async function checkSourceLivenessAsync(
  ideaId: string,
  sectionId: string,
): Promise<void> {
  const rows = await db.ideaSource.findMany({
    where: {
      ideaId,
      sectionId,
      url: { not: null },
      lastCheckedAt: null,           // only freshly-inserted ones
    },
    select: { id: true, url: true },
  })

  if (rows.length === 0) return

  // Bounded concurrency — 8 simultaneous HEAD requests is gentle on most
  // hosts and finishes 50 URLs in ~10s.
  const CONCURRENCY = 8
  let cursor = 0

  async function worker() {
    while (cursor < rows.length) {
      const idx = cursor++
      const row = rows[idx]
      if (!row?.url) continue
      // validateUrl is the single source of truth for liveness checks across
      // the validation system. It does HEAD-then-GET fallback, so a server
      // that 405s on HEAD (Cloudfront, some CDNs) still gets a real status.
      const result = await validateUrl(row.url, { timeoutMs: 5_000 })
      await db.ideaSource.update({
        where: { id: row.id },
        data: {
          isAlive:       result.alive,
          // status of 0 preserves the legacy semantics for "no HTTP response"
          // (network unreachable, DNS fail, timeout). UI surfaces 0 + isAlive=false
          // as "could not reach"; non-zero + isAlive=false as a 4xx/5xx.
          httpStatus:    result.status ?? 0,
          lastCheckedAt: new Date(),
          ...(result.alive ? { fetchedAt: new Date() } : {}),
        },
      }).catch(() => null)
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, rows.length) }, () => worker()),
  )
}
