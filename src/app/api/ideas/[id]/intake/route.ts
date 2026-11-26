/**
 * PATCH /api/ideas/[id]/intake — save conversational follow-up answers.
 *
 * Called once per intake step (5 total) by the progressive-disclosure UI.
 * Each call is a partial update — only fields present in the body get
 * written; existing fields are preserved (see mergeIntakeAnswers).
 *
 * On the final step, the UI passes ?finalize=true which advances the
 * idea status from "draft" to "intake_complete" so downstream report
 * generation knows it's safe to run.
 */

import { NextRequest, NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import {
  intakeAnswersSchema,
  upgradeIntakeAnswersObjectSchema,
  mergeIntakeAnswers,
  computeIntakeProgress,
} from "@/lib/idea-validation/intake"
import {
  type IdeaStatus,
  type IntakeAnswers,
} from "@/lib/idea-validation/types"

export const runtime = "nodejs"

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const payload = await getSessionPayload()
  if (!payload?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (payload.emailVerified === false) {
    return NextResponse.json(
      { error: "Verify your email first." },
      { status: 403 },
    )
  }
  const userId = payload.sub
  const { id } = await ctx.params

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const finalize = new URL(req.url).searchParams.get("finalize") === "true"

  // Fetch + workspace-access check in one query. Only the creator can edit
  // intake — workspace owner doesn't get write access here, since intake
  // is conceptually "the founder's voice" and shouldn't be tweaked by
  // collaborators (avoids "who did the validation?" confusion later).
  //
  // 2026-05-16 — added `kind` to the projection so we know which intake
  // shape to validate against. Pre-G.1 rows have kind="new" via column
  // default.
  const idea = await db.idea.findFirst({
    where: {
      id,
      deletedAt: null,
      userId,                 // creator-only
      workspace: {
        deletedAt: null,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    },
    select: { id: true, kind: true, intakeAnswers: true, status: true },
  })
  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  // Block intake edits once a report has been generated. Editing answers
  // mid-report would invalidate the existing output without regenerating.
  if (
    idea.status === "quick_running" ||
    idea.status === "full_running" ||
    idea.status === "upgrade_running" ||
    idea.status === "quick_done" ||
    idea.status === "full_done" ||
    idea.status === "upgrade_done" ||
    idea.status === "promoted"
  ) {
    return NextResponse.json(
      {
        error:
          "Cannot edit intake after report has started — re-run validation first.",
      },
      { status: 409 },
    )
  }

  // Validate body against the schema matching the idea's kind. Upgrade
  // and greenfield shapes are mutually exclusive — sending the wrong one
  // earns a precise error message rather than silent field drops.
  const parsed = idea.kind === "upgrade"
    ? upgradeIntakeAnswersObjectSchema.partial().safeParse(body)
    : intakeAnswersSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    )
  }

  // Merge into existing answers. For kind="new" we use the deep
  // mergeIntakeAnswers helper (preserves nested targetUser fields across
  // partial steps). For kind="upgrade" the shape is flat (no nested
  // objects beyond `github` / `publicRepo` / `liveProbe` which are
  // overwritten atomically), so a shallow spread is the right behaviour.
  const existing = (idea.intakeAnswers as Record<string, unknown>) ?? {}
  const merged =
    idea.kind === "upgrade"
      ? { ...existing, ...parsed.data }
      : (mergeIntakeAnswers(existing as IntakeAnswers, parsed.data as IntakeAnswers) as Record<string, unknown>)

  // Progress is meaningful for greenfield's 5-step flow. For upgrade the
  // form is a single page; we treat presence of `upgradeGoal` as 100%.
  const progress =
    idea.kind === "upgrade"
      ? {
          completedSteps: (merged as { upgradeGoal?: string }).upgradeGoal ? 1 : 0,
          totalSteps: 1,
          ratio: (merged as { upgradeGoal?: string }).upgradeGoal ? 1 : 0,
        }
      : computeIntakeProgress(merged as IntakeAnswers)

  // Status advance: only on explicit ?finalize=true. Lets the UI show
  // "Save and continue" for partial updates, then a finalising click for
  // "Save and start validation".
  let nextStatus: IdeaStatus = idea.status as IdeaStatus
  if (finalize && idea.status === "draft") {
    nextStatus = "intake_complete"
  }

  const updated = await db.idea.update({
    where: { id: idea.id },
    data: {
      intakeAnswers: merged as object,
      status: nextStatus,
    },
    select: {
      id: true, intakeAnswers: true, status: true, updatedAt: true,
    },
  })

  return NextResponse.json({
    id: updated.id,
    intakeAnswers: updated.intakeAnswers,
    status: updated.status,
    progress,
    updatedAt: updated.updatedAt.toISOString(),
  })
}
