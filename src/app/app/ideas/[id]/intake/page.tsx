/**
 * Intake page — /app/ideas/[id]/intake
 * ───────────────────────────────────────────────────────────────────────────
 * Forks by `Idea.kind`:
 *
 *   kind="new" (greenfield)
 *     Smart intake: server-side runs the AI analyzer to detect what's
 *     already stated in the idea text, then asks ONLY the missing critical
 *     pieces. If the analyzer extracts everything, the user sees a
 *     "Validate now" CTA with no forced questions.
 *
 *   kind="upgrade" (existing-product v2 planning) — 2026-05-17 (Stage G.6)
 *     Single-page form: connect repo (GitHub OAuth or paste URL) + optional
 *     live URL + "why v2?" textarea + optional constraints. Spec:
 *     docs/idea-validation/11-UPGRADE-WORKFLOW.md §6.
 *
 * For both kinds, inferred / saved fields are persisted back to
 * `Idea.intakeAnswers` so a refresh shows the same state.
 */

import { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { IntakeClient } from "./client"
import { UpgradeIntakeClient } from "./upgrade-client"
import { analyzeIntake } from "@/lib/idea-validation/intake-analyzer"
import { meteredAction } from "@/lib/ai/usage-context"
import { mergeIntakeAnswers } from "@/lib/idea-validation/intake"
import type { IntakeAnswers, IdeaStatus } from "@/lib/idea-validation/types"

export const metadata: Metadata = { title: "Validate your idea · PlanMySaaS" }
export const dynamic = "force-dynamic"

export default async function IntakePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const payload = await getSessionPayload()
  if (!payload?.sub) redirect(`/login?redirect_url=/app/ideas/${id}/intake`)
  const userId = payload.sub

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
    select: { id: true, workspaceId: true, kind: true, rawInput: true, intakeAnswers: true, status: true },
  })

  if (!idea) notFound()

  if (
    idea.status === "quick_running" ||
    idea.status === "quick_done" ||
    idea.status === "full_running" ||
    idea.status === "full_done" ||
    idea.status === "upgrade_running" ||
    idea.status === "upgrade_done" ||
    idea.status === "promoted"
  ) {
    redirect(`/app/ideas/${id}`)
  }

  // ── Upgrade kind: skip the greenfield AI analyzer, render the
  //    single-page form. The analyzer is greenfield-specific (looks for
  //    targetUser/geography in the idea text); for upgrade ideas the
  //    user gives us a repo + a v2 goal, both of which are explicit
  //    inputs rather than inferences. ────────────────────────────────
  if (idea.kind === "upgrade") {
    return (
      <UpgradeIntakeClient
        ideaId={idea.id}
        rawInput={idea.rawInput}
        initialAnswers={(idea.intakeAnswers as Record<string, unknown>) ?? {}}
        initialStatus={idea.status as IdeaStatus}
      />
    )
  }

  // ── kind="new": existing smart-intake flow ───────────────────────
  const startingAnswers = (idea.intakeAnswers as IntakeAnswers) ?? {}

  // Run the smart analyzer server-side. Falls back to "ask all critical
  // questions" if Anthropic is down (analyzeIntake handles that internally).
  // Its own run, never charged: a charge here would bill every page load.
  const analysis = await meteredAction(
    { action: "idea-validation.intake", workspaceId: idea.workspaceId, userId, ideaId: idea.id },
    () => analyzeIntake(idea.rawInput, startingAnswers),
  )

  // Apply inferred fields back to the stored intake so a refresh shows
  // the auto-filled state + the orchestrator has the inferred context for
  // its prompts even if user skips intake entirely.
  const inferredPatch: Partial<IntakeAnswers> = {}
  const inf = analysis.inferred
  if (inf.targetUserType && !startingAnswers.targetUser) {
    inferredPatch.targetUser = {
      type: inf.targetUserType,
      ...(inf.targetUserRole ? { role: inf.targetUserRole } : {}),
      ...(inf.targetUserIndustry ? { industry: inf.targetUserIndustry } : {}),
    }
  }
  if (inf.geography && !startingAnswers.geography) {
    inferredPatch.geography = inf.geography
    if (inf.geography === "custom" && inf.geographyCustom) {
      inferredPatch.geographyCustom = inf.geographyCustom
    }
  }
  if (inf.competitorMentioned && !startingAnswers.competitorWatch) {
    inferredPatch.competitorWatch = inf.competitorMentioned
  }

  const effectiveAnswers = Object.keys(inferredPatch).length > 0
    ? mergeIntakeAnswers(startingAnswers, inferredPatch as IntakeAnswers)
    : startingAnswers

  if (Object.keys(inferredPatch).length > 0) {
    await db.idea.update({
      where: { id: idea.id },
      data: { intakeAnswers: effectiveAnswers as object },
    }).catch(() => null)
  }

  return (
    <IntakeClient
      ideaId={idea.id}
      rawInput={idea.rawInput}
      initialAnswers={effectiveAnswers}
      initialStatus={idea.status as IdeaStatus}
      ideaRecap={analysis.ideaRecap}
      mustAsk={analysis.mustAsk}
      niceToHave={analysis.niceToHave}
    />
  )
}
