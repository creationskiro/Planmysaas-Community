/**
 * /app/projects/[id]/idea — in-project idea capture
 * ───────────────────────────────────────────────────────────────────────────
 * This is where a project built WITHOUT validation gets its grounding: the
 * founder writes the idea here, and Research and Analysis on /validation read
 * it. It is a form, not a report, so unlike the research and analysis tabs it
 * was not folded into /validation by the 2026-05-30 consolidation — there is
 * nothing on that page it duplicates.
 *
 * It exists only for `origin: "direct"`. A project promoted from a completed
 * validation already carries the founder's idea, thirty sections of work on
 * it, and a verdict; offering a blank idea form on top of that invites them to
 * overwrite the grounding every downstream generator is reading. Those land on
 * /validation instead.
 */

import { redirect, notFound } from "next/navigation"
import type { Metadata } from "next"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { hasGroundingStage } from "@/lib/projects/origin"
import IdeaCaptureClient from "./idea-capture-client"

export const metadata: Metadata = {
  title: "Idea · Plan My SaaS",
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

export default async function ProjectIdeaPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id: projectId } = await params

  const payload = await getSessionPayload()
  if (!payload?.sub) redirect(`/login?redirect=/app/projects/${projectId}/idea`)

  const activeWorkspaceId = await getActiveWorkspaceId()
  if (!activeWorkspaceId) redirect("/app/dashboard")

  const project = await db.project.findFirst({
    where:  { id: projectId, workspaceId: activeWorkspaceId },
    select: { id: true, origin: true },
  })
  if (!project) notFound()

  // Gated on the server so a validated project never paints the form for a
  // frame before deciding to leave it.
  if (!hasGroundingStage(project.origin)) {
    redirect(`/app/projects/${projectId}/validation`)
  }

  return <IdeaCaptureClient workspaceId={activeWorkspaceId} />
}
