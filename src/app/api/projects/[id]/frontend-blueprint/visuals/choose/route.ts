// Pick an art direction, confirm which screens to draw, and render them.
// No extra charge: the run was paid for when the probes started, and the
// choice is part of that run.
//
// `selectedRoutes` is how the founder trims the plan before anything is paid
// for in images. Absent means "everything the planner proposed" — the flow
// still works for a caller that only sends a direction.

import { NextRequest, NextResponse } from "next/server"
import { after } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { findDirection } from "@/lib/frontend-visuals/art-directions"
import { readVisuals, patchJob } from "@/lib/frontend-visuals/store"
import { renderAllScreens } from "@/lib/frontend-visuals/worker"
import { bindRun, startRun } from "@/lib/ai/usage-context"
import { balanceGateOr402 } from "@/lib/credits/http"

export const maxDuration = 60

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canRunAI) {
    return NextResponse.json({ error: "Your role does not permit running AI generation actions." }, { status: 403 })
  }
  const { project } = guard

  const body = await req.json().catch(() => ({}))
  const directionId = String(body?.directionId ?? "")
  if (!findDirection(directionId)) {
    return NextResponse.json({ error: "Pick one of the three art directions." }, { status: 400 })
  }

  const version = await db.frontendBlueprintVersion.findFirst({
    where: { projectId: project.id, status: "complete" },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  })
  if (!version) return NextResponse.json({ error: "No blueprint to render." }, { status: 409 })

  const state = await readVisuals(version.id)
  if (state.job.status === "rendering") {
    return NextResponse.json({ error: "These screens are already being rendered." }, { status: 409 })
  }
  if (!state.job.directions?.some(d => d.directionId === directionId)) {
    return NextResponse.json({ error: "That direction has not been drawn yet — wait for the samples to finish." }, { status: 409 })
  }

  // Only routes that are actually in the deck. A client sending a stale route
  // should render the rest rather than fail, but a selection that matches
  // nothing is a mistake worth naming.
  const known = new Set(state.screens.map(s => s.route.toLowerCase()))
  const requested: string[] = Array.isArray(body?.selectedRoutes)
    ? body.selectedRoutes.map((r: unknown) => String(r)).filter((r: string) => known.has(r.toLowerCase()))
    : []
  if (Array.isArray(body?.selectedRoutes) && requested.length === 0) {
    return NextResponse.json({ error: "Keep at least one screen to render." }, { status: 400 })
  }
  const selectedRoutes = requested.length ? requested : undefined

  // Metered credits: no balance, no AI work (a no-op on fixed credits).
  const outOfCredits = await balanceGateOr402(project.workspaceId)
  if (outOfCredits) return outOfCredits
  await patchJob(version.id, { status: "rendering", progress: 0, directionId, selectedRoutes, error: undefined })

  // Its own metered run: the screens' cost is this request's, not the probe's.
  startRun({ action: "frontend-visuals.render", workspaceId: project.workspaceId, userId: guard.userId, projectId: project.id })
  after(bindRun(async () => {
    await renderAllScreens({ versionId: version.id, projectId: project.id, directionId, selectedRoutes })
      .catch(e => console.error("[visuals] render crashed:", e?.message))
  }))

  return NextResponse.json({ started: true, directionId, screens: selectedRoutes?.length ?? state.screens.length })
}
