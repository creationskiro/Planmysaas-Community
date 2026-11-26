/**
 * Recursive competitor expansion (premium upgrade 2026-04-25).
 *
 * After the primary research run lands, take the top-K strongest
 * competitors and ask the LLM "who are THEIR competitors?" — grounded
 * by saas-cache so the model gets real context instead of hallucinating.
 *
 * Strategy:
 *   1. Pick the top-N competitors by strength score (configurable, default 5).
 *   2. For each, look them up in saas-cache to get accurate positioning
 *      + features + pricing + tags. Render that as a context block.
 *   3. Single LLM call asks for 3-5 competitors per parent, returns JSON
 *      with name + url + brief description.
 *   4. De-dupe against existing competitors (by canonical name + URL host).
 *   5. Score + position-tag the new ones.
 *   6. Persist with discoveredVia="expanded-from:<parent>" + parentCompetitorId.
 *   7. Cap the total competitor list at MAX_TOTAL (default 20) so the UI
 *      stays useful.
 *
 * Single LLM call (not one per parent) keeps cost predictable + bounded.
 */

import { db } from "@/lib/db"
import { generate, safeParseJSON } from "@/lib/ai/router"
import { lookup as cacheLookup, canonicalize, renderCacheBlock } from "@/lib/saas-cache"
import { scoreCompetitorStrength, assignPositionTaxonomy } from "./scoring"

const MAX_TOTAL_COMPETITORS = 20
const TOP_K_TO_EXPAND       = 5

export interface ExpansionResult {
  expanded:    number   // new rows inserted
  skipped:     number   // duplicates we filtered out
  attempted:   number   // total candidates the LLM proposed
  parents:     string[] // names of competitors we expanded around
  reachedCap:  boolean  // true if we stopped because of MAX_TOTAL_COMPETITORS
}

/**
 * Expand the competitor list for a research run by 1 level deep.
 * No-ops cleanly if the run already has >= MAX_TOTAL competitors.
 */
export async function expandCompetitorList(researchRunId: string): Promise<ExpansionResult> {
  const existing = await db.competitor.findMany({
    where:  { researchRunId },
    select: { id: true, name: true, url: true, strength: true, tier: true,
              foundedYear: true, fundingStage: true, estimatedEmployees: true,
              estimatedTraffic: true },
    orderBy: { strength: "desc" },
  })

  if (existing.length >= MAX_TOTAL_COMPETITORS) {
    return { expanded: 0, skipped: 0, attempted: 0, parents: [], reachedCap: true }
  }

  const slotsRemaining = MAX_TOTAL_COMPETITORS - existing.length
  if (slotsRemaining <= 0) {
    return { expanded: 0, skipped: 0, attempted: 0, parents: [], reachedCap: true }
  }

  // Pick the top-K strongest as expansion seeds. If strength is null
  // (legacy rows), fall back to first K to avoid skipping the run.
  const seeds = existing.slice(0, TOP_K_TO_EXPAND)
  if (seeds.length === 0) {
    return { expanded: 0, skipped: 0, attempted: 0, parents: [], reachedCap: false }
  }

  // Ground each seed via saas-cache before asking the LLM.
  const cached = await cacheLookup(seeds.map(s => s.name))
  const cacheBlock = renderCacheBlock(cached)

  // Build the existing-set so the LLM knows what NOT to suggest.
  const existingNames = new Set(existing.map(c => canonicalize(c.name)))
  const existingHosts = new Set(
    existing.map(c => urlHost(c.url)).filter(Boolean) as string[],
  )

  // Single LLM call — ask for 3-5 NEW competitors per seed.
  const prompt = buildExpansionPrompt(seeds, cacheBlock, existingNames)
  const raw = await generate({
    systemPrompt: EXPANSION_SYSTEM,
    userPrompt:   prompt,
    temperature:  0.4,
    maxTokens:    1500,
    jsonMode:     true,
  })

  interface ProposedCompetitor {
    name:               string
    url?:               string
    description?:       string
    parentName?:        string
    foundedYear?:       number
    fundingStage?:      string
    estimatedEmployees?: number
    estimatedTraffic?:  number
    tier?:              string
  }
  interface ExpansionPayload {
    competitors: ProposedCompetitor[]
  }

  const parsed = await safeParseJSON<ExpansionPayload>(raw.content)
  const proposed = parsed?.competitors ?? []
  if (proposed.length === 0) {
    return { expanded: 0, skipped: 0, attempted: 0, parents: seeds.map(s => s.name), reachedCap: false }
  }

  // De-dupe + cap.
  let inserted = 0
  let skipped  = 0
  const seedByCanonical = new Map(seeds.map(s => [canonicalize(s.name), s]))

  for (const p of proposed) {
    if (inserted >= slotsRemaining) break
    const canon = canonicalize(p.name)
    if (!canon) { skipped++; continue }
    if (existingNames.has(canon)) { skipped++; continue }
    const host = urlHost(p.url)
    if (host && existingHosts.has(host)) { skipped++; continue }

    // Resolve the parent competitor row (may be null if LLM names a
    // parent we didn't seed with — still insert, just no parent link).
    const parent = p.parentName ? seedByCanonical.get(canonicalize(p.parentName)) : undefined

    const signals = {
      foundedYear:        p.foundedYear        ?? null,
      fundingStage:       p.fundingStage       ?? null,
      estimatedEmployees: p.estimatedEmployees ?? null,
      estimatedTraffic:   p.estimatedTraffic   ?? null,
    }
    const strength = scoreCompetitorStrength(signals)
    const ageYears = signals.foundedYear && signals.foundedYear > 1990
      ? new Date().getFullYear() - signals.foundedYear : 0
    const position = assignPositionTaxonomy({ strength, ageYears })

    await db.competitor.create({
      data: {
        researchRunId,
        name:            p.name.slice(0, 100),
        url:             p.url ?? null,
        description:     p.description ?? null,
        strength,
        position,
        tier:            p.tier ?? "adjacent", // expansions default to adjacent unless model overrides
        foundedYear:        signals.foundedYear,
        fundingStage:       signals.fundingStage,
        estimatedEmployees: signals.estimatedEmployees,
        estimatedTraffic:   signals.estimatedTraffic,
        discoveredVia:      `expanded-from:${parent ? canonicalize(parent.name) : (p.parentName ?? "unknown")}`,
        parentCompetitorId: parent?.id ?? null,
      },
    }).then(() => { inserted++; existingNames.add(canon); if (host) existingHosts.add(host) })
      .catch(() => { skipped++ })
  }

  return {
    expanded:   inserted,
    skipped,
    attempted:  proposed.length,
    parents:    seeds.map(s => s.name),
    reachedCap: existing.length + inserted >= MAX_TOTAL_COMPETITORS,
  }
}

