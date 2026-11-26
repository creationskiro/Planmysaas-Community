/**
 * Proprietary SaaS product cache — the compounding moat.
 *
 * Every research run extracts structured competitor data (pricing,
 * features, pain points, positioning). This module is the read/write
 * layer over `SaasProductCache`, letting pipelines:
 *
 *   1. Look up known competitors BEFORE calling a web-search tool, so
 *      we save tokens AND get more consistent answers on hot names.
 *   2. Write back new discoveries so the NEXT run benefits.
 *
 * Cache freshness: default 30-day TTL per row. Hot rows (researchRunsCount
 * ≥ 10) get a tighter 14-day window because those are likely to have
 * moved pricing or launched a new feature recently.
 */

import { db } from "@/lib/db"
import type { SaasProductCache } from "@/generated/prisma/client"

export const CACHE_TTL_DAYS = 30
export const CACHE_TTL_DAYS_HOT = 14
const HOT_THRESHOLD_RUNS = 10

/** Slug-friendly canonical key — collapses "Notion", "notion.so", "Notion App" → "notion". */
export function canonicalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s*\(.*?\)\s*/g, "")      // drop parenthetical suffixes
    .replace(/^https?:\/\//, "")          // drop scheme if URL was passed
    .replace(/^www\./, "")                // drop leading www
    .replace(/\.(com|io|co|ai|dev|app|so|net|org|in)(\/.*)?$/, "")  // drop common TLD+path
    .replace(/[^a-z0-9]+/g, "-")         // non-alphanumeric → dashes
    .replace(/^-+|-+$/g, "")              // trim dashes
    .slice(0, 60)
}

export interface CachedProduct {
  canonicalName: string
  displayName:   string
  website?:      string | null
  pricingUrl?:   string | null
  category?:     string | null
  tags?:         string[]
  launchYear?:   number | null
  pricing?:      Record<string, unknown> | null
  features?:     string[]
  positioning?:  string | null
  painPoints?:   string[]
  sourceUrls?:   string[]
}

/**
 * Look up a batch of names in the cache. Returns only fresh rows —
 * anything past its TTL is treated as a miss so the caller re-fetches.
 * Bumps `researchRunsCount` on every hit so hot products stay hot.
 */
export async function lookup(names: string[]): Promise<CachedProduct[]> {
  if (names.length === 0) return []
  const canonicals = Array.from(new Set(names.map(canonicalize).filter(Boolean)))
  if (canonicals.length === 0) return []

  const rows = await db.saasProductCache.findMany({
    where: { canonicalName: { in: canonicals } },
  }).catch(() => [] as SaasProductCache[])

  const now = Date.now()
  const fresh: CachedProduct[] = []
  const hotIds: string[] = []

  for (const r of rows) {
    const ttlDays = r.researchRunsCount >= HOT_THRESHOLD_RUNS ? CACHE_TTL_DAYS_HOT : CACHE_TTL_DAYS
    const ageMs   = now - new Date(r.lastFetchedAt).getTime()
    const fresh_  = ageMs <= ttlDays * 86400_000
    if (!fresh_) continue

    fresh.push({
      canonicalName: r.canonicalName,
      displayName:   r.displayName,
      website:       r.website,
      pricingUrl:    r.pricingUrl,
      category:      r.category,
      tags:          Array.isArray(r.tags) ? (r.tags as string[]) : [],
      launchYear:    r.launchYear,
      pricing:       r.pricing as Record<string, unknown> | null,
      features:      Array.isArray(r.features) ? (r.features as string[]) : [],
      positioning:   r.positioning,
      painPoints:    Array.isArray(r.painPoints) ? (r.painPoints as string[]) : [],
      sourceUrls:    Array.isArray(r.sourceUrls) ? (r.sourceUrls as string[]) : [],
    })
    hotIds.push(r.id)
  }

  // Fire-and-forget bump — doesn't block the caller. Missed bumps are
  // acceptable; the counter is a heuristic, not a billing mechanism.
  if (hotIds.length > 0) {
    db.saasProductCache.updateMany({
      where: { id: { in: hotIds } },
      data:  { researchRunsCount: { increment: 1 } },
    }).catch(() => null)
  }

  return fresh
}

