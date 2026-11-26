/**
 * /app/ideas/[id]/build — Phase 2 of the idea-to-project flow
 * ───────────────────────────────────────────────────────────────────────────
 * Server page that loads the validated Idea, builds smart-default Phase-2
 * fields from the validation context, and renders the build form.
 *
 * Auth + workspace + ownership all checked here so the client component
 * only renders when the founder is allowed to promote.
 */

import { redirect, notFound } from "next/navigation"
import { Metadata } from "next"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { buildValidationContext } from "@/lib/idea-validation/promotion-context"
import { buildDefaults } from "@/lib/idea-validation/build-defaults"
import { getTierSectionKeys } from "@/lib/idea-validation/sections/registry"
import BuildClient from "./build-client"
import type { IntakeFacts } from "@/lib/project-brief/form"
import { BUILD_UNLOCK_RATIO } from "@/lib/idea-validation/build-unlock"


export const metadata: Metadata = {
  title: "Build this idea | Plan My SaaS",
}

export default async function BuildPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const payload = await getSessionPayload()
  if (!payload?.sub) redirect(`/login?redirect=/app/ideas/${id}/build`)

  const activeWorkspaceId = await getActiveWorkspaceId()
  if (!activeWorkspaceId) redirect("/app/ideas")

  const idea = await db.idea.findUnique({
    where: { id },
    select: {
      id:             true,
      kind:           true,
      workspaceId:    true,
      rawInput:       true,
      title:          true,
      verdict:        true,
      verdictScore:   true,
      verdictBlurb:   true,
      intakeAnswers:  true,
      promotedAt:     true,
      projectId:      true,
      sections: {
        where:  { status: "complete" },
        select: { sectionKey: true, status: true, content: true },
      },
    },
  })

  if (!idea) notFound()
  if (idea.workspaceId !== activeWorkspaceId) notFound()

  // If already promoted, jump straight to the project. Idempotent UX —
  // a second click on "Build" from the report just opens the project.
  if (idea.promotedAt && idea.projectId) {
    redirect(`/app/projects/${idea.projectId}`)
  }

  // ── Build-unlock gate (mirrors the API) ─────────────────────────────────
  // Build unlocks once HALF the report is done — the founder can start
  // building the moment there's enough signal, without waiting for every
  // section or a final verdict. This is deliberate: buildValidationContext()
  // only reads COMPLETED sections (missing ones are skipped, never faked), so
  // a partial promote still feeds real evidence into the plan — nothing is
  // invented. The verdict is NOT a hard gate anymore; the founder decides
  // whether the idea is worth building (at 50% the verdict often isn't
  // computed yet).
  const isUpgradeKind = idea.kind === "upgrade"
  const expectedTier  = isUpgradeKind ? "upgrade-quick" : "full"
  const expectedKeys  = getTierSectionKeys(expectedTier)
  const completedKeys = new Set(idea.sections.map((s) => s.sectionKey))
  const completedExpected = expectedKeys.filter((k) => completedKeys.has(k)).length
  const unlockAt = Math.max(1, Math.ceil(expectedKeys.length * BUILD_UNLOCK_RATIO))

  if (completedExpected < unlockAt) {
    redirect(`/app/ideas/${id}?need=more-validation`)
  }

  // Tier label for the snapshot — upgrade idea uses its own context shape
  // (see promotion-context.ts) so we keep "full" for greenfield. Generators
  // tolerate either; tier just labels the snapshot.
  const tier: "quick" | "full" = isUpgradeKind ? "quick" : "full"
  const ctx  = buildValidationContext(idea, tier)
  const defaults = buildDefaults(ctx, idea.rawInput, idea.title)

  // Project setup starts from what the validation knows (lib/project-brief).
  // Only the plain facts cross to the client, not the whole context.
  const intake = (idea.intakeAnswers && typeof idea.intakeAnswers === "object" ? idea.intakeAnswers : null) as IntakeFacts | null
  const seed = {
    ctx: {
      summary:     ctx.summary,
      personas:    (ctx.personas ?? []).map(p => ({ name: p.name, role: p.role })),
      wtpOptimal:  ctx.wtpOptimal,
      experiments: (ctx.experiments ?? []).map(e => ({ name: e.name, successMetric: e.successMetric })),
    },
    intake: intake ? {
      targetUser:      intake.targetUser,
      geography:       intake.geography,
      geographyCustom: intake.geographyCustom,
      budget:          intake.budget,
      timeline:        intake.timeline,
    } : null,
  }

  return (
    <BuildClient
      ideaId={id}
      tier={tier}
      defaults={defaults}
      seed={JSON.parse(JSON.stringify(seed))}
    />
  )
}
