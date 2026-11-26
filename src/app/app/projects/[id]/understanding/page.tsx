/**
 * /app/projects/[id]/understanding — the checkpoint for a direct project
 * ───────────────────────────────────────────────────────────────────────────
 * Research (60 credits), Analysis (30) and every blueprint stage after them
 * descend from one reading of the idea form and whatever the founder attached.
 * This is where that reading is shown, while changing it is free.
 *
 * Direct projects only. A promoted project carries a thirty-section validation
 * its founder already read and approved; asking them to confirm a second,
 * thinner reading of the same idea would be asking twice and letting the worse
 * answer win.
 */

import { notFound, redirect } from "next/navigation"
import type { Metadata } from "next"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { hasGroundingStage } from "@/lib/projects/origin"
import { understandingSchema } from "@/lib/idea-validation/understanding"
import UnderstandingReview from "@/components/understanding/understanding-review"

export const metadata: Metadata = {
  title: "What we understood · Plan My SaaS",
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

export default async function ProjectUnderstandingPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const payload = await getSessionPayload()
  if (!payload?.sub) redirect(`/login?redirect=/app/projects/${id}/understanding`)

  const workspaceId = await getActiveWorkspaceId()
  if (!workspaceId) redirect("/app/dashboard")

  const project = await db.project.findFirst({
    where:  { id, workspaceId },
    select: {
      id: true, name: true, origin: true,
      understanding: true, understandingConfirmedAt: true,
      idea: {
        select: {
          oneLineSummary: true, problemStatement: true, targetAudience: true,
          businessModel: true, keyFeatures: true, designDirection: true,
          techPrefs: true, founderRules: true,
        },
      },
    },
  })
  if (!project) notFound()
  if (!hasGroundingStage(project.origin)) {
    redirect(`/app/projects/${id}/validation`)
  }

  const i = project.idea
  const original = [
    `Project: ${project.name}`,
    i?.oneLineSummary   && `Summary: ${i.oneLineSummary}`,
    i?.problemStatement && `Problem: ${i.problemStatement}`,
    i?.targetAudience   && `Audience: ${i.targetAudience}`,
    i?.businessModel    && `Business model: ${i.businessModel}`,
    i?.designDirection  && `Design: ${i.designDirection}`,
    i?.techPrefs        && `Tech: ${i.techPrefs}`,
    i?.founderRules     && `Founder instructions: ${i.founderRules}`,
  ].filter(Boolean).join("\n")

  // Named on the page before anything runs, so the founder can see a file they
  // forgot to attach — or one they did not mean to — while it is still free.
  const attachments = await db.novaFile.findMany({
    where: {
      projectId: project.id,
      deletedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "asc" },
    take:    10,
    select:  { filename: true, sizeBytes: true },
  }).catch(() => [])

  const parsed = understandingSchema.safeParse(project.understanding)

  return (
    <UnderstandingReview
      apiPath={`/api/projects/${project.id}/understanding`}
      rawInput={original}
      initial={parsed.success ? parsed.data : null}
      initialConfirmedAt={project.understandingConfirmedAt?.toISOString() ?? null}
      nextHref={`/app/projects/${project.id}/research`}
      stakesLine={`Research, Analysis and every stage after them are built on this reading. If it's wrong here they'll all be wrong the same way.`}
      continueLabel="Continue to Research"
      attachments={attachments}
    />
  )
}
