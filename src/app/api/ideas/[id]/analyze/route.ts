/**
 * POST /api/ideas/[id]/analyze
 * ───────────────────────────────────────────────────────────────────────────
 * Smart-intake analyzer — reads the idea + existing intake and returns:
 *   • ideaRecap: 1-line "you're building X" recap
 *   • inferred: fields the AI extracted from the idea text
 *   • mustAsk: critical follow-up questions the AI couldn't answer
 *   • niceToHave: optional follow-ups (founder edge, budget, competitor)
 *
 * Called by the intake page right after the idea is captured. UI then
 * skips any step whose answer is already known.
 *
 * Auto-applies inferred fields back to Idea.intakeAnswers so a re-load
 * preserves the AI-detected context.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { analyzeIntake } from "@/lib/idea-validation/intake-analyzer"
import { meteredAction } from "@/lib/ai/usage-context"
import { mergeIntakeAnswers } from "@/lib/idea-validation/intake"
import type { IntakeAnswers } from "@/lib/idea-validation/types"

export const runtime = "nodejs"
export const maxDuration = 30

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (payload.emailVerified === false) {
    return NextResponse.json({ error: "Verify your email first." }, { status: 403 })
  }
  const userId = payload.sub
  const { id } = await ctx.params

  const idea = await db.idea.findFirst({
    where: {
      id,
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
    select: { id: true, workspaceId: true, rawInput: true, intakeAnswers: true },
  })
  if (!idea) return NextResponse.json({ error: "Idea not found" }, { status: 404 })

  const existing = (idea.intakeAnswers as IntakeAnswers) ?? {}

  // Its own run, never charged: it runs on every visit to the intake page, so
  // a charge would bill a refresh. Its cost (well under $0.01) is part of
  // what the validation's price covers; the run keeps it attributed.
  const analysis = await meteredAction(
    { action: "idea-validation.intake", workspaceId: idea.workspaceId, userId, ideaId: idea.id },
    () => analyzeIntake(idea.rawInput, existing),
  )

  // Apply inferred fields back to the stored intake — this means the
  // smart guesses become the user's "current answers" so that:
  //   1. The intake UI can show them pre-filled and let user edit/override
  //   2. If user lands directly on /run-quick the orchestrator already has
  //      the inferred context for prompts.
  const inferredPatch: Partial<IntakeAnswers> = {}
  const inf = analysis.inferred
  if (inf.targetUserType && !existing.targetUser) {
    inferredPatch.targetUser = {
      type: inf.targetUserType,
      ...(inf.targetUserRole ? { role: inf.targetUserRole } : {}),
      ...(inf.targetUserIndustry ? { industry: inf.targetUserIndustry } : {}),
    }
  }
  if (inf.geography && !existing.geography) {
    inferredPatch.geography = inf.geography
    if (inf.geography === "custom" && inf.geographyCustom) {
      inferredPatch.geographyCustom = inf.geographyCustom
    }
  }
  if (inf.competitorMentioned && !existing.competitorWatch) {
    inferredPatch.competitorWatch = inf.competitorMentioned
  }

  let merged = existing
  if (Object.keys(inferredPatch).length > 0) {
    merged = mergeIntakeAnswers(existing, inferredPatch as IntakeAnswers)
    await db.idea.update({
      where: { id: idea.id },
      data: { intakeAnswers: merged as object },
    }).catch(() => null)
  }

  return NextResponse.json({
    ideaRecap: analysis.ideaRecap,
    inferred: analysis.inferred,
    mustAsk: analysis.mustAsk,
    niceToHave: analysis.niceToHave,
    appliedPatch: inferredPatch,
    intakeAnswers: merged,
  })
}
