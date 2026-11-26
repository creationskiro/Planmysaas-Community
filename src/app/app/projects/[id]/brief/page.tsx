/**
 * /app/projects/[id]/brief — the project brief
 * ───────────────────────────────────────────────────────────────────────────
 * The founder's build decisions a validation report does not answer — what it
 * ships as, the features, market and currency, languages, team, budget,
 * timeline, sign-in, integrations, brand, rules and goal (lib/project-brief).
 * Every blueprint stage reads them through the spine's PROJECT BRIEF block.
 *
 * For projects promoted from a validation: they have no Idea page (their
 * grounding is the report), so this is where these decisions are set first in
 * Project setup and changed later. Direct projects keep them on the Idea page.
 */

import { redirect, notFound } from "next/navigation"
import type { Metadata } from "next"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { hasGroundingStage } from "@/lib/projects/origin"
import BriefClient from "./brief-client"

export const metadata: Metadata = {
  title: "Project brief · Plan My SaaS",
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

export default async function ProjectBriefPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params

  const payload = await getSessionPayload()
  if (!payload?.sub) redirect(`/login?redirect=/app/projects/${projectId}/brief`)

  const activeWorkspaceId = await getActiveWorkspaceId()
  if (!activeWorkspaceId) redirect("/app/dashboard")

  const project = await db.project.findFirst({
    where:  { id: projectId, workspaceId: activeWorkspaceId },
    select: { id: true, origin: true },
  })
  if (!project) notFound()

  // Direct projects set these on their Idea page.
  if (hasGroundingStage(project.origin)) redirect(`/app/projects/${projectId}/idea`)

  return <BriefClient projectId={projectId} />
}
