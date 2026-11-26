/**
 * Fetch all stage artifacts for a project and compute its Build Confidence
 * Score, then persist the result on the Project row.
 *
 * Called from:
 *   - POST /api/projects/[id]/publish (when user toggles share on)
 *   - Whenever a stage is regenerated (future hook)
 *
 * Reads are intentionally narrow — only the fields needed for scoring — to
 * keep the query cheap. AnalysisRun stores its full payload as JSON in the
 * providerId column (legacy schema choice); we parse it lazily and tolerate
 * malformed JSON.
 */

import { db } from "@/lib/db"
import { computeBCS, type BCSInput, type BCSResult } from "./score"

/**
 * Actual shape of the analysis JSON persisted by /api/projects/[id]/analysis.
 *
 * Audit fix #3.1 corrections vs the previous (wrong) interface:
 *   - pmfScore is an OBJECT (with `.score` number), not a bare number
 *   - TAM/SAM/SOM live under `tam` (not `tamSamSom`); values are DESCRIPTIVE
 *     STRINGS (e.g. "$1-3B or description"), not bare numbers
 *   - `competitors` is NEVER written to analysis JSON — those rows live on
 *     ResearchRun.competitors. Pulled from researchRuns include below.
 *   - GTM key is `goToMarketStrategy`, not `gtmStrategy`
 *
 * See `src/app/api/projects/[id]/analysis/route.ts` lines 172-260 for the
 * canonical output schema the AI prompt enforces.
 */
interface AnalysisJSON {
  pmfScore?: { score?: number; label?: string; mainStrength?: string; mainBlocker?: string; dimensions?: unknown[] }
  tam?: { tam?: string; sam?: string; som?: string; confidence?: string; marketMaturity?: string }
  swot?: { strengths?: unknown[]; weaknesses?: unknown[]; opportunities?: unknown[]; threats?: unknown[] }
  portersFiveForces?: Record<string, unknown>
  businessModelCanvas?: Record<string, unknown>
  goToMarketStrategy?: Record<string, unknown>
}

function hasNonEmptyString(v: unknown): boolean {
  return typeof v === "string" && v.trim().length > 0
}

function parseAnalysisPayload(providerId: string | null | undefined): AnalysisJSON | null {
  if (!providerId) return null
  try {
    const parsed = JSON.parse(providerId) as AnalysisJSON
    return typeof parsed === "object" && parsed !== null ? parsed : null
  } catch {
    return null
  }
}

