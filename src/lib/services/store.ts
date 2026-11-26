/**
 * The engine's memory of third-party service rules.
 *
 * A digest is read once and shared by every project that uses the service, so
 * each plan starts from everything learned before it; a digest older than
 * MAX_AGE_DAYS is re-read (here when a plan needs it, and by the
 * service-docs-refresh cron), so rules that change are picked up. That is the
 * "improves itself" loop: the knowledge base grows with every new service a
 * plan uses and stays current without anyone editing it.
 *
 * Every database call is guarded: if the ServiceDocDigest table is not there
 * yet (migration not applied) generation carries on without service rules
 * rather than failing.
 */

import { db } from "@/lib/db"
import { meteredAction } from "@/lib/ai/usage-context"
import type { Prisma } from "@/generated/prisma/client"
import { SERVICE_CATALOG, type CatalogService } from "./catalog"
import { customServiceKey } from "./detect"
import { researchService, type ResearchTarget } from "./research"
import type { ServiceDigest, ServiceObligation } from "./types"

export const MAX_AGE_DAYS = 30
const RESEARCH_CONCURRENCY = 4

function rowToDigest(row: { serviceKey: string; serviceName: string; obligations: unknown; sources: unknown; refreshedAt: Date }): ServiceDigest {
  return {
    serviceKey:  row.serviceKey,
    serviceName: row.serviceName,
    obligations: (Array.isArray(row.obligations) ? row.obligations : []) as ServiceObligation[],
    sources:     (Array.isArray(row.sources) ? row.sources : []) as ServiceDigest["sources"],
    refreshedAt: row.refreshedAt,
  }
}

export async function loadDigests(keys: string[]): Promise<ServiceDigest[]> {
  if (!keys.length) return []
  try {
    const rows = await db.serviceDocDigest.findMany({ where: { serviceKey: { in: keys }, status: "ready" }, orderBy: { serviceKey: "asc" } })
    return rows.map(rowToDigest)
  } catch (err) {
    console.warn("[services] could not load digests:", (err as Error)?.message)
    return []
  }
}

async function saveDigest(target: ResearchTarget, result: Awaited<ReturnType<typeof researchService>>): Promise<void> {
  const data = {
    serviceName:     target.name,
    obligations:     result.obligations as unknown as Prisma.InputJsonValue,
    sources:         result.sources as unknown as Prisma.InputJsonValue,
    officialDomains: result.officialDomains as unknown as Prisma.InputJsonValue,
    model:           result.model,
    status:          "ready",
    error:           null,
    refreshedAt:     new Date(),
  }
  await db.serviceDocDigest.upsert({
    where:  { serviceKey: target.key },
    update: data,
    create: { serviceKey: target.key, ...data },
  })
}

async function markFailed(target: ResearchTarget, error: string): Promise<void> {
  await db.serviceDocDigest.upsert({
    where:  { serviceKey: target.key },
    // Keep the last good obligations; only note the failure.
    update: { error: error.slice(0, 500) },
    create: { serviceKey: target.key, serviceName: target.name, obligations: [], status: "failed", error: error.slice(0, 500) },
  }).catch(() => {})
}

export function targetFor(service: CatalogService | string): ResearchTarget {
  if (typeof service === "string") {
    return { key: customServiceKey(service), name: service, officialDomains: [], docs: [], topics: [] }
  }
  return {
    key: service.key, name: service.name, officialDomains: service.officialDomains, docs: service.docs, topics: service.topics,
    ...(service.use ? { use: service.use } : {}),
    ...(service.docBudget ? { docBudget: service.docBudget } : {}),
  }
}

/** Reads running in this process, by key — two plans (or two requests of one
 *  plan) needing the same unread service share one read instead of paying
 *  for two. */
const inFlight = new Map<string, Promise<ServiceDigest | null>>()

/** Research one service now and store what was found. */
export function refreshDigest(target: ResearchTarget): Promise<ServiceDigest | null> {
  const running = inFlight.get(target.key)
  if (running) return running
  // Shared knowledge every plan reads — the platform's cost, never the
  // founder whose plan happened to find it stale (a run of its own, with
  // their attribution cleared).
  const work = meteredAction(
    { action: "platform.service-docs", workspaceId: null, userId: null, projectId: null, ideaId: null, purposePrefix: undefined, keySource: "platform" },
    () => readAndStore(target),
  ).finally(() => inFlight.delete(target.key))
  inFlight.set(target.key, work)
  return work
}

async function readAndStore(target: ResearchTarget): Promise<ServiceDigest | null> {
  try {
    const result = await researchService(target)
    // An empty read is not knowledge — keep any earlier digest.
    if (!result.obligations.length) {
      await markFailed(target, "No sourced obligations found")
      return null
    }
    await saveDigest(target, result)
    return { serviceKey: target.key, serviceName: target.name, obligations: result.obligations, sources: result.sources, refreshedAt: new Date() }
  } catch (err) {
    const msg = (err as Error)?.message ?? String(err)
    console.warn(`[services] research failed for ${target.name}:`, msg)
    await markFailed(target, msg)
    return null
  }
}

/**
 * The digests for these services, researching the ones that are missing or
 * older than MAX_AGE_DAYS. Waits at most `budgetMs` for research; whatever
 * is not done by then is used from the stored copy (if any) and finishes in
 * the background for the next plan.
 */
export async function ensureDigests(
  services: Array<CatalogService | string>,
  opts: { budgetMs?: number; maxAgeDays?: number } = {},
): Promise<ServiceDigest[]> {
  const targets = services.map(targetFor)
  if (!targets.length) return []
  const existing = await loadDigests(targets.map(t => t.key))
  const byKey = new Map(existing.map(d => [d.serviceKey, d]))
  const maxAge = (opts.maxAgeDays ?? MAX_AGE_DAYS) * 86_400_000
  const due = targets.filter(t => {
    const d = byKey.get(t.key)
    return !d || Date.now() - d.refreshedAt.getTime() > maxAge
  })

  if (due.length) {
    let next = 0
    const work = Promise.all(Array.from({ length: Math.min(RESEARCH_CONCURRENCY, due.length) }, async () => {
      while (next < due.length) {
        const t = due[next++]
        const fresh = await refreshDigest(t)
        if (fresh) byKey.set(t.key, fresh)
      }
    }))
    await Promise.race([work, new Promise(r => setTimeout(r, opts.budgetMs ?? 150_000))])
  }
  return targets.map(t => byKey.get(t.key)).filter((d): d is ServiceDigest => !!d)
}

/** Catalogue entries plus uncatalogued names → the keys their digests live under. */
export function serviceKeys(known: CatalogService[], unknown: string[]): string[] {
  return [...known.map(s => s.key), ...unknown.map(customServiceKey)]
}

export { SERVICE_CATALOG }
