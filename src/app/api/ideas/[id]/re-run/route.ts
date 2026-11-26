/**
 * POST /api/ideas/[id]/re-run
 * ───────────────────────────────────────────────────────────────────────────
 * Sprint 7.10 — re-validate an existing Idea.
 *
 * Founder visits an old report, clicks "Re-validate" (e.g. market shifted,
 * intake answers changed, or they just want a fresh AI take). We DO NOT
 * mutate the original Idea — instead we create a NEW Idea row that copies
 * `rawInput` + `intakeAnswers` and links to the predecessor via
 * `supersededByIdeaId`. The new Idea is the canonical "current" view; the
 * old one stays read-only as historical record. UI surfaces a version
 * selector when a chain exists.
 *
 * Why a new row instead of in-place re-run:
 *   • Preserves the original report (audit trail / "what did we know when
 *     we made this decision")
 *   • A promoted Project keeps pointing at its original snapshot —
 *     re-validation doesn't silently change what generators read
 *   • Founder can compare versions side-by-side later
 *
 * The new Idea starts in `draft` status — caller is responsible for
 * routing to /app/ideas/[newId] (or /intake) where they can edit answers
 * and click "Run Quick Check" to actually generate.
 */

import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { rateLimit } from "@/lib/security"

export const runtime = "nodejs"

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: sourceIdeaId } = await params

  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const user = await db.user.findUnique({ where: { id: payload.sub }, select: { id: true } })
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // Per-user rate limit — re-runs are cheap (just a row insert) but a
  // scripted client could spam the chain to bloat the DB.
  const rl = await rateLimit(`ideas:rerun:${user.id}`, { limit: 6, windowMs: 60_000 })
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many re-runs — wait a minute and retry." }, { status: 429 })
  }

  const activeWorkspaceId = await getActiveWorkspaceId()
  if (!activeWorkspaceId) {
    return NextResponse.json({ error: "No active workspace selected" }, { status: 400 })
  }

  // Load source — verify ownership + grab the fields we copy forward.
  const source = await db.idea.findUnique({
    where:  { id: sourceIdeaId },
    select: {
      id:            true,
      workspaceId:   true,
      rawInput:      true,
      intakeAnswers: true,
      supersededByIdeaId: true,
    },
  })
  if (!source) return NextResponse.json({ error: "Source idea not found" }, { status: 404 })
  if (source.workspaceId !== activeWorkspaceId) {
    return NextResponse.json({ error: "Source idea does not belong to this workspace" }, { status: 403 })
  }

  // Don't allow stacking — if THIS Idea is already superseded, the founder
  // should re-run from the latest in the chain, not from a stale ancestor.
  if (source.supersededByIdeaId) {
    return NextResponse.json({
      error: "This Idea has already been re-validated. Open the latest version of the chain to re-run again.",
      latestIdeaId: source.supersededByIdeaId,
    }, { status: 409 })
  }

  // Create the new Idea + back-link the source in a single transaction.
  const result = await db.$transaction(async (tx) => {
    const newIdea = await tx.idea.create({
      data: {
        workspaceId:   source.workspaceId,
        userId:        user.id,
        rawInput:      source.rawInput,
        intakeAnswers: (source.intakeAnswers ?? {}) as object,
        status:        "intake_complete",
      },
      select: { id: true, createdAt: true },
    })

    await tx.idea.update({
      where: { id: source.id },
      data:  { supersededByIdeaId: newIdea.id },
    })

    return newIdea
  })

  revalidatePath(`/app/ideas/${sourceIdeaId}`)
  revalidatePath(`/app/ideas/${result.id}`)

  return NextResponse.json({
    ok: true,
    newIdeaId: result.id,
    supersedesIdeaId: sourceIdeaId,
    message: "New Idea version created. Open it and click Run Quick Check to validate.",
  }, { status: 201 })
}
