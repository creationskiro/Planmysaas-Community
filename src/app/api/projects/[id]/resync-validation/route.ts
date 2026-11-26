/**
 * POST /api/projects/[id]/resync-validation
 * ───────────────────────────────────────────────────────────────────────────
 * "Refresh baseline from validation" — re-snapshot a Project's frozen
 * validation context from its source Idea's CURRENT completed sections.
 *
 * Why this exists: promotion snapshots the idea's validation into
 * Project.validationContextJson, and every downstream generator (architecture,
 * features, phases, build prompts) reads that snapshot — NOT the live idea. So
 * if the founder later corrects a wrong assumption in the idea's validation
 * (targeted re-run / AI edit / re-validate), the Project keeps building on the
 * stale, wrong baseline. This endpoint pushes the corrected validation into the
 * Project WITHOUT deleting + re-promoting (which loses all project-stage work).
 *
 * It does NOT regenerate the project docs — it refreshes the baseline they read
 * from and stamps `baselineUpdatedAt`, so the UI can flag "your generated docs
 * predate this baseline — regenerate them" and the founder regenerates the ones
 * they care about.
 *
 * Non-destructive: only updates JSON context + ProjectIdea.problemStatement +
 * baselineUpdatedAt. No deletes, no re-charge.
 */

import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { requireProjectCapability } from "@/lib/project-guard"
import { rateLimit } from "@/lib/security"
import { buildValidationContext, buildUpgradeContext } from "@/lib/idea-validation/promotion-context"

export const runtime = "nodejs"

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireProjectCapability(params, "canWrite")
  if (guard instanceof NextResponse) return guard
  const { project: guardProject, userId } = guard
  const projectId = guardProject.id

  const rl = await rateLimit(`project:resync:${userId}`, { limit: 10, windowMs: 60_000 })
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many refreshes — wait a minute and retry." }, { status: 429 })
  }

  // Load the project + its source idea (with current completed sections).
  const project = await db.project.findUnique({
    where: { id: guardProject.id },
    select: {
      id: true,
      fromIdea: {
        select: {
          id: true,
          kind: true,
          verdict: true,
          verdictScore: true,
          verdictBlurb: true,
          intakeAnswers: true,
          upgradeScanRunId: true,
          sections: {
            where: { status: "complete" },
            select: { sectionKey: true, status: true, content: true },
          },
        },
      },
    },
  })

  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 })
  const idea = project.fromIdea
  if (!idea) {
    return NextResponse.json(
      { error: "This project was not created from a validated idea, so there is no validation baseline to refresh." },
      { status: 400 },
    )
  }
  if (idea.sections.length === 0) {
    return NextResponse.json(
      { error: "The source idea has no completed validation sections to sync." },
      { status: 400 },
    )
  }

  // Rebuild the validation snapshot from the idea's CURRENT sections.
  const tier = idea.sections.length > 5 ? "full" : "quick"
  const validationContext = JSON.parse(JSON.stringify(buildValidationContext(idea, tier)))

  // Rebuild the upgrade context too (upgrade-kind ideas only).
  let upgradeContext: unknown = undefined
  if (idea.kind === "upgrade") {
    const [connection, currentScan] = await Promise.all([
      db.providerConnection.findFirst({
        where: { projectId, status: "active" },
        select: { provider: true, displayName: true },
        orderBy: { createdAt: "desc" },
      }),
      idea.upgradeScanRunId
        ? db.upgradeScanRun.findUnique({ where: { id: idea.upgradeScanRunId }, select: { id: true, createdAt: true } })
        : Promise.resolve(null),
    ])
    upgradeContext = JSON.parse(JSON.stringify(buildUpgradeContext(idea, {
      provider: connection?.provider,
      repo: connection?.displayName,
      scanRunId: currentScan?.id,
      lastScannedAt: currentScan?.createdAt,
    })))
  }

  const now = new Date()
  await db.project.update({
    where: { id: projectId },
    data: {
      validationContextJson: validationContext,
      ...(upgradeContext !== undefined ? { upgradeContextJson: upgradeContext as never } : {}),
      baselineUpdatedAt: now,
    },
  })

  // Keep the legacy ProjectIdea problem statement in sync (older generators
  // read it). Best-effort — never fail the refresh over the legacy table.
  await db.projectIdea.updateMany({
    where: { projectId },
    data: {
      problemStatement:
        (validationContext.primaryProblem as string | undefined) ??
        (validationContext.summary as string | undefined) ??
        undefined,
    },
  }).catch(() => null)

  revalidatePath(`/app/projects/${projectId}`)
  revalidatePath(`/app/projects/${projectId}/idea-validation`)

  return NextResponse.json({
    ok: true,
    sectionsSynced: idea.sections.length,
    baselineUpdatedAt: now.toISOString(),
    message: "Validation baseline refreshed. Regenerate any project documents that were built on the old baseline to pick up the corrections.",
  })
}