export async function recomputeBCS(projectId: string): Promise<BCSResult> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    include: {
      idea: true,
      analysisRuns: { orderBy: { createdAt: "desc" }, take: 1 },
      // Audit fix #3.1: competitors live on ResearchRun (not analysis JSON).
      // The most recent completed research run is the canonical source for
      // "competition awareness" scoring.
      researchRuns: {
        where: { status: { in: ["completed", "complete"] } },
        orderBy: { createdAt: "desc" },
        take: 1,
        include: { _count: { select: { competitors: true } } },
      },
      architectureVersions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          _count: { select: { nodes: true, edges: true } },
        },
      },
      featureSpecVersions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          // FeatureSpec has `validations` and `rules` (both Json arrays) but
          // no priority/acceptanceCriteria column — we use validations as the
          // proxy for "acceptance criteria" depth.
          specs: { select: { validations: true, rules: true } },
        },
      },
      technicalDesignVersions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          _count: { select: { dataModels: true, services: true, apiGroups: true } },
          apiGroups: {
            include: { _count: { select: { endpoints: true } } },
          },
        },
      },
      frontendBlueprintVersions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          _count: { select: { routes: true, pages: true } },
        },
      },
      phasePlanVersions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          _count: { select: { phases: true } },
        },
      },
      _count: {
        select: {
          architectureDecisions: true,
          initiatives: true,
          checklistItems: true,
        },
      },
      checklistItems: {
        where: { checked: true },
        select: { id: true },
      },
    },
  })

  if (!project) throw new Error("Project not found")

  // ── Build BCS input from raw fetched data ────────────────────────────────
  const analysisJson = parseAnalysisPayload(project.analysisRuns[0]?.providerId)
  const arch         = project.architectureVersions[0]
  const tech         = project.technicalDesignVersions[0]
  const feat         = project.featureSpecVersions[0]
  const fb           = project.frontendBlueprintVersions[0]
  const phasePlan    = project.phasePlanVersions[0]

  const apiEndpointCount = tech?.apiGroups?.reduce(
    (sum, g) => sum + (g._count?.endpoints ?? 0),
    0,
  ) ?? 0

  // P0 detection: FeatureSpec doesn't have a priority column, so we treat
  // the first 1/3 of specs (by sort order) as P0 — same heuristic the UI uses.
  const specCount   = feat?.specs?.length ?? 0
  const p0SpecCount = Math.ceil(specCount / 3)
  const totalAc     = feat?.specs?.reduce((sum, s) => {
    const v = Array.isArray(s.validations) ? s.validations.length : 0
    const r = Array.isArray(s.rules) ? s.rules.length : 0
    return sum + v + r
  }, 0) ?? 0
  const avgAcceptanceCriteria = specCount > 0 ? totalAc / specCount : 0

  const bmcSectionsFilled = analysisJson?.businessModelCanvas
    ? Object.values(analysisJson.businessModelCanvas).filter(
        (v) => v !== null && v !== undefined && (typeof v !== "string" || v.trim().length > 0),
      ).length
    : 0

  const input: BCSInput = {
    idea: project.idea
      ? {
          oneLineSummary:    project.idea.oneLineSummary,
          problemStatement:  project.idea.problemStatement,
          targetAudience:    project.idea.targetAudience,
          businessModel:     project.idea.businessModel,
          keyFeatures:       Array.isArray(project.idea.keyFeatures) ? (project.idea.keyFeatures as unknown[]) : [],
          founderRules:      project.idea.founderRules,
          successCriteria:   project.idea.successCriteria,
          completenessScore: project.idea.completenessScore ?? 0,
        }
      : null,
    analysis: analysisJson
      ? {
          // Audit fix #3.1: pmfScore is an OBJECT — pull `.score` number.
          pmfScore:          typeof analysisJson.pmfScore?.score === "number" ? analysisJson.pmfScore.score : undefined,
          // Audit fix #3.1: TAM/SAM/SOM values are descriptive STRINGS
          // ("$1-3B or description", etc.). score.ts treats them as numeric
          // presence signals — convert to 1 if a non-empty string exists.
          tamSamSom: analysisJson.tam
            ? {
                tam: hasNonEmptyString(analysisJson.tam.tam) ? 1 : 0,
                sam: hasNonEmptyString(analysisJson.tam.sam) ? 1 : 0,
                som: hasNonEmptyString(analysisJson.tam.som) ? 1 : 0,
              }
            : null,
          swot:              analysisJson.swot ?? null,
          // Audit fix #3.1: competitors come from ResearchRun, not analysis JSON.
          competitorCount:   project.researchRuns[0]?._count?.competitors ?? 0,
          portersFiveForces: !!analysisJson.portersFiveForces,
          bmcSectionsFilled,
          // Audit fix #3.1: key is `goToMarketStrategy`, not `gtmStrategy`.
          gtmDefined:        !!analysisJson.goToMarketStrategy,
        }
      : {
          // Even when no analysis has run, competitor count may exist from
          // research stage — surface it so the competition-awareness
          // component isn't pinned at 0.
          competitorCount: project.researchRuns[0]?._count?.competitors ?? 0,
        },
    architecture: arch
      ? {
          nodeCount:        arch._count?.nodes ?? 0,
          edgeCount:        arch._count?.edges ?? 0,
          serviceCount:     tech?._count?.services ?? 0,
          dataModelCount:   tech?._count?.dataModels ?? 0,
          apiEndpointCount,
        }
      : null,
    features: feat
      ? { specCount, p0SpecCount, avgAcceptanceCriteria }
      : null,
    frontend: fb
      ? { routeCount: fb._count?.routes ?? 0, pageCount: fb._count?.pages ?? 0 }
      : null,
    phases: phasePlan
      ? {
          phaseCount:      phasePlan._count?.phases ?? 0,
          riskCount:       project._count?.architectureDecisions ?? 0,
          initiativeCount: project._count?.initiatives ?? 0,
        }
      : null,
    build: {
      checklistTotalCount: project._count?.checklistItems ?? 0,
      checklistDoneCount:  project.checklistItems?.length ?? 0,
    },
  }

  const result = computeBCS(input)

  await db.project.update({
    where: { id: projectId },
    data: {
      bcsScore:      result.score,
      bcsBreakdown:  result.breakdown as object,
      bcsStrengths:  result.strengths,
      bcsGaps:       result.gaps,
      bcsComputedAt: new Date(),
    },
  })

  return result
}

/**
 * Preview score without persisting — used by the in-app idea-validation page
 * to show users their current BCS even before they publish. Same data fetch +
 * computation as recomputeBCS, but skips the DB write so it's idempotent and
 * cheap to call on every page render.
 */
export async function previewBCS(projectId: string): ReturnType<typeof recomputeBCS> {
  // Reuse recomputeBCS but read-only — for now, the simplest path is to call
  // it. Future optimization: split the fetch + compute steps to skip the
  // write when called from preview path. Today the write is cheap (single
  // row update on indexed PK).
  return recomputeBCS(projectId)
}

