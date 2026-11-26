/**
 * Idea Strength — how good the idea itself is, as opposed to Plan
 * Completeness (score.ts), which measures how much of the plan has been built.
 *
 * Two sources, in this order:
 *   1. The source Idea's validation verdict (Idea.verdictScore) when the
 *      project was promoted from a validated Idea. That is the verdict the
 *      founder already saw and paid for.
 *   2. Otherwise the average of four signals from the project's own research
 *      and analysis runs: product-market fit, business viability, risk and
 *      research quality. Both runs must exist; with only one there is no
 *      verdict, and a missing verdict never counts as a pass.
 *
 * Pure — no DB access — so the server loader and tests share one formula.
 * Pages display the result; they do not recompute it.
 */

export interface RiskRow {
  likelihood?: unknown
  impact?: unknown
}

export interface IdeaStrengthSignal {
  key: "pmf" | "viability" | "risk" | "research"
  label: string
  score: number
}

export interface IdeaStrength {
  score: number
  source: "idea-validation" | "analysis"
  /** Empty when the score comes from the source Idea's verdict. */
  signals: IdeaStrengthSignal[]
  /** Null when the score comes from the source Idea's verdict. */
  risk: { total: number; high: number; score: number } | null
}

/** likelihood × impact at or above this is shown as a "high" risk. */
export const HIGH_RISK_SEVERITY = 40

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string") {
    const n = parseFloat(v)
    if (Number.isFinite(n)) return n
  }
  return null
}

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, n))
}

/**
 * Risk score 0-100, higher = safer. 100 minus the average severity
 * (likelihood × impact, each 1-10) of the listed risks.
 *
 * The earlier formula, 100 − 20 × (count of high risks), hit zero at five high
 * risks, so a thorough analysis that listed more risks scored worse than a
 * shallow one, and seven moderate-high risks read the same as seven fatal
 * ones. Averaging severity keeps the score continuous and independent of how
 * many risks the analysis happened to list.
 */
export function riskSafety(risks: RiskRow[]): { total: number; high: number; score: number } | null {
  const severities = risks
    .map((r) => {
      const l = num(r.likelihood)
      const i = num(r.impact)
      return l === null || i === null ? null : clamp(l, 1, 10) * clamp(i, 1, 10)
    })
    .filter((s): s is number => s !== null)
  if (severities.length === 0) return null
  const mean = severities.reduce((a, b) => a + b, 0) / severities.length
  return {
    total: severities.length,
    high: severities.filter((s) => s >= HIGH_RISK_SEVERITY).length,
    score: Math.round(clamp(100 - mean)),
  }
}

export interface AnalysisForStrength {
  pmfScore?: { score?: unknown } | null
  overallScore?: unknown
  riskMatrix?: RiskRow[] | null
}

export interface ResearchForStrength {
  qualityScore?: unknown
}

export function ideaStrengthFromRuns(
  analysis: AnalysisForStrength | null,
  research: ResearchForStrength | null,
): IdeaStrength | null {
  if (!analysis || !research) return null

  const signals: IdeaStrengthSignal[] = []
  const pmf = num(analysis.pmfScore?.score)
  if (pmf !== null) signals.push({ key: "pmf", label: "Product-Market Fit", score: Math.round(clamp(pmf)) })
  const viability = num(analysis.overallScore)
  if (viability !== null) signals.push({ key: "viability", label: "Business Viability", score: Math.round(clamp(viability)) })
  const risk = riskSafety(Array.isArray(analysis.riskMatrix) ? analysis.riskMatrix : [])
  if (risk) signals.push({ key: "risk", label: "Risk Score", score: risk.score })
  const quality = num(research.qualityScore)
  if (quality !== null) signals.push({ key: "research", label: "Research Quality", score: Math.round(clamp(quality)) })

  if (signals.length === 0) return null
  return {
    score: Math.round(signals.reduce((a, s) => a + s.score, 0) / signals.length),
    source: "analysis",
    signals,
    risk,
  }
}

export function ideaStrengthFromVerdict(verdictScore: number | null | undefined): IdeaStrength | null {
  if (typeof verdictScore !== "number" || !Number.isFinite(verdictScore)) return null
  return { score: Math.round(clamp(verdictScore)), source: "idea-validation", signals: [], risk: null }
}
