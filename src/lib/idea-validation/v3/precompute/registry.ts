/**
 * Precompute registry — maps sectionKey → PrecomputeFn.
 *
 * Sections registered here get their PrecomputeFn called by the research
 * stage BEFORE the LLM evidence-gathering call. Returned EvidenceItems are
 * PREPENDED to whatever Sonnet+web_search finds, so the draft stage sees
 * deterministic catalog data first and LLM-found data second.
 *
 * Sections NOT in this map still run normally — research stage just goes
 * straight to the LLM call.
 *
 * Adding a new section: write `v3/precompute/<section>.ts` exporting a
 * PrecomputeFn, then add it here. No other file changes needed.
 */

import type { PrecomputeFn } from "./types"
import { legalPrecompute } from "./legal"
import { techStackPrecompute } from "./tech-stack"
import { brandPrecompute } from "./brand"

export const PRECOMPUTE_REGISTRY: Record<string, PrecomputeFn> = {
  "legal-regulatory":  legalPrecompute,
  "tech-stack-lockin": techStackPrecompute,
  "brand-naming-check": brandPrecompute,
}

export function getPrecompute(sectionKey: string): PrecomputeFn | null {
  return PRECOMPUTE_REGISTRY[sectionKey] ?? null
}
