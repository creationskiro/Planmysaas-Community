/**
 * Common auth + rate-limit gate for `POST /api/ideas/[id]/run-*` endpoints.
 *
 * All four run routes (run-v2 / run-quick / run-full / run-upgrade) start with
 * the same five-step prelude:
 *   1. session payload exists (else 401)
 *   2. user's email is verified (else 403)
 *   3. resolve `{ id: ideaId } = await ctx.params`
 *   4. anti-abuse rate-limit per user (R6 — 8 starts/min, else 429)
 *   5. proceed with the route's specific logic
 *
 * This helper centralises 1–4 so the routes stop drifting on wording, status
 * codes, or rate-limit policy. Returns a discriminated union the caller
 * pattern-matches without try/catch.
 */

import type { NextResponse } from "next/server"
import { NextResponse as NR } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { rateLimit } from "@/lib/security"
import { db } from "@/lib/db"
import type { PlanId } from "@/lib/credits/plans"

interface GateOk {
  ok:     true
  userId: string
  ideaId: string
}

interface GateDeny {
  ok:       false
  /** The exact NextResponse the route should `return` — wire it through as-is. */
  response: NextResponse
}

export type RunGateResult = GateOk | GateDeny

/**
 * Run the shared gate. Returns `{ ok: true, userId, ideaId }` to proceed,
 * or `{ ok: false, response }` carrying the 401 / 403 / 429 to return.
 *
 * Rate-limit policy: 8 run-starts per user per minute. Generous for genuine
 * use; the credits ledger enforces the economic limit separately. The key is
 * scoped per user so workspace-level concurrency is unaffected.
 */
export async function gateIdeaRunRequest(
  ctx: { params: Promise<{ id: string }> },
): Promise<RunGateResult> {
  const payload = await getSessionPayload()
  if (!payload?.sub) {
    return {
      ok:       false,
      response: NR.json({ error: "Unauthorized" }, { status: 401 }),
    }
  }
  if (payload.emailVerified === false) {
    return {
      ok:       false,
      response: NR.json(
        { error: "Verify your email before running validation." },
        { status: 403 },
      ),
    }
  }

  const userId = payload.sub
  const { id: ideaId } = await ctx.params

  // Anti-abuse: cap run-starts per user to stop scripted spam / "AI-lottery"
  // hammering. Credits enforce the economic limit; this is the security gate.
  const rl = await rateLimit(`ideas:run:${userId}`, { limit: 8, windowMs: 60_000 })
  if (!rl.allowed) {
    return {
      ok:       false,
      response: NR.json(
        { error: "Too many validation runs — wait a minute and try again.", code: "rate_limited" },
        { status: 429 },
      ),
    }
  }

  return { ok: true, userId, ideaId }
}

// ── Plan-tier daily ceiling (R6 mitigation) ───────────────────────────────
//
// The per-minute rateLimit above stops scripted spam. This helper enforces a
// workspace-level 24h ceiling that scales with plan — the "Free tier abuse"
// risk from docs/idea-validation/09-RISKS.md (R6). Limits intentionally hold
// well above legitimate-founder pace; the ceiling exists for adversarial
// patterns (botnet-driven free-credit harvesting, AI-roulette farming).
//
// Ceiling rationale per plan:
//   · free    → 2 / 24h — a solo founder validating one or two ideas/day
//   · starter → 5 / 24h — early indie founder iterating
//   · pro     → 15 / 24h — agency exploring multiple ideas
//   · team    → 30 / 24h — a small studio with team-wide validation
//
// Failure-open posture (DB outage): the underlying rateLimit() helper fails
// open by default (non-strict). For abuse protection that's intentional —
// we don't want a DB hiccup to nuke legitimate founders mid-flow. Volume
// abuse on the credit ledger is a separate path that's strict.

const DAILY_WINDOW_MS = 24 * 60 * 60_000

export async function enforceDailyValidationLimit(args: {
  workspaceId: string
}): Promise<{ allowed: true } | { allowed: false; response: NextResponse }> {
  // Community Edition: runs on the operator's own AI keys, so the daily cap
  // is the operator's choice. CE_DAILY_VALIDATION_LIMIT unset or 0 = no cap.
  const plan: PlanId = "team"
  const limit = Number(process.env.CE_DAILY_VALIDATION_LIMIT) || 0
  if (limit <= 0) return { allowed: true }

  const rl = await rateLimit(`validation:daily:${args.workspaceId}`, {
    limit,
    windowMs: DAILY_WINDOW_MS,
  })

  if (!rl.allowed) {
    const hoursToReset = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 3_600_000))
    return {
      allowed: false,
      response: NR.json(
        {
          error: `Daily validation limit reached for the ${plan} plan (${limit}/day). Resets in ~${hoursToReset}h.`,
          code: "daily_limit_reached",
          plan,
          limit,
          resetAt: rl.resetAt,
        },
        { status: 429 },
      ),
    }
  }

  return { allowed: true }
}
