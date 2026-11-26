/**
 * Build Confidence Score (BCS) — single 0-100 number computed across the 8
 * planning stages. Designed to be screenshot-bait: a Wordle-style number that
 * users want to share on Twitter/LinkedIn.
 *
 * The score is intentionally a pure function of the input data — no DB calls,
 * no async — so it can be:
 *   1. Computed at publish time
 *   2. Recomputed cheaply when any stage changes
 *   3. Unit-tested in isolation
 *
 * Color bands:
 *   🔴 Red    < 40  — early/incomplete
 *   🟡 Yellow 40-69 — solid foundation, gaps remain
 *   🟢 Green  70-89 — strong plan, ready to build
 *   🥇 Gold   ≥ 90  — Premium Idea (trust badge for sharing)
 *
 * Weights are intentionally biased toward MARKET signals (35%) over
 * IMPLEMENTATION signals (40%) — investors and peers reading a shared score
 * care most about whether the idea has a market, not whether the API surface
 * is well-defined.
 */

export interface BCSInput {
  // Stage 1: ProjectIdea
  idea: {
    oneLineSummary?: string | null
    problemStatement?: string | null
    targetAudience?: string | null
    businessModel?: string | null
    keyFeatures?: unknown[]   // array
    founderRules?: string | null
    successCriteria?: string | null
    completenessScore?: number  // existing 0-100 score on ProjectIdea
  } | null

  // Stage 2/3: Research + Analysis
  // We don't have direct field access since AnalysisRun stores the data
  // as a JSON blob in providerId; the publish endpoint deserializes it
  // and passes the parsed shape here.
  analysis: {
    pmfScore?: number              // 0-100 from analysis JSON
    tamSamSom?: { tam?: number; sam?: number; som?: number } | null
    swot?: { strengths?: unknown[]; weaknesses?: unknown[]; opportunities?: unknown[]; threats?: unknown[] } | null
    competitorCount?: number
    portersFiveForces?: boolean    // present?
    bmcSectionsFilled?: number     // 0-9 BMC sections
    gtmDefined?: boolean
  } | null

  // Stage 4: Architecture
  architecture: {
    nodeCount?: number       // ArchitectureVersion.nodes count
    edgeCount?: number
    serviceCount?: number    // TechnicalDesignVersion.services count
    dataModelCount?: number  // TechnicalDesignVersion.dataModels count
    apiEndpointCount?: number
  } | null

  // Stage 5: Features
  features: {
    specCount?: number
    p0SpecCount?: number     // count where priority='P0'
    avgAcceptanceCriteria?: number  // avg # of acceptance criteria per spec
  } | null

  // Stage 6: Frontend
  frontend: {
    routeCount?: number
    pageCount?: number
  } | null

  // Stage 7: Phases
  phases: {
    phaseCount?: number
    riskCount?: number             // ArchitectureDecision count or initiative risks
    initiativeCount?: number
  } | null

  // Stage 8: Build playbook
  build: {
    checklistTotalCount?: number    // ChecklistItem count
    checklistDoneCount?: number     // count where status='done'
  } | null
}

export interface BCSBreakdown {
  ideaClarity:        number  // 0-100
  marketOpportunity:  number  // 0-100
  competitionAware:   number  // 0-100
  architectureMatured: number // 0-100
  featureDefined:     number  // 0-100
  roadmapClear:       number  // 0-100
  buildReady:         number  // 0-100
}

export interface BCSResult {
  score: number               // 0-100 (rounded)
  band: "red" | "yellow" | "green" | "gold"
  breakdown: BCSBreakdown
  strengths: string[]         // top 3 (computed from highest components)
  gaps: string[]              // top 3 (computed from lowest components)
}

const WEIGHTS = {
  ideaClarity:         0.10,
  marketOpportunity:   0.25,
  competitionAware:    0.10,
  architectureMatured: 0.15,
  featureDefined:      0.15,
  roadmapClear:        0.10,
  buildReady:          0.15,
}

