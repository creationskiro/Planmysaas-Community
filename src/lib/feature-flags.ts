/**
 * lib/feature-flags.ts — Feature Flag SDK
 * ─────────────────────────────────────────────────────────────────────────────
 * Server-side feature flag evaluation with caching, rollout, and plan gating.
 * Uses DB-backed flags from admin dashboard — NO local/env fallbacks.
 *
 * Usage:
 *   import { isFlag, getFlag, getAllFlags } from "@/lib/feature-flags"
 *   if (await isFlag("ai_generation")) { ... }
 *   if (await isFlag("team_features", { plan: "pro", workspaceId: "ws_123" })) { ... }
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { db } from "@/lib/db"
import { unstable_cache } from "next/cache"

export interface FlagContext {
  plan?: string       // user's subscription plan
  workspaceId?: string // user's workspace ID
  userId?: string      // for deterministic rollout hash
}

interface FlagRecord {
  key: string
  enabled: boolean
  scope: string
  rolloutPercent: number | null
  targetWorkspaces: string[] | null
  targetPlans: string[] | null
}

async function loadFlags(): Promise<FlagRecord[]> {
  const flags = await db.featureFlag.findMany({
    select: {
      key: true, enabled: true, scope: true,
      rolloutPercent: true, targetWorkspaces: true, targetPlans: true,
    },
  })
  return flags.map(f => ({
    ...f,
    targetWorkspaces: (f.targetWorkspaces as string[] | null),
    targetPlans: (f.targetPlans as string[] | null),
  }))
}

// Cache all flags for 15s — fast reads, near-realtime updates
const cachedFlags = unstable_cache(loadFlags, ["feature-flags-all"], { revalidate: 15 })

/** Outside a Next.js request (scripts, workers, test suites) there is no
 *  cache to read through, and unstable_cache throws: read the table. */
async function getCachedFlags(): Promise<FlagRecord[]> {
  try {
    return await cachedFlags()
  } catch (e) {
    if (/incrementalCache missing/i.test((e as Error)?.message ?? "")) return loadFlags()
    throw e
  }
}

/**
 * Deterministic hash for consistent rollout per user
 */
function hashPercent(key: string, userId: string): number {
  let hash = 0
  const str = `${key}:${userId}`
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash // Convert to 32-bit int
  }
  return Math.abs(hash) % 100
}

/**
 * Check if a feature flag is enabled.
 * Supports: global toggle, rollout %, plan gating, workspace targeting.
 */
export async function isFlag(key: string, ctx?: FlagContext): Promise<boolean> {
  const flags = await getCachedFlags()
  const flag = flags.find(f => f.key === key)

  if (!flag) return false          // unknown flag = off
  if (!flag.enabled) return false  // master toggle off

  // Plan gating: if targetPlans is set, user must be on one
  if (flag.targetPlans && flag.targetPlans.length > 0) {
    if (!ctx?.plan || !flag.targetPlans.includes(ctx.plan)) return false
  }

  // Workspace targeting: if set, workspace must be in list
  if (flag.targetWorkspaces && flag.targetWorkspaces.length > 0) {
    if (!ctx?.workspaceId || !flag.targetWorkspaces.includes(ctx.workspaceId)) return false
  }

  // Rollout percentage: deterministic per user
  if (flag.rolloutPercent != null && flag.rolloutPercent < 100) {
    if (!ctx?.userId) return false  // no user = can't hash = off
    return hashPercent(key, ctx.userId) < flag.rolloutPercent
  }

  return true
}

/**
 * Get raw flag record (for admin/debugging)
 */
export async function getFlag(key: string): Promise<FlagRecord | null> {
  const flags = await getCachedFlags()
  return flags.find(f => f.key === key) ?? null
}

/**
 * Get all flags (for dashboard stats)
 */
export async function getAllFlags(): Promise<FlagRecord[]> {
  return getCachedFlags()
}

/**
 * Check multiple flags at once (batch)
 */
export async function checkFlags(keys: string[], ctx?: FlagContext): Promise<Record<string, boolean>> {
  const result: Record<string, boolean> = {}
  for (const key of keys) {
    result[key] = await isFlag(key, ctx)
  }
  return result
}
