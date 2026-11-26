// ────────────────────────────────────────────────────────────────────────────
// UI visuals for a frontend blueprint.
//
//   GET   read the run's state and its screens (the UI polls this)
//   POST  start a run: charge, then render the three art-direction probes
//
// The work happens in `after()`, the same shape the tutorial worker uses: a run
// is twenty image calls and will not finish inside a request. The response
// returns as soon as the job row says "directions", and the client polls GET.
// ────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server"
import { after } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { imageGenerationConfigured } from "@/lib/ai/image"
import { storage } from "@/lib/storage"
import { directionsFor } from "@/lib/frontend-visuals/art-directions"
import { storedLook } from "@/lib/frontend-visuals/look"
import { readVisuals, patchJob } from "@/lib/frontend-visuals/store"
import { probeDirections } from "@/lib/frontend-visuals/worker"
import { bindRun, startRun } from "@/lib/ai/usage-context"

export const maxDuration = 60

async function latestBlueprint(projectId: string) {
  return db.frontendBlueprintVersion.findFirst({
    where: { projectId, status: "complete" },
    orderBy: { createdAt: "desc" },
    select: { id: true, versionTag: true },
  })
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const version = await latestBlueprint(project.id)
  if (!version) {
    return NextResponse.json({ ready: false, reason: "no-blueprint", directions: directionsFor(null) })
  }
  const [state, look] = await Promise.all([readVisuals(version.id), storedLook(version.id)])
  return NextResponse.json({
    ready: true,
    versionId: version.id,
    versionTag: version.versionTag,
    // Dressed in this product's brand (its design system); read-only here.
    directions: directionsFor(look),
    job: state.job,
    screens: state.screens,
  })
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  if (!guard.canRunAI) {
    return NextResponse.json({ error: "Your role does not permit running AI generation actions." }, { status: 403 })
  }
  const { project, userId } = guard as any

  const version = await latestBlueprint(project.id)
  if (!version) {
    return NextResponse.json(
      { error: "Generate the frontend blueprint first — the screens are drawn from its pages." },
      { status: 409 },
    )
  }

  // Both of these are configuration problems, not user errors, so they are
  // named plainly instead of failing halfway through a charged run.
  if (!imageGenerationConfigured()) {
    return NextResponse.json({ error: "Image generation is not configured on this server." }, { status: 503 })
  }
  if (!storage.configured()) {
    // Storage is local disk by default, so this only happens when the
    // operator set STORAGE_DRIVER=none or the R2 settings are half filled.
    return NextResponse.json(
      {
        error: "File storage is turned off, so rendered screens cannot be kept. Remove STORAGE_DRIVER=none (files then go to STORAGE_DIR) or finish the R2_* settings, then restart.",
      },
      { status: 503 },
    )
  }

  const state = await readVisuals(version.id)
  if (state.job.status === "directions" || state.job.status === "rendering") {
    return NextResponse.json({ error: "A visuals run is already in progress for this blueprint." }, { status: 409 })
  }

  const block = await preflightOr402({ workspaceId: project.workspaceId, action: "frontend-visuals", projectId: project.id })
  if (block) return block

  // One metered run: this request's model calls and its charge share an id.
  startRun({ action: "frontend-visuals", workspaceId: project.workspaceId, userId, projectId: project.id })

  // Charged upfront because the work outlives the request; the worker refunds
  // if the run fails before producing anything.
  await chargeAndReturn({ workspaceId: project.workspaceId, action: "frontend-visuals", projectId: project.id, userId })

  await patchJob(version.id, { status: "directions", progress: 0, error: undefined, directions: undefined })

  after(bindRun(async () => {
    await probeDirections({
      versionId: version.id,
      projectId: project.id,
      workspaceId: project.workspaceId,
      userId,
    }).catch(e => console.error("[visuals] probe crashed:", e?.message))
  }))

  return NextResponse.json({ started: true, versionId: version.id })
}
