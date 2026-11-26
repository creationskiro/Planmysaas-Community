/**
 * /app/ideas/[id]/understanding — the checkpoint before anything is generated
 * ───────────────────────────────────────────────────────────────────────────
 * Thirty sections descend from one reading of the founder's idea. This is
 * where that reading is shown to them, while changing it is free.
 */

import { notFound, redirect } from "next/navigation"
import type { Metadata } from "next"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { understandingSchema } from "@/lib/idea-validation/understanding"
import UnderstandingReview from "@/components/understanding/understanding-review"

export const metadata: Metadata = {
  title: "What we understood · Plan My SaaS",
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

export default async function UnderstandingPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const payload = await getSessionPayload()
  if (!payload?.sub) redirect(`/login?redirect=/app/ideas/${id}/understanding`)
  const userId = payload.sub

  const idea = await db.idea.findFirst({
    where: {
      id,
      deletedAt: null,
      userId,
      workspace: {
        deletedAt: null,
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
    },
    select: {
      id: true,
      rawInput: true,
      workspaceId: true,
      intakeAnswers: true,
      understanding: true,
      understandingConfirmedAt: true,
    },
  })
  if (!idea) notFound()

  // Ids live on the idea's intakeAnswers; resolve them to names so the page
  // can show what it is about to read.
  const intake = (idea.intakeAnswers ?? {}) as Record<string, unknown>
  const attachmentIds = Array.isArray(intake.attachmentIds) ? (intake.attachmentIds as string[]) : []
  const attachments = attachmentIds.length
    ? await db.novaFile.findMany({
        where: {
          id: { in: attachmentIds },
          workspaceId: idea.workspaceId,
          deletedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: { filename: true, sizeBytes: true },
      }).catch(() => [])
    : []

  const parsed = understandingSchema.safeParse(idea.understanding)

  return (
    <UnderstandingReview
      apiPath={`/api/ideas/${idea.id}/understanding`}
      rawInput={idea.rawInput}
      initial={parsed.success ? parsed.data : null}
      initialConfirmedAt={idea.understandingConfirmedAt?.toISOString() ?? null}
      nextHref={`/app/ideas/${idea.id}`}
      startOnConfirm={`/api/ideas/${idea.id}/run-v2`}
      stakesLine="The whole report is built on this reading. If it's wrong here, all thirty sections will be wrong in the same direction — so it's worth thirty seconds now."
      continueLabel="Continue to validation"
      attachments={attachments}
    />
  )
}
