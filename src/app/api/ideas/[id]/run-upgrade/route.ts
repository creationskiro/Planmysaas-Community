/**
 * POST /api/ideas/[id]/run-upgrade
 * ───────────────────────────────────────────────────────────────────────────
 * Kicks off the Upgrade Analysis pipeline (5 sections: U.1 snapshot,
 * U.2 positioning, U.3 tech-debt, U.4 opportunity, U.5 upgrade-verdict —
 * ~3-4 min, 100 credits).
 *
 * Mirrors /run-quick semantics, with three differences:
 *   1. Only ideas with `kind="upgrade"` are eligible.
 *   2. Charge action is "idea-validation.upgrade" (separate ledger slug for
 *      analytics + admin filtering — same 100-credit price as quick).
 *   3. Tier passed to the orchestrator is "upgrade-quick", which routes the
 *      execution plan to U.1–U.5 instead of the 5 greenfield Quick sections.
 *
 * Idempotency, status gating, and the synchronous-charge-then-after()
 * background spawn pattern are identical to /run-quick.
 *
 * ⚠️ v1 FALLBACK ONLY — not a bug that this uses the @deprecated flat
 * "idea-validation.upgrade" (100 cr) action. The live v2 path is
 * POST /api/ideas/[id]/run-v2, which is kind-aware and charges PER SECTION
 * (orchestrator-v2). The report client only routes here when the
 * NEXT_PUBLIC_IDEA_VALIDATION_V2_ENABLED flag is OFF. When the flag flips to
 * v2, upgrade analysis moves to per-section pricing automatically and this
 * route is retired. Keep it until the flag is on in prod so upgrade ideas
 * still run on the v1 path during the dark-ship window.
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
  type UpgradeIntakeAnswers,
} from "@/lib/idea-validation/types"

export const runtime = "nodejs"
export const maxDuration = 30

// If the idea is already running OR done in ANY tier, this is a no-op.
// (A second click while the report is generating shouldn't double-charge.)
const IDEMPOTENT_STATUSES: ReadonlySet<IdeaStatus> = new Set([
  "quick_running",
  "quick_done",
  "full_running",
  "full_done",
  "upgrade_running",
  "upgrade_done",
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

  // ── 1. Fetch + workspace gate (creator-only) ─────────────────────────────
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
      kind: true,
      workspaceId: true,
      rawInput: true,
      intakeAnswers: true,
      status: true,
    },
  })
  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  // ── 2. Kind gate — run-upgrade is only for kind="upgrade" ideas.
  if (idea.kind !== "upgrade") {
    return NextResponse.json(
      {
        error:
          `Upgrade analysis is only available for kind="upgrade" ideas. This idea is kind="${idea.kind}" — use /run-quick or /run-full instead.`,
      },
      { status: 409 },
    )
  }

  const status = idea.status as IdeaStatus

  // ── 3. Idempotency: already running/done → return state, don't re-spawn ──
  if (IDEMPOTENT_STATUSES.has(status)) {
    return NextResponse.json(
      {
        ok: true,
        idempotent: true,
        ideaId: idea.id,
        status,
        message:
          status.endsWith("_done")
            ? "Analysis already generated. Open the report to view it."
            : "Analysis already in progress.",
      },
      { status: 200 },
    )
  }

  // ── 4. Status gate ───────────────────────────────────────────────────────
  if (!ELIGIBLE_PRE_RUN.has(status)) {
    return NextResponse.json(
      { error: `Cannot start Upgrade Analysis from status "${status}".` },
      { status: 409 },
    )
  }

  // ── 5. Validate the upgrade intake is at least minimally populated. The
  //      UpgradeIntakeClient enforces this on submit, but a direct API
  //      caller could bypass — we keep the orchestrator from launching with
  //      a blank goal. (Schema-strict validation already ran during PATCH;
  //      here we just confirm the required field is present.)
  // intakeAnswers is JSON (could be array/scalar/null in the DB type); cast
  // via unknown so TS lets us narrow at runtime via the .upgradeGoal check.
  const upgradeIntake = (idea.intakeAnswers as unknown) as UpgradeIntakeAnswers | undefined
  if (!upgradeIntake?.upgradeGoal || upgradeIntake.upgradeGoal.trim().length < 40) {
    return NextResponse.json(
      { error: "Intake incomplete — fill in the v2 goal before running." },
      { status: 422 },
    )
  }

  // ── 6. Credit charge — synchronous, atomic.
  // One metered run: the charge below and every model call of the pipeline
  // (in after()) share its id — lib/ai/usage-context.ts.
  startRun({ action: "idea-validation", workspaceId: idea.workspaceId, userId, ideaId: idea.id })

  let chargeResult: { cost: number; balanceAfter: number }
  try {
    chargeResult = await charge({
      workspaceId: idea.workspaceId,
      action: "idea-validation.upgrade",
      userId,
      note: `Upgrade Analysis for idea ${ideaId}`,
    })
  } catch (e) {
    if (e instanceof CreditError) {
      return NextResponse.json(
        { error: e.message, code: e.code },
        { status: 402 },
      )
    }
    throw e
  }

  // ── 7. Stamp the charge on the idea row. We piggyback on quickCreditsCharged
  //      because the orchestrator's refund path reads it (same code, same
  //      column — see orchestrator §refund block).
  await db.idea.update({
    where: { id: idea.id },
    data: {
      quickCreditsCharged: chargeResult.cost,
    },
  }).catch(() => null)

  // ── 8. Spawn generation in the background via after().
  after(bindRun(async () => {
    try {
      await runIdeaPipeline({
        ideaId: idea.id,
        rawInput: idea.rawInput,
        // Greenfield-shape intake is always {} for upgrade ideas; the
        // orchestrator forwards upgradeIntake to U.1–U.5 prompts instead.
        intake: {} as IntakeAnswers,
        upgradeIntake,
        tier: "upgrade-quick",
      })
    } catch (e) {
      console.error(
        `[idea-validation] background pipeline crashed for ${idea.id}:`,
        (e as Error)?.message,
        (e as Error)?.stack,
      )
      await db.idea.update({
        where: { id: idea.id },
        data: { status: "intake_complete" },
      }).catch(() => null)
    }
  }))

  return NextResponse.json(
    {
      ok: true,
      idempotent: false,
      ideaId: idea.id,
      status: "upgrade_running" satisfies IdeaStatus,
      creditsCharged: chargeResult.cost,
      creditsRemaining: chargeResult.balanceAfter,
      streamUrl: `/api/ideas/${idea.id}/stream`,
    },
    { status: 202 },
  )
}