// ── Component scorers ───────────────────────────────────────────────────────

function scoreIdeaClarity(d: BCSInput["idea"]): number {
  if (!d) return 0
  // 7 signals × ~14pts each = ~100
  let score = 0
  if (nonEmpty(d.oneLineSummary)) score += 14
  if (nonEmpty(d.problemStatement) && (d.problemStatement!.length > 60)) score += 14
  if (nonEmpty(d.targetAudience))   score += 14
  if (nonEmpty(d.businessModel))    score += 14
  if (Array.isArray(d.keyFeatures) && d.keyFeatures.length >= 3) score += 14
  if (nonEmpty(d.founderRules))     score += 15
  if (nonEmpty(d.successCriteria))  score += 15
  return clamp(score)
}

function scoreMarketOpportunity(d: BCSInput["analysis"]): number {
  if (!d) return 0
  // Heavy weight on PMF (existing computed score) + market sizing
  let score = 0
  if (typeof d.pmfScore === "number") score += Math.round(d.pmfScore * 0.45)  // 0-45
  const t = d.tamSamSom
  if (t?.tam && t.tam > 0) score += 12
  if (t?.sam && t.sam > 0) score += 12
  if (t?.som && t.som > 0) score += 12
  if (d.bmcSectionsFilled) score += Math.round((d.bmcSectionsFilled / 9) * 12)  // 0-12 from BMC
  if (d.gtmDefined) score += 7
  return clamp(score)
}

function scoreCompetitionAware(d: BCSInput["analysis"]): number {
  if (!d) return 0
  let score = 0
  // Competitors known (capped at 6 — diminishing returns past that)
  const cc = d.competitorCount ?? 0
  score += Math.min(cc, 6) * 8  // 0-48
  // SWOT completeness
  const s = d.swot
  if (s) {
    const filled = [s.strengths, s.weaknesses, s.opportunities, s.threats]
      .filter(arr => Array.isArray(arr) && arr.length > 0).length
    score += filled * 8  // 0-32
  }
  // Porter's 5F present
  if (d.portersFiveForces) score += 20
  return clamp(score)
}

function scoreArchitectureMatured(d: BCSInput["architecture"]): number {
  if (!d) return 0
  let score = 0
  // Diagram present (nodes + edges)
  if ((d.nodeCount ?? 0) >= 5)  score += 20
  if ((d.edgeCount ?? 0) >= 4)  score += 15
  // Services defined
  if ((d.serviceCount ?? 0) >= 3) score += 15
  if ((d.serviceCount ?? 0) >= 6) score += 10
  // Data models
  if ((d.dataModelCount ?? 0) >= 4) score += 15
  if ((d.dataModelCount ?? 0) >= 8) score += 10
  // API surface
  if ((d.apiEndpointCount ?? 0) >= 6) score += 15
  return clamp(score)
}

function scoreFeatureDefined(d: BCSInput["features"]): number {
  if (!d) return 0
  let score = 0
  const total = d.specCount ?? 0
  if (total >= 5)  score += 20
  if (total >= 10) score += 10
  // P0 features = the must-haves; investors care
  const p0 = d.p0SpecCount ?? 0
  if (p0 >= 3) score += 20
  if (p0 >= 6) score += 10
  // Average acceptance criteria depth (real specs have ≥ 3)
  const avgAc = d.avgAcceptanceCriteria ?? 0
  if (avgAc >= 2) score += 15
  if (avgAc >= 4) score += 15
  if (avgAc >= 6) score += 10
  return clamp(score)
}

function scoreRoadmapClear(p: BCSInput["phases"]): number {
  if (!p) return 0
  let score = 0
  const phases = p.phaseCount ?? 0
  if (phases >= 3) score += 30
  if (phases >= 5) score += 20
  // Risk awareness
  const risks = p.riskCount ?? 0
  if (risks >= 3) score += 15
  if (risks >= 8) score += 10
  // Initiatives broken down
  const inits = p.initiativeCount ?? 0
  if (inits >= 5)  score += 15
  if (inits >= 10) score += 10
  return clamp(score)
}

