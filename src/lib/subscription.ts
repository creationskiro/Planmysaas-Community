import { db } from "@/lib/db"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"

// ────────────────────────────────────────────────────────────────────────────
// Access check — kept as a shim for callers that still read
// `access.status`. The 7-day trial model has been replaced by credits, so
// access is always "active" as long as a workspace exists. New work is
// gated by the credit system (see lib/credits/*), not by trial expiry.
// Generated data stays readable forever.
//
// HISTORY (2026-04-19 userflow audit P0-3): this file used to export a
// function literally named `getWorkspaceAccess(userId)` that collided with
// the per-workspace `getWorkspaceAccess(workspaceId, userId)` in
// `lib/workspaces/access.ts`. The old one also did a `findFirst` with NO
// orderBy, making the active-workspace pick non-deterministic for users
// with multiple workspaces (plan chip flipped between requests). It has
// been renamed to `getActiveWorkspaceEntitlement` and now delegates to the
// authoritative active-workspace resolver so the AppShell's plan chip is
// always consistent with the sidebar's active selection.
// ────────────────────────────────────────────────────────────────────────────

export type AccessStatus = "active" | "no_workspace"

export interface WorkspaceAccess {
  status: AccessStatus
  /** Always 0 under the credit model. Kept for signature compat. */
  daysLeft: number
  /** Legacy field. Always null under the credit model. */
  trialEndsAt: Date | null
  plan: string
}

/**
 * Entitlement + access check for the caller's ACTIVE workspace.
 *
 * Resolves the active workspace via the same `getActiveWorkspaceId()` used
 * by the sidebar + every /api/* route, so every chrome surface sees the
 * same plan + entitlement. Returns `no_workspace` only when the user has
 * literally no workspace at all.
 */
export async function getActiveWorkspaceEntitlement(_userId: string): Promise<WorkspaceAccess> {
  // Cache wrapper intentionally removed (userflow audit F12). Previous
  // unstable_cache keyed only on userId meant that a user switching
  // workspaces saw the PREVIOUS workspace's plan chip for up to 30s —
  // which could trigger an accidental upgrade prompt or let a free-plan
  // workspace briefly appear as Pro in the AppShell. The underlying reads
  // below are indexed findUnique lookups that take ~1–2ms uncached; not
  // worth the correctness cost of stale plan state after a switch.
  const activeId = await getActiveWorkspaceId()
  if (!activeId) {
    return { status: "no_workspace" as const, daysLeft: 0, trialEndsAt: null, plan: "free" }
  }

  // Community Edition: no subscriptions; every workspace has every feature.
  const workspace = await db.workspace.findUnique({ where: { id: activeId }, select: { id: true } })
  if (!workspace) {
    return { status: "no_workspace" as const, daysLeft: 0, trialEndsAt: null, plan: "free" }
  }
  const plan = "team"

  return { status: "active" as const, daysLeft: 0, trialEndsAt: null, plan }
}