/**
 * Persist one or many discovered competitors. Upserts by canonicalName so
 * repeated research on the same competitor refreshes the row instead of
 * creating duplicates. Callers pass the distilled form; this layer is
 * intentionally dumb about validation (pipeline is the source of truth).
 */
export async function upsertBatch(products: CachedProduct[]): Promise<{ inserted: number; updated: number }> {
  let inserted = 0
  let updated  = 0

  for (const p of products) {
    const canonicalName = canonicalize(p.canonicalName || p.displayName)
    if (!canonicalName) continue

    const existing = await db.saasProductCache.findUnique({
      where:  { canonicalName },
      select: { id: true },
    }).catch(() => null)

    try {
      await db.saasProductCache.upsert({
        where:  { canonicalName },
        create: {
          canonicalName,
          displayName:  p.displayName || canonicalName,
          website:      p.website      ?? null,
          pricingUrl:   p.pricingUrl   ?? null,
          category:     p.category     ?? null,
          tags:         p.tags         ?? [],
          launchYear:   p.launchYear   ?? null,
          pricing:      p.pricing      ?? null as any,
          features:     p.features     ?? [],
          positioning:  p.positioning  ?? null,
          painPoints:   p.painPoints   ?? [],
          sourceUrls:   p.sourceUrls   ?? [],
        },
        update: {
          displayName:  p.displayName || canonicalName,
          ...(p.website     !== undefined ? { website:     p.website     } : {}),
          ...(p.pricingUrl  !== undefined ? { pricingUrl:  p.pricingUrl  } : {}),
          ...(p.category    !== undefined ? { category:    p.category    } : {}),
          ...(p.tags        !== undefined ? { tags:        p.tags        } : {}),
          ...(p.launchYear  !== undefined ? { launchYear:  p.launchYear  } : {}),
          ...(p.pricing     !== undefined ? { pricing:     p.pricing as any } : {}),
          ...(p.features    !== undefined ? { features:    p.features    } : {}),
          ...(p.positioning !== undefined ? { positioning: p.positioning } : {}),
          ...(p.painPoints  !== undefined ? { painPoints:  p.painPoints  } : {}),
          ...(p.sourceUrls  !== undefined ? { sourceUrls:  p.sourceUrls  } : {}),
          lastFetchedAt:     new Date(),
          researchRunsCount: { increment: existing ? 1 : 0 },
        },
      })
      if (existing) updated++
      else          inserted++
    } catch (e) {
      // Don't let one bad row kill the batch.
      console.error("[saas-cache upsert]", canonicalName, (e as Error)?.message)
    }
  }

  return { inserted, updated }
}

/**
 * Render the cached rows into a compact prompt block the research pipeline
 * can inject before asking Claude to run web_search. The shape favours
 * token efficiency over presentation — no markdown, no verbose labels.
 */
export function renderCacheBlock(products: CachedProduct[]): string {
  if (products.length === 0) return ""
  const lines: string[] = [
    "=== KNOWN COMPETITORS (from our cache — prefer these over re-searching) ===",
  ]
  for (const p of products) {
    lines.push(
      `- ${p.displayName}${p.website ? ` (${p.website})` : ""}: ${p.positioning ?? "no positioning on file"}`,
      p.features?.length     ? `  features: ${p.features.slice(0, 8).join(", ")}` : "",
      p.pricing              ? `  pricing: ${JSON.stringify(p.pricing).slice(0, 200)}` : "",
      p.painPoints?.length   ? `  painPoints: ${p.painPoints.slice(0, 5).join(" · ")}` : "",
    )
  }
  return lines.filter(Boolean).join("\n")
}
