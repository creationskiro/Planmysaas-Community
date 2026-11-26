// ────────────────────────────────────────────────────────────────────────────
// Community Edition: no credits.
//
// The hosted app charges credits for AI work. A self-hosted install runs on
// the operator's own AI provider keys, so nothing here is billed: preflight
// always passes, charges and refunds are no-ops, and every balance reads as
// UNLIMITED_CREDITS. The exports keep the hosted app's signatures so callers
// compile unchanged.
// ────────────────────────────────────────────────────────────────────────────

import type { CreditAction, PlanId } from "./plans"

/** What a balance reads as on a self-hosted install. */
export const UNLIMITED_CREDITS = 1_000_000

export class CreditError extends Error {
  code:
    | "plan_gate"
    | "insufficient_credits"
    | "regen_limit"
    | "polish_limit"
    | "project_limit"
    | "unknown_action"
    | "workspace_not_found"
  required?: number
  balance?: number
  requiredPlan?: PlanId
  used?: number
  cap?: number
  constructor(code: CreditError["code"], message: string, extras?: Partial<CreditError>) {
    super(message)
    this.code = code
    Object.assign(this, extras ?? {})
  }
}

export async function getBalance(_workspaceId: string): Promise<{
  credits: number
  plan: PlanId
  creditsGrantedPlan: PlanId | null
  lifetimeCredits: number
  lifetimeSpent: number
}> {
  return { credits: UNLIMITED_CREDITS, plan: "team", creditsGrantedPlan: "team", lifetimeCredits: 0, lifetimeSpent: 0 }
}

export async function preflight(
  _workspaceId: string,
  _action: CreditAction,
  _opts: { projectId?: string } = {},
): Promise<{ cost: number; balance: number; plan: PlanId }> {
  return { cost: 0, balance: UNLIMITED_CREDITS, plan: "team" }
}

export async function charge(_params: {
  workspaceId: string
  action: CreditAction
  userId?: string
  projectId?: string
  note?: string
}): Promise<{ cost: number; balanceAfter: number }> {
  return { cost: 0, balanceAfter: UNLIMITED_CREDITS }
}

export async function refund(_params: {
  workspaceId: string
  amount: number
  reason: string
  userId?: string
  projectId?: string
  note?: string
}): Promise<{ balanceAfter: number }> {
  return { balanceAfter: UNLIMITED_CREDITS }
}

export interface BillTarget {
  workspaceId: string
  action: string
  userId?: string | null
  projectId?: string | null
}

export async function billRun(_target: BillTarget): Promise<{ charged: number; balanceAfter: number } | null> {
  return null
}

export async function billRunQuietly(_target: BillTarget): Promise<void> {}

export async function settleCurrentRun(): Promise<void> {}
