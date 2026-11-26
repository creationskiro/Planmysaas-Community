// Re-render one screen in the run's chosen direction.
//
// Runs inline rather than in `after()`: it is a single image, the caller wants
// to see the result, and a per-screen retry that silently succeeds somewhere in
// the background is worse than one that takes forty seconds and answers.

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { readVisuals } from "@/lib/frontend-visuals/store"
import { renderSingleScreen } from "@/lib/frontend-visuals/worker"
import { startRun } from "@/lib/ai/usage-context"
import { billRunQuietly } from "@/lib/credits/ledger"
import { balanceGateOr402 } from "@/lib/credits/http"

export const maxDuration = 120

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canRunAI) {
    return NextResponse.json({ error: "Your role does not permit running AI generation actions." }, { status: 403 })
  }
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  const route = String(body?.route ?? "")
  if (!route) return NextResponse.json({ error: "Which screen?" }, { status: 400 })

  const version = await db.frontendBlueprintVersion.findFirst({
    where: { projectId: project.id, status: "complete" },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  })
  if (!version) return NextResponse.json({ error: "No blueprint to render." }, { status: 409 })

  // Metered credits: no balance, no AI work (a no-op on fixed credits).
  const outOfCredits = await balanceGateOr402(project.workspaceId)
  if (outOfCredits) return outOfCredits
  startRun({ action: "frontend-visuals.retry", workspaceId: project.workspaceId, userId: guard.userId, projectId: project.id })
  try {
    await renderSingleScreen({ versionId: version.id, projectId: project.id, route })
    // Metered credits: bill the re-render (a no-op on fixed credits).
    await billRunQuietly({ workspaceId: project.workspaceId, action: "frontend-visuals.retry", userId: guard.userId, projectId: project.id })
    const state = await readVisuals(version.id)
    return NextResponse.json({ ok: true, screen: state.screens.find(s => s.route === route) })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Could not re-render that screen." }, { status: 500 })
  }
}
