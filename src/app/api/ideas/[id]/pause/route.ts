/**
 * POST /api/ideas/[id]/pause
 * ───────────────────────────────────────────────────────────────────────────
 * User-initiated pause for an in-flight validation run.
 *
 * Mechanism:
 *   1. Validates auth + workspace ownership.
 *   2. Flips Idea.status from {quick,full,upgrade}_running → "intake_complete"
 *      and stamps `userPausedAt` in fullReport / quickReport JSON metadata.
 *   3. Orchestrator-v3 re-reads idea.status at the top of every section
 *      iteration. When it sees the status is no longer one of the running
 *      states, it breaks out of the loop cleanly. The currently in-flight
 *      section (if any) is allowed to complete; its credit charge is NOT
 *      refunded. Sections still at "pending" stay pending → user can later
 *      resume by hitting /api/ideas/[id]/run-v2 again, which is idempotent
 *      and picks up from the first pending row.
 *
 * Why "intake_complete" for the paused state instead of a new value?
 *   - Avoids a Prisma schema change. Status is a free-form String column
 *     so we could add anything, but the report viewer already treats this
 *     status as "ready to start", which matches paused semantics.
 *   - The metadata flag `userPausedAt` lets the UI distinguish a freshly-
 *     intaked idea (resume should be one click, no re-intake) from one
 *     that's truly fresh.
 *
 * Idempotence:
 *   - Already paused / never started → 200 with `paused: true`
 *   - Already complete / promoted   → 200 with `paused: false, reason: ...`
 *
 * Response: 200 always for valid auth (idempotent). 401 if no session,
 * 404 if idea not found / no workspace access.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import type { IdeaStatus } from "@/lib/idea-validation/types"

export const runtime = "nodejs"

const RUNNING_STATUSES: ReadonlySet<IdeaStatus> = new Set([
  "quick_running",
  "full_running",
  "upgrade_running",
])

const TERMINAL_STATUSES: ReadonlySet<IdeaStatus> = new Set([
  "quick_done",
  "full_done",
  "upgrade_done",
  "promoted",
])

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const payload = await getSessionPayload()
  if (!payload?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const userId = payload.sub

  const idea = await db.idea.findFirst({
    where: {
      id,
      deletedAt: null,
      workspace: {
        deletedAt: null,
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
    },
    select: {
      id:          true,
      status:      true,
      kind:        true,
      fullReport:  true,
      quickReport: true,
    },
  })

  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  const status = idea.status as IdeaStatus

  if (TERMINAL_STATUSES.has(status)) {
    return NextResponse.json({
      paused: false,
      reason: "Already complete — nothing to pause.",
    })
  }

  if (!RUNNING_STATUSES.has(status)) {
    return NextResponse.json({
      paused: true,
      reason: "Already paused (or never started).",
    })
  }

  const isUpgrade = idea.kind === "upgrade"
  const reportField = isUpgrade ? "quickReport" : "fullReport"
  const currentReport = (isUpgrade ? idea.quickReport : idea.fullReport) as Record<
    string,
    unknown
  > | null

  const pausedReport = {
    ...(currentReport ?? {}),
    userPausedAt: new Date().toISOString(),
  }

  await db.idea.update({
    where: { id: idea.id },
    data: {
      status:       "intake_complete",
      [reportField]: pausedReport,
    },
  })

  return NextResponse.json({ paused: true })
}
