/**
 * POST /api/ideas/[id]/run-full
 * ───────────────────────────────────────────────────────────────────────────
 * Kicks off the Full Report pipeline with PARTIAL-GENERATION semantics:
 * generate as many sections as the workspace's credit balance allows. When
 * credits run out, the user tops up and re-runs to generate more.
 *
 * Pricing model:
 *   • Per-section cost: 60 credits (idea-validation.section-full).
 *   • Workspace with 340 credits → 5 sections (300 credits charged).
 *   • Workspace with 1320 credits → all 22 sections (the upper bound).
 *   • Workspace with <60 credits → 402 with upgrade hint.
 *
 * Why this beats the all-at-once 1200-credit Full Report:
 *   • No "you must save up 1200 credits" wall — credits-as-you-have works.
 *   • Aligns charging with delivered value (we only charge for sections
 *     we actually attempt to generate).
 *
 * Pre-conditions:
 *   • Quick Check must be done (status === "quick_done") so the verdict +
 *     intake context exist for downstream sections.
 *
 * Idempotency: if Full is already running OR done, returns the current
 * state without re-spawning.
 *
 * Failure semantics:
 *   • 401 unauth, 403 unverified email, 404 not found, 409 wrong status,
 *     402 insufficient credits (with code "credits.insufficient").
 */

import { NextRequest, NextResponse } from "next/server"
import { after } from "next/server"
import { db } from "@/lib/db"
import { gateIdeaRunRequest } from "@/lib/idea-validation/run-gate"
import { charge, CreditError } from "@/lib/credits/ledger"
import { runIdeaPipeline } from "@/lib/idea-validation/orchestrator"
import { getTierSectionKeys } from "@/lib/idea-validation/sections/registry"
import { bindRun, startRun } from "@/lib/ai/usage-context"
import {
  type IdeaStatus,
  type IntakeAnswers,
} from "@/lib/idea-validation/types"

export const runtime = "nodejs"
export const maxDuration = 30

const PER_SECTION_COST = 60   // mirrors CREDIT_COSTS["idea-validation.section-full"]

const IDEMPOTENT_STATUSES: ReadonlySet<IdeaStatus> = new Set([
  "full_running",
  "full_done",
  "promoted",
])

const ELIGIBLE_PRE_RUN: ReadonlySet<IdeaStatus> = new Set(["quick_done"])

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const gate = await gateIdeaRunRequest(ctx)
  if (!gate.ok) return gate.response
  const { userId, ideaId } = gate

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
      workspace: { select: { owner: { select: { credits: true } } } }, // balance is the account's
    },
  })
  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  const status = idea.status as IdeaStatus

  if (IDEMPOTENT_STATUSES.has(status)) {
    return NextResponse.json(
      {
        ok: true,
        idempotent: true,
        ideaId: idea.id,
        status,
        message:
          status === "full_done" || status === "promoted"
            ? "Full Report already generated."
            : "Full Report generation already in progress.",
      },
      { status: 200 },
    )
  }

  if (!ELIGIBLE_PRE_RUN.has(status)) {
    return NextResponse.json(
      { error: `Cannot start Full Report from status "${status}". Run Quick Check first.` },
      { status: 409 },
    )
  }

  // Compute the affordable section count.
  // - balance (snapshotted before charge — race-tolerant: if another writer
  //   debits between now and the charge loop, the loop will fail mid-way
  //   and we refund-by-stopping; no overdraft possible because each charge
  //   call re-checks balance atomically inside the ledger transaction).
  const balance = idea.workspace?.owner.credits ?? 0
  const totalFullSections = getTierSectionKeys("full").length
  const affordable = Math.min(
    totalFullSections,
    Math.floor(balance / PER_SECTION_COST),
  )

  if (affordable < 1) {
    return NextResponse.json(
      {
        error: `You need at least ${PER_SECTION_COST} credits to generate a Full Report section. You have ${balance}.`,
        code: "credits.insufficient",
        balance,
        perSectionCost: PER_SECTION_COST,
      },
      { status: 402 },
    )
  }

  // One metered run: the charge below and every model call of the pipeline
  // (in after()) share its id — lib/ai/usage-context.ts.
  startRun({ action: "idea-validation", workspaceId: idea.workspaceId, userId, ideaId: idea.id })

  // Charge per-section in a loop. Each charge is a separate ledger row
  // (individual audit trail). If the user's balance drops mid-loop (race
  // with another concurrent charge), we stop early; sections we did
  // charge for will run, the rest stay pending for a future top-up run.
  let chargedCount = 0
  let totalCharged = 0
  let lastBalanceAfter = balance
  for (let i = 0; i < affordable; i++) {
    try {
      const result = await charge({
        workspaceId: idea.workspaceId,
        action: "idea-validation.section-full",
        userId,
        note: `Full Report section ${i + 1} for idea ${ideaId}`,
      })
      chargedCount++
      totalCharged += result.cost
      lastBalanceAfter = result.balanceAfter
    } catch (e) {
      if (e instanceof CreditError) {
        // Stopping is fine — we'll run whatever we charged for.
        break
      }
      throw e
    }
  }

  if (chargedCount < 1) {
    return NextResponse.json(
      {
        error: "Could not reserve credits for any section.",
        code: "credits.insufficient",
        balance: lastBalanceAfter,
        perSectionCost: PER_SECTION_COST,
      },
      { status: 402 },
    )
  }

  // Stamp the cumulative charge on the idea row (fullCreditsCharged is
  // additive across runs in case of future top-up follow-up).
  await db.idea.update({
    where: { id: idea.id },
    data: { fullCreditsCharged: totalCharged },
  }).catch(() => null)

  // Spawn the partial pipeline. sectionLimit caps the orchestrator at the
  // first N sections in dependency-respecting order.
  after(bindRun(async () => {
    try {
      await runIdeaPipeline({
        ideaId: idea.id,
        rawInput: idea.rawInput,
        intake: (idea.intakeAnswers as IntakeAnswers) ?? {},
        tier: "full",
        sectionLimit: chargedCount,
      })
    } catch (e) {
      console.error(
        `[idea-validation] full-tier pipeline crashed for ${idea.id}:`,
        (e as Error)?.message,
        (e as Error)?.stack,
      )
      await db.idea.update({
        where: { id: idea.id },
        data: { status: "quick_done" },
      }).catch(() => null)
    }
  }))

  return NextResponse.json(
    {
      ok: true,
      idempotent: false,
      ideaId: idea.id,
      status: "full_running" satisfies IdeaStatus,
      sectionsRequested: chargedCount,
      sectionsTotal: totalFullSections,
      creditsCharged: totalCharged,
      creditsRemaining: lastBalanceAfter,
      streamUrl: `/api/ideas/${idea.id}/stream`,
    },
    { status: 202 },
  )
}
