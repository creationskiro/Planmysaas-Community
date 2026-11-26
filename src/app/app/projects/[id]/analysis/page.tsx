/**
 * /app/projects/[id]/analysis — the Analysis stage, for direct projects only
 * ───────────────────────────────────────────────────────────────────────────
 * A project built without validation has no report to lean on, so this is
 * where its evidence comes from: the founder writes the idea, then runs
 * Analysis, and /validation scores what those stages produced.
 *
 * A project promoted from a completed validation gets redirected. Its thirty
 * sections already answer these questions in more depth and were paid for
 * once; the generators behind this page refuse for the same reason, so
 * rendering it would offer a button that 409s.
 *
 * The gate is server-side: `origin` is read before anything paints, so a
 * validated project never sees this stage flash before being moved on.
 */

import { redirect, notFound } from "next/navigation"
import type { Metadata } from "next"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { hasGroundingStage } from "@/lib/projects/origin"
import AnalysisPage from "./legacy-analysis-client"

export const metadata: Metadata = {
  title: "Analysis · Plan My SaaS",
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

export default async function ProjectAnalysisPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id: projectId } = await params

  const payload = await getSessionPayload()
  if (!payload?.sub) redirect(`/login?redirect=/app/projects/${projectId}/analysis`)

  const activeWorkspaceId = await getActiveWorkspaceId()
  if (!activeWorkspaceId) redirect("/app/dashboard")

  const project = await db.project.findFirst({
    where:  { id: projectId, workspaceId: activeWorkspaceId },
    select: { id: true, origin: true },
  })
  if (!project) notFound()

  if (!hasGroundingStage(project.origin)) {
    redirect(`/app/projects/${projectId}/validation`)
  }

  return <AnalysisPage />
}
