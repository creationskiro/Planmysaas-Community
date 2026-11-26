// ────────────────────────────────────────────────────────────────────────────
// Effective plan resolution — the plan that governs a workspace is its
// OWNER's account plan, overridden by the account's subscription while that
// subscription is paying (lib/billing/account.ts, 2026-09-30).
//
// History: this used to cross-reference Workspace.plan against a per-workspace
// Subscription and "heal" Workspace.plan on every read, because the two copies
// drifted. Plan and subscription now live on the account, so there is one
// record to read and nothing to heal.
// ────────────────────────────────────────────────────────────────────────────

import type { PlanId } from "@/lib/credits/plans"

// Statuses where the subscription is still paying us. "past_due" counts
// because the user HAS paid — they are just behind on a renewal, and the
// dunning sequence in expire-lapsed-plans now closes that window at day 10
// rather than leaving it open for ever.
//
// "trialing" was in this list and is deliberately not any more. Nothing in the
// codebase ever set it — zero rows have ever held it — so it was a status that
// granted full paid access and that no code path could account for. If trials
// are built later, adding the status back here has to be a deliberate line in
// that work, not something inherited from a branch nobody wrote.

export interface EffectivePlan {
  plan:              PlanId
  source:            "subscription" | "workspace"
  subscriptionStatus: string | null
  subscriptionId:     string | null
  /** Always false — reads no longer write. Kept for callers' shape. */
  healed:            boolean
}

// Community Edition: no subscriptions, so every workspace is on the top plan.
export async function getEffectivePlan(_workspaceId: string): Promise<EffectivePlan> {
  return { plan: "team", source: "workspace", subscriptionStatus: null, subscriptionId: null, healed: false }
}
