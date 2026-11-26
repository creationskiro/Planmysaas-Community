/**
 * Tool: `competitor.lookup`
 *
 * Wraps the proprietary saas-cache (src/lib/saas-cache/) to give Nova a
 * way to check which competitors we already know about BEFORE firing an
 * expensive web_search. Spec §28.1 (mandatory reuse) + §34.1 (saas cache
 * promoted to first-class subsystem).
 *
 * Read-only, zero credit charge. Hot products (≥10 prior research runs)
 * have a tighter 14d TTL; cold products 30d. Fresh-only — stale rows
 * count as misses so research auto-refreshes.
 *
 * Returns the same CachedProduct shape the saas-cache lib emits, so
 * downstream tools (research.run when it lands) can consume the result
 * via renderCacheBlock() without re-fetching.
 */

import { z } from "zod"
import { lookup as cacheLookup, canonicalize } from "@/lib/saas-cache"
import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const InputSchema = z.object({
  /**
   * Names to look up. Will be canonicalized server-side so casing,
   * domain suffixes (".com"), and spacing variants collapse to one key.
   * Pass 1-30 names per call; longer lists should be batched.
   */
  names: z
    .array(z.string().min(1).max(80))
    .min(1)
    .max(30)
    .describe("Competitor or product names (e.g., ['Notion', 'notion.so', 'Linear'])."),
}).strict()

const CachedProductSchema = z.object({
  canonicalName: z.string(),
  displayName:   z.string(),
  website:       z.string().nullable().optional(),
  pricingUrl:    z.string().nullable().optional(),
  category:      z.string().nullable().optional(),
  tags:          z.array(z.string()).optional(),
  launchYear:    z.number().nullable().optional(),
  pricing:       z.unknown().optional(),
  features:      z.array(z.string()).optional(),
  positioning:   z.string().nullable().optional(),
  painPoints:    z.array(z.string()).optional(),
  sourceUrls:    z.array(z.string()).optional(),
})

const OutputSchema = z.object({
  hits: z.array(CachedProductSchema),
  misses: z.array(z.string()).describe("Canonicalized names NOT found in cache."),
  hitCount: z.number(),
  missCount: z.number(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const competitorLookupTool: NovaTool<Input, Output> = {
  name: "competitor.lookup",
  description:
    "Look up known competitor / product data from our proprietary cache. " +
    "Always call this BEFORE web_search when you need pricing, features, " +
    "positioning, or pain-points for a SaaS product — cache hits return " +
    "structured data instantly with zero token cost. Hot products are " +
    "refreshed every 14 days; cold every 30. Returns hits + canonicalized " +
    "misses so you know exactly which names to web-search next.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability: "canRead",
  intent:     "read",
  cost:       { creditsCharged: 0 },
  annotations: { readOnlyHint: true, cacheableHint: false },
  // cacheableHint:false — the cache itself manages freshness; the tool
  // result shouldn't be re-cached at the agent loop level.

  async execute(input, _ctx) {
    try {
      const hits = await cacheLookup(input.names)

      // Determine misses by canonicalizing the input + subtracting hits.
      const requestedCanonical = new Set(
        input.names.map(canonicalize).filter(Boolean),
      )
      for (const h of hits) requestedCanonical.delete(h.canonicalName)
      const misses = Array.from(requestedCanonical)

      return ok({
        hits,
        misses,
        hitCount:  hits.length,
        missCount: misses.length,
      })
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "saas-cache lookup failed"
      return err(ERR.INTERNAL, `competitor.lookup: ${message}`, { retryable: true })
    }
  },
}

registerTool(competitorLookupTool)
