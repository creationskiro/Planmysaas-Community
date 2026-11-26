/**
 * GET /api/projects/[id]/autopilot/preflight
 *
 * Returns the snapshot the UI needs BEFORE showing the Generate-All
 * confirmation modal:
 *   - Per-stage existence + completion state
 *   - Which stages would run (skipping existing ones)
 *   - Estimated credit cost for the run
 *   - Whether re-confirmation is required (any stage already complete)
 *
 * Cheap — single batched query through snapshotProjectStages.
 */

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { db } from "@/lib/db"
import { briefGaps } from "@/lib/project-brief/brief"
import { hasGroundingStage } from "@/lib/projects/origin"
import {
  AUTOPILOT_FULL_ORDER, snapshotProjectStages, estimateCost, prettyLabel, planAutopilotRun,
} from "@/lib/nova/dependencies"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const [snapshot, row] = await Promise.all([
    snapshotProjectStages(project.id),
    db.project.findUnique({
      where:  { id: project.id },
      select: { origin: true, targetPlatform: true, idea: { select: { targetPlatform: true, geoMarket: true, keyFeatures: true, brief: true } } },
    }),
  ])
  // Open brief decisions, and where the founder answers them: the Idea page
  // for direct projects, the Project brief for validated ones.
  const gaps = briefGaps({
    projectPlatforms: row?.targetPlatform,
    targetPlatform:   row?.idea?.targetPlatform,
    geoMarket:        row?.idea?.geoMarket,
    keyFeatures:      row?.idea?.keyFeatures,
    brief:            row?.idea?.brief,
  })
  const briefHref = `/app/projects/${project.id}/${hasGroundingStage(row?.origin) ? "idea" : "brief"}`
  const byStage  = new Map(snapshot.map(s => [s.stage, s]))

  // What WOULD run (skipping existing) vs what would re-run if user
  // overrides skip-existing. UI can offer both modes. "Skipping existing"
  // still re-runs stale stages and everything downstream of a re-run — the
  // same plan the orchestrator executes, so the estimate is what gets charged.
  const wouldRunSkipping = planAutopilotRun(snapshot, AUTOPILOT_FULL_ORDER, true).run
  const wouldRunFull     = AUTOPILOT_FULL_ORDER.slice()

  const existingCount = AUTOPILOT_FULL_ORDER.filter(s => byStage.get(s)?.isComplete).length
  const reconfirmRequired = existingCount > 0

  return NextResponse.json(
    {
      projectId: project.id,
      stages: AUTOPILOT_FULL_ORDER.map(s => {
        const st = byStage.get(s)
        return {
          stage:          s,
          label:          prettyLabel(s),
          exists:         st?.exists ?? false,
          isComplete:     st?.isComplete ?? false,
          lastUpdatedAt:  st?.lastUpdatedAt?.toISOString() ?? null,
          stale:          st?.stale ?? false,
          staleBecause:   st?.staleBecause ?? [],
        }
      }),
      summary: {
        totalStages:     AUTOPILOT_FULL_ORDER.length,
        existingCount,
        missingCount:    AUTOPILOT_FULL_ORDER.length - existingCount,
        staleCount:      AUTOPILOT_FULL_ORDER.filter(s => byStage.get(s)?.stale).length,
        reconfirmRequired,
      },
      brief: { gaps, href: briefHref },
      modes: {
        skipExisting: {
          stages:    wouldRunSkipping,
          estimatedCredits: estimateCost(wouldRunSkipping),
        },
        fullRerun: {
          stages:    wouldRunFull,
          estimatedCredits: estimateCost(wouldRunFull),
        },
      },
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  )
}
