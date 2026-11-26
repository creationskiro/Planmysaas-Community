/**
 * POST /api/ideas/[id]/run-v3
 * ───────────────────────────────────────────────────────────────────────────
 * V3 entry point. Gated behind env flag IDEA_VALIDATION_V3=true. When off,
 * returns 404 — the route does not exist for the client.
 *
 * Mirrors /run-v2's request/response shape so client code stays compatible:
 *   Body:     { retryFailed?: boolean }
 *   202:      generation spawned in background
 *   200:      idempotent — already running or finished
 *   401/403:  unauthenticated / unverified
 *   404:      idea not found OR V3 flag disabled
 *   409:      status doesn't allow a run from here
 *   429:      daily limit reached (workspace plan ceiling)
 *
 * The pipeline runs in `after()` so the HTTP response lands <500ms. The
 * client polls /api/ideas/[id]/sections + opens SSE on /stream — same as V2.
 *
 * Failure: outer catch resets to intake_complete so the user can retry. Per-
 * section refund + critique persistence happens inside the orchestrator.
 */

import { NextRequest, NextResponse } from "next/server"
import { after } from "next/server"
import { db } from "@/lib/db"
import { gateIdeaRunRequest, enforceDailyValidationLimit } from "@/lib/idea-validation/run-gate"
import { runIdeaPipelineV3 } from "@/lib/idea-validation/orchestrator-v3"
import { generateIdeaTitle } from "@/lib/idea-validation/title-generator"
import { meteredAction } from "@/lib/ai/usage-context"
import {
  type IdeaStatus,
  type IntakeAnswers,
  type UpgradeIntakeAnswers,
} from "@/lib/idea-validation/types"

export const runtime = "nodejs"
export const maxDuration = 30

const ALREADY_HANDLED: ReadonlySet<IdeaStatus> = new Set([
  "quick_running",
  "full_running",
  "upgrade_running",
  "quick_done",
  "full_done",
  "upgrade_done",
  "promoted",
])

const ELIGIBLE_TO_START: ReadonlySet<IdeaStatus> = new Set([
  "draft",
  "intake_complete",
])

interface PostBody {
  retryFailed?: boolean
}

function isV3Enabled(): boolean {
  return process.env.IDEA_VALIDATION_V3 === "true"
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  // Flag check first — V3 is invisible when off.
  if (!isV3Enabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  // 1. Auth
  const gate = await gateIdeaRunRequest(ctx)
  if (!gate.ok) return gate.response
  const { userId, ideaId } = gate

  // 2. Parse body
  let body: PostBody = {}
  try {
    body = await req.json() as PostBody
  } catch {
    // empty body is fine
  }
  const retryFailed = body.retryFailed === true

  // 3. Fetch idea + workspace gate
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
      kind: true,
    },
  })
  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  const status = idea.status as IdeaStatus
  const kind = (idea.kind === "upgrade" ? "upgrade" : "new") as "new" | "upgrade"

  // 4. Idempotency
  const isRunning = status.endsWith("_running")
  if (isRunning) {
    return NextResponse.json(
      {
        ok: true,
        idempotent: true,
        ideaId: idea.id,
        status,
        message: "Report generation already in progress.",
      },
      { status: 200 },
    )
  }
  if (ALREADY_HANDLED.has(status) && !retryFailed) {
    return NextResponse.json(
      {
        ok: true,
        idempotent: true,
        ideaId: idea.id,
        status,
        message: "Report already generated. Open it to view.",
      },
      { status: 200 },
    )
  }

  // 5. Status check
  const eligibleForResume =
    retryFailed && (status === "quick_done" || status === "full_done" || status === "upgrade_done")
  if (!ELIGIBLE_TO_START.has(status) && !eligibleForResume) {
    return NextResponse.json(
      { error: `Cannot start validation from status "${status}".` },
      { status: 409 },
    )
  }

  // 5b. Daily plan-tier ceiling
  if (!retryFailed) {
    const dailyGate = await enforceDailyValidationLimit({ workspaceId: idea.workspaceId })
    if (!dailyGate.allowed) return dailyGate.response
  }

  // 6. Kind-specific intake validation
  if (kind === "upgrade") {
    const upgradeIntake = idea.intakeAnswers as unknown as UpgradeIntakeAnswers | null
    if (!upgradeIntake?.upgradeGoal || upgradeIntake.upgradeGoal.trim().length < 40) {
      return NextResponse.json(
        {
          error: "Upgrade analysis requires a clear upgrade goal (>=40 chars). Edit the idea's intake and try again.",
        },
        { status: 409 },
      )
    }
  }

  console.log(
    `[run-v3] ${idea.id} kind=${kind} status=${status} retryFailed=${retryFailed} -> dispatching pipeline`,
  )

  // 7. Flip Idea.status to running before dispatch.
  const runningStatus: IdeaStatus = kind === "upgrade" ? "upgrade_running" : "full_running"
  await db.idea.update({
    where: { id: idea.id },
    data: { status: runningStatus },
  }).catch(() => null)

  // 7b. Fire-and-forget title auto-generation (same as V2).
  after(async () => {
    try {
      const fresh = await db.idea.findUnique({
        where: { id: idea.id },
        select: { title: true },
      })
      if (fresh?.title && fresh.title.trim().length > 0) return
      // Its own run, never charged — a byproduct of the validation, whose
      // price covers it (well under $0.01).
      const result = await meteredAction(
        { action: "idea-validation.title", workspaceId: idea.workspaceId, userId, ideaId: idea.id },
        () => generateIdeaTitle(idea.rawInput),
      )
      if (result.title) {
        await db.idea.update({
          where: { id: idea.id },
          data: { title: result.title },
        }).catch(() => null)
      }
    } catch (e) {
      console.warn(
        `[run-v3] title gen failed (non-fatal) for ${idea.id}:`,
        (e as Error)?.message,
      )
    }
  })

  // 8. Spawn pipeline in background.
  after(async () => {
    try {
      await runIdeaPipelineV3({
        ideaId: idea.id,
        workspaceId: idea.workspaceId,
        userId,
        rawIdea: idea.rawInput,
        intake: (idea.intakeAnswers as IntakeAnswers) ?? {},
        upgradeIntake: kind === "upgrade"
          ? (idea.intakeAnswers as unknown as UpgradeIntakeAnswers)
          : undefined,
        kind,
        retryFailedAndBlocked: retryFailed,
      })
    } catch (e) {
      console.error(
        `[run-v3] background pipeline crashed for ${idea.id}:`,
        (e as Error)?.message,
        (e as Error)?.stack,
      )
      await db.idea.update({
        where: { id: idea.id },
        data: { status: "intake_complete" },
      }).catch(() => null)
    }
  })

  // 9. Respond
  return NextResponse.json(
    {
      ok: true,
      idempotent: false,
      ideaId: idea.id,
      status: runningStatus,
      kind,
      retryFailed,
      pipelineVersion: "v3",
      streamUrl: `/api/ideas/${idea.id}/stream`,
    },
    { status: 202 },
  )
}