// ─── Prompts ──────────────────────────────────────────────────────────

const EXPANSION_SYSTEM =
  "You are a competitive intelligence analyst. Given a set of known competitors, " +
  "you find their CLOSEST competitors (the products THESE companies' users actively " +
  "compare against or switch to). You output strict JSON only — no prose, no fences. " +
  "You NEVER invent funding stages or employee counts; if you don't know, omit the field."

function buildExpansionPrompt(
  seeds:         Array<{ name: string; url?: string | null; description?: string | null }>,
  cacheBlock:    string,
  existingNames: Set<string>,
): string {
  const seedList = seeds.map(s => `- ${s.name}${s.url ? ` (${s.url})` : ""}`).join("\n")
  const skipList = Array.from(existingNames).slice(0, 50).join(", ")

  return [
    `Given these known competitors, find 2-3 of EACH ONE's own closest competitors.`,
    ``,
    `Known competitors to expand around:`,
    seedList,
    ``,
    cacheBlock ? `Cached intelligence on the seeds (use this for accuracy):\n${cacheBlock}\n` : ``,
    `Already in the competitor list (DO NOT propose duplicates of these — case-insensitive, ignore TLDs):`,
    skipList || "(none)",
    ``,
    `OUTPUT JSON shape (no markdown):`,
    `{`,
    `  "competitors": [`,
    `    {`,
    `      "name":               "Acme",`,
    `      "url":                "https://acme.com",       // optional`,
    `      "description":        "1-line positioning",     // optional`,
    `      "parentName":         "<seed name this came from>",`,
    `      "tier":               "direct" | "adjacent" | "substitute",`,
    `      "foundedYear":        2018,                     // optional, integer`,
    `      "fundingStage":       "series-a",               // optional: bootstrapped|seed|series-a|series-b|series-c+|public|acquired`,
    `      "estimatedEmployees": 80,                       // optional, integer`,
    `      "estimatedTraffic":   45000                     // optional, monthly visitors estimate`,
    `    }`,
    `  ]`,
    `}`,
    ``,
    `Rules:`,
    `1. Each competitor MUST have parentName matching one of the seed names verbatim.`,
    `2. Tier reflects relationship to OUR project (not to the parent): direct = same problem same buyer; adjacent = same buyer different problem; substitute = different category that solves the same pain.`,
    `3. Skip anything whose canonical name (lowercase, no TLD) matches the skip list.`,
    `4. Aim for 2-3 per parent, 8-12 total. Quality > quantity.`,
    `5. If you don't know foundedYear / fundingStage / employees / traffic, OMIT the field — never guess.`,
  ].filter(Boolean).join("\n")
}

// ─── Helpers ──────────────────────────────────────────────────────────

function urlHost(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url.startsWith("http") ? url : `https://${url}`)
    return u.hostname.replace(/^www\./, "").toLowerCase()
  } catch {
    return null
  }
}
