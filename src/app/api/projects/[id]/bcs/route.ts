/**
 * GET /api/projects/[id]/bcs
 *
 * Returns the project's Plan Completeness score (internally "BCS"), its Idea
 * Strength and the public tier the two earn together. Used by the validation
 * page, which displays these numbers and does not recompute them. Plan
 * Completeness degrades gracefully: it works with whatever stages have data
 * and flags the rest as gaps. Idea Strength is null until there is a verdict.
 *
 * Auth: project ownership. Computes + persists on every call so the score
 * stays fresh as the founder iterates.
 */

import { NextRequest, NextResponse } from "next/server"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { previewBCS } from "@/lib/bcs/recompute"
import { loadIdeaStrength } from "@/lib/bcs/load-idea-strength"
import { publicTier } from "@/lib/bcs/tier"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  try {
    const [result, ideaStrength] = await Promise.all([
      previewBCS(project.id),
      loadIdeaStrength(project.id),
    ])
    return NextResponse.json({
      ...result,
      ideaStrength,
      tier: publicTier(result.score, ideaStrength?.score),
    })
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to compute Plan Completeness", detail: err instanceof Error ? err.message : "unknown" },
      { status: 500 },
    )
  }
}
