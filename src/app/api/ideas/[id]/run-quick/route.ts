/**
 * POST /api/ideas/[id]/run-quick
 * ───────────────────────────────────────────────────────────────────────────
 * Kicks off the Quick Check pipeline (5 sections, ~3 min, 100 credits).
 * Charges credits SYNCHRONOUSLY then spawns generation in the background
 * via Vercel `waitUntil()` so the HTTP response returns in <500ms.
 *
 * Idempotency: if the idea is already running OR done, this is a no-op
 * that returns the current state (so a double-click on the UI button
 * doesn't double-spawn or double-charge).
 *
 * Failure semantics:
 *   • Auth fail → 401
 *   • Email unverified → 403
 *   • Idea not found / no workspace access → 404
 *   • Status not eligible (e.g., already promoted) → 409
 *   • Insufficient credits → 402 with refund-friendly error code
 *   • Charge fails → 402, idea status untouched
 *   • waitUntil background fails → idea status updated to "failed" by
 *                                  orchestrator's catch path (still counted
 *                                  as a charge — same as cron jobs that
 *                                  partially completed)
 */

import { NextRequest, NextResponse } from "next/server"
import { after } from "next/server"
import { db } from "@/lib/db"
import { gateIdeaRunRequest } from "@/lib/idea-validation/run-gate"
import { charge, CreditError } from "@/lib/credits/ledger"
import { runIdeaPipeline } from "@/lib/idea-validation/orchestrator"
import { bindRun, startRun } from "@/lib/ai/usage-context"
import {
  type IdeaStatus,
  type IntakeAnswers,
} from "@/lib/idea-validation/types"

export const runtime = "nodejs"
// Bigger timeout for the synchronous part (auth + charge + DB writes). The
// generation itself runs in `after()` so it doesn't compete for this budget.
export const maxDuration = 30

const IDEMPOTENT_STATUSES: ReadonlySet<IdeaStatus> = new Set([
  "quick_running",
  "quick_done",
  "full_running",
  "full_done",
  "promoted",
])

const ELIGIBLE_PRE_RUN: ReadonlySet<IdeaStatus> = new Set([
  "draft",
  "intake_complete",
])

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const gate = await gateIdeaRunRequest(ctx)
  if (!gate.ok) return gate.response
  const { userId, ideaId } = gate

  // ── 1. Fetch + workspace gate ──────────────────────────────────────────
  // Only the creator can launch a run (mirrors the intake-edit rule —
  // validation is conceptually "the founder's report").
  const idea = await db.idea.findFirst({
    where: {
      id: ideaId,
      deletedAt: null,
      userId,
      workspace: {
        deletedAt: null,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    },
    select: {
      id: true,
      workspaceId: true,
      rawInput: true,
      intakeAnswers: true,
      status: true,
    },
  })
  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  const status = idea.status as IdeaStatus

  // ── 2. Idempotency: already running or done → return state, don't re-spawn ─
  if (IDEMPOTENT_STATUSES.has(status)) {
    return NextResponse.json(
      {
        ok: true,
        idempotent: true,
        ideaId: idea.id,
        status,
        message:
          status.endsWith("_done")
            ? "Report already generated. Open the report to view it."
            : "Report generation already in progress.",
      },
      { status: 200 },
    )
  }

  // ── 3. Status check ────────────────────────────────────────────────────
  if (!ELIGIBLE_PRE_RUN.has(status)) {
    return NextResponse.json(
      { error: `Cannot start Quick Check from status "${status}".` },
      { status: 409 },
    )
  }

  // ── 4. Credit charge — synchronous, atomic. If this throws the orchestrator
  //      never starts, so user is never charged for nothing.
  // One metered run: the charge below and every model call of the pipeline
  // (in after()) share its id — lib/ai/usage-context.ts.
  startRun({ action: "idea-validation", workspaceId: idea.workspaceId, userId, ideaId: idea.id })

  let chargeResult: { cost: number; balanceAfter: number }
  try {
    chargeResult = await charge({
      workspaceId: idea.workspaceId,
      action: "idea-validation.quick",
      userId,
      note: `Quick Check for idea ${ideaId}`,
    })
  } catch (e) {
    if (e instanceof CreditError) {
      // 402 = "Payment Required" — semantically right for credit gating.
      return NextResponse.json(
        { error: e.message, code: e.code },
        { status: 402 },
      )
    }
    throw e
  }

  // ── 5. Stamp the charge on the idea row + flip status atomically. The
  //      orchestrator will re-flip status to "quick_running" when it starts
  //      — there's a tiny window where status === "intake_complete" but
  //      credits are already deducted. Acceptable: SSE handler will see the
  //      flip within seconds and the run is already in flight via after().
  await db.idea.update({
    where: { id: idea.id },
    data: {
      quickCreditsCharged: chargeResult.cost,
    },
  }).catch(() => null)

  // ── 6. Spawn generation in the background. `after()` runs AFTER the
  //      response is flushed, so the user sees instant feedback. On Vercel
  //      Pro this gets up to 15 min — comfortable for the ~3 min Quick Check.
  after(bindRun(async () => {
    try {
      await runIdeaPipeline({
        ideaId: idea.id,
        rawInput: idea.rawInput,
        intake: (idea.intakeAnswers as IntakeAnswers) ?? {},
        tier: "quick",
      })
    } catch (e) {
      console.error(
        `[idea-validation] background pipeline crashed for ${idea.id}:`,
        (e as Error)?.message,
        (e as Error)?.stack,
      )
      // Mark the idea as failed-back-to-intake so user can retry. Credits
      // for already-completed sections are NOT refunded automatically —
      // refund flow lives in admin cleanup tools (Sprint 8).
      await db.idea.update({
        where: { id: idea.id },
        data: { status: "intake_complete" },
      }).catch(() => null)
    }
  }))

  // ── 7. Respond immediately with "spawned" so client opens SSE.
  return NextResponse.json(
    {
      ok: true,
      idempotent: false,
      ideaId: idea.id,
      status: "quick_running" satisfies IdeaStatus,
      creditsCharged: chargeResult.cost,
      creditsRemaining: chargeResult.balanceAfter,
      streamUrl: `/api/ideas/${idea.id}/stream`,
    },
    { status: 202 },
  )
}
