/**
 * Server loader for Idea Strength (see idea-strength.ts for the formula).
 *
 * Nothing is stored: the score is read from the source Idea's verdict or from
 * the latest research + analysis runs each time. /featured renders through
 * ISR (5 min) and the OG image is cached, so the extra reads stay small.
 */

import { db } from "@/lib/db"
import {
  ideaStrengthFromRuns,
  ideaStrengthFromVerdict,
  type AnalysisForStrength,
  type IdeaStrength,
  type ResearchForStrength,
} from "./idea-strength"

// Same status filters as the validation page, so the number there and the
// number behind the gates cannot disagree.
const ANALYSIS_DONE = ["complete", "completed"]
const RESEARCH_DONE = ["completed", "complete", "skills_pending"]

function parseAnalysis(providerId: string | null): AnalysisForStrength | null {
  if (!providerId) return null
  try {
    const parsed = JSON.parse(providerId)
    return parsed && typeof parsed === "object" ? (parsed as AnalysisForStrength) : null
  } catch {
    return null
  }
}

function asResearch(json: unknown): ResearchForStrength | null {
  return json && typeof json === "object" ? (json as ResearchForStrength) : null
}

export async function loadIdeaStrengthMany(projectIds: string[]): Promise<Map<string, IdeaStrength | null>> {
  const out = new Map<string, IdeaStrength | null>()
  if (projectIds.length === 0) return out

  const ideas = await db.idea.findMany({
    where:  { projectId: { in: projectIds }, verdictScore: { not: null } },
    select: { projectId: true, verdictScore: true },
  })
  for (const idea of ideas) {
    if (idea.projectId) out.set(idea.projectId, ideaStrengthFromVerdict(idea.verdictScore))
  }

  const rest = projectIds.filter((id) => !out.has(id))
  if (rest.length === 0) return out

  const [analysisRuns, researchRuns] = await Promise.all([
    db.analysisRun.findMany({
      where:    { projectId: { in: rest }, status: { in: ANALYSIS_DONE } },
      orderBy:  { createdAt: "desc" },
      distinct: ["projectId"],
      select:   { projectId: true, providerId: true },
    }),
    db.researchRun.findMany({
      where:    { projectId: { in: rest }, status: { in: RESEARCH_DONE } },
      orderBy:  { createdAt: "desc" },
      distinct: ["projectId"],
      select:   { projectId: true, deepResearchJson: true },
    }),
  ])
  const analysisBy = new Map(analysisRuns.map((r) => [r.projectId, parseAnalysis(r.providerId)]))
  const researchBy = new Map(researchRuns.map((r) => [r.projectId, asResearch(r.deepResearchJson)]))

  for (const id of rest) {
    out.set(id, ideaStrengthFromRuns(analysisBy.get(id) ?? null, researchBy.get(id) ?? null))
  }
  return out
}

export async function loadIdeaStrength(projectId: string): Promise<IdeaStrength | null> {
  return (await loadIdeaStrengthMany([projectId])).get(projectId) ?? null
}