function scoreBuildReady(d: BCSInput["build"]): number {
  if (!d) return 0
  const total = d.checklistTotalCount ?? 0
  const done  = d.checklistDoneCount ?? 0
  if (total === 0) return 0
  // Linear: 0 done = 0%, all done = 100%, plus a bonus for having a list at all
  const pct = (done / total) * 100
  // 20pt floor for having any checklist + 80pt scaled completion
  return clamp(20 + Math.round(pct * 0.8))
}

// ── Public API ──────────────────────────────────────────────────────────────

export function computeBCS(input: BCSInput): BCSResult {
  const breakdown: BCSBreakdown = {
    ideaClarity:        scoreIdeaClarity(input.idea),
    marketOpportunity:  scoreMarketOpportunity(input.analysis),
    competitionAware:   scoreCompetitionAware(input.analysis),
    architectureMatured: scoreArchitectureMatured(input.architecture),
    featureDefined:     scoreFeatureDefined(input.features),
    roadmapClear:       scoreRoadmapClear(input.phases),
    buildReady:         scoreBuildReady(input.build),
  }

  const weighted =
    breakdown.ideaClarity         * WEIGHTS.ideaClarity +
    breakdown.marketOpportunity   * WEIGHTS.marketOpportunity +
    breakdown.competitionAware    * WEIGHTS.competitionAware +
    breakdown.architectureMatured * WEIGHTS.architectureMatured +
    breakdown.featureDefined      * WEIGHTS.featureDefined +
    breakdown.roadmapClear        * WEIGHTS.roadmapClear +
    breakdown.buildReady          * WEIGHTS.buildReady

  const score = Math.round(weighted)

  const band: BCSResult["band"] =
    score >= 90 ? "gold"   :
    score >= 70 ? "green"  :
    score >= 40 ? "yellow" :
                  "red"

  // Derive strengths + gaps from breakdown extremes
  const components: Array<{ key: keyof BCSBreakdown; label: string; score: number }> = [
    { key: "ideaClarity",         label: "Idea clarity",            score: breakdown.ideaClarity },
    { key: "marketOpportunity",   label: "Market opportunity",      score: breakdown.marketOpportunity },
    { key: "competitionAware",    label: "Competition awareness",   score: breakdown.competitionAware },
    { key: "architectureMatured", label: "Architecture maturity",   score: breakdown.architectureMatured },
    { key: "featureDefined",      label: "Feature definition",      score: breakdown.featureDefined },
    { key: "roadmapClear",        label: "Roadmap clarity",         score: breakdown.roadmapClear },
    { key: "buildReady",          label: "Build readiness",         score: breakdown.buildReady },
  ]

  const sortedDesc = [...components].sort((a, b) => b.score - a.score)
  const sortedAsc  = [...components].sort((a, b) => a.score - b.score)

  // Strengths = top 3 with score >= 60 (don't praise mediocre)
  const strengths = sortedDesc
    .filter(c => c.score >= 60)
    .slice(0, 3)
    .map(c => c.label)

  // Gaps = bottom 3 with score < 60 (don't flag healthy ones)
  const gaps = sortedAsc
    .filter(c => c.score < 60)
    .slice(0, 3)
    .map(c => c.label)

  return { score, band, breakdown, strengths, gaps }
}

export function bandColor(band: BCSResult["band"]): string {
  switch (band) {
    case "gold":   return "#D4AF37"
    case "green":  return "#22C55E"
    case "yellow": return "#EAB308"
    case "red":    return "#EF4444"
  }
}

export function bandLabel(band: BCSResult["band"]): string {
  switch (band) {
    case "gold":   return "Complete Plan"
    case "green":  return "Strong Plan"
    case "yellow": return "Solid Foundation"
    case "red":    return "Early Stage"
  }
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function nonEmpty(s: string | null | undefined): boolean {
  return typeof s === "string" && s.trim().length > 0
}

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, n))
}
