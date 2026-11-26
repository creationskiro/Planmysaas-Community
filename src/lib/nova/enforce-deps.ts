/**
 * enforceStageDeps — tiny HTTP helper for per-page generation endpoints.
 *
 * Each `/api/projects/[id]/<stage>` POST should call this BEFORE running
 * its generator. If upstream prereqs aren't complete, it returns a 422
 * NextResponse with a structured `missing[]` array — UI can render the
 * "Generate Architecture first" hint inline.
 *
 * Usage:
 *
 *   const dep = await enforceStageDeps(projectId, "frontend_blueprint")
 *   if (dep) return dep   // 422 with {error, missing, message}
 *   // ...continue with normal generation...
 */

import { NextResponse } from "next/server"
import { checkStageDependencies, prettyLabel, type GenerationStage } from "./dependencies"

export async function enforceStageDeps(
  projectId: string,
  stage:     GenerationStage,
): Promise<NextResponse | null> {
  const dep = await checkStageDependencies(projectId, stage)
  if (dep.ok) return null
  return NextResponse.json(
    {
      error:   "missing-upstream-dependencies",
      stage,
      message: dep.message ?? "Upstream stages not yet generated.",
      missing: dep.missing.map(s => ({ stage: s, label: prettyLabel(s) })),
    },
    { status: 422 },
  )
}
