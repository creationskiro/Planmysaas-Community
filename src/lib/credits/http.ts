// Community Edition: no credits, so no request is ever blocked for payment.
// Same signatures as the hosted app's helpers; see ./ledger.ts.

import type { NextResponse } from "next/server"
import type { CreditAction } from "./plans"
import { UNLIMITED_CREDITS } from "./ledger"

export async function preflightOr402(_params: {
  workspaceId: string
  action: CreditAction
  projectId?: string
}): Promise<NextResponse | null> {
  return null
}

export async function chargeAndReturn(_params: {
  workspaceId: string
  action: CreditAction
  projectId?: string
  userId?: string
  note?: string
}): Promise<number | undefined> {
  return UNLIMITED_CREDITS
}

export async function balanceGateOr402(_workspaceId: string | null | undefined): Promise<NextResponse | null> {
  return null
}
