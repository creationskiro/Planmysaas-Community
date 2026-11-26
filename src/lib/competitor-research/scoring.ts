/**
 * Competitor strength + position scoring (premium upgrade 2026-04-25).
 *
 * Two functions, both pure (no DB / no LLM):
 *   - scoreCompetitorStrength(signals) → 0-100
 *   - assignPositionTaxonomy(competitor, peers) → "leader" | "challenger" | "niche" | "emerging"
 *
 * Why pure: scoring runs after the LLM produces signals + the saas-cache
 * tops them up. Keeping it deterministic means the same competitor always
 * gets the same score in the same context — debuggable + testable.
 */

export interface CompetitorSignals {
  /** Year the company was founded (e.g. 2018). */
  foundedYear?:        number | null
  /** Funding stage. Drives the largest weight in the formula. */
  fundingStage?:       string | null
  /** Headcount estimate. Buckets: <10, 10-50, 50-200, 200-1000, 1000+. */
  estimatedEmployees?: number | null
  /** Monthly visitors estimate (rough). */
  estimatedTraffic?:   number | null
}

const FUNDING_WEIGHT: Record<string, number> = {
  bootstrapped: 5,   // signals scrappy execution but limited reach
  seed:         15,
  "series-a":   35,
  "series-b":   55,
  "series-c+":  75,
  public:       95,
  acquired:     85,  // exited — usually a strong product
}

/**
 * 0-100 strength score from public signals. Each signal is bounded so
 * one outlier (e.g. just-public) can't drown out the others.
 *
 * Formula:
 *   - funding stage     : 0-95 (biggest lever)
 *   - employee headcount: 0-90
 *   - traffic (log scale): 0-90
 *   - age in years      : 0-40 (more years → more proven)
 *   - average + clamp [0, 100]
 *
 * NULL signals contribute 0 — partial data still produces a score, just
 * a lower-confidence one.
 */
export function scoreCompetitorStrength(s: CompetitorSignals): number {
  const fundingPts  = FUNDING_WEIGHT[(s.fundingStage ?? "").toLowerCase()] ?? 0

  const employees   = s.estimatedEmployees ?? 0
  const employeePts =
    employees >= 1000 ? 90 :
    employees >= 200  ? 70 :
    employees >= 50   ? 50 :
    employees >= 10   ? 30 :
    employees >= 1    ? 10 : 0

  const traffic     = s.estimatedTraffic ?? 0
  // log10-bucketed: 1k → 30, 10k → 50, 100k → 70, 1M → 85, 10M → 90
  const trafficPts  =
    traffic >= 10_000_000 ? 90 :
    traffic >= 1_000_000  ? 85 :
    traffic >= 100_000    ? 70 :
    traffic >= 10_000     ? 50 :
    traffic >= 1_000      ? 30 : 0

  const thisYear    = new Date().getFullYear()
  const age         = s.foundedYear && s.foundedYear > 1990 ? thisYear - s.foundedYear : 0
  const agePts      =
    age >= 20 ? 40 :
    age >= 10 ? 30 :
    age >= 5  ? 20 :
    age >= 2  ? 10 : 0

  const raw = (fundingPts + employeePts + trafficPts + agePts) / 4
  return clamp(Math.round(raw), 0, 100)
}

// ─── Position taxonomy ────────────────────────────────────────────────

export type CompetitorPosition = "leader" | "challenger" | "niche" | "emerging"

interface PositionInput {
  /** Strength score 0-100 (from scoreCompetitorStrength). */
  strength:   number
  /** Years since founding (or 0 if unknown). */
  ageYears:   number
}

/**
 * Map a competitor onto the strategic 2x2:
 *
 *               STRENGTH
 *         low  ←──────────→  high
 *      ┌──────────────────────────┐
 *  old │  Niche       │  Leader   │   ↑
 *      │              │           │   age
 *      ├──────────────┼───────────┤
 *  new │  Emerging    │ Challenger│   ↓
 *      └──────────────────────────┘
 *
 * Thresholds picked so a small bootstrapped startup defaults to "Emerging",
 * a mid-stage well-funded company is "Challenger", an old + funded one
 * is "Leader", and an old + small one is a "Niche" player.
 */
export function assignPositionTaxonomy(input: PositionInput): CompetitorPosition {
  const strong  = input.strength >= 60
  const mature  = input.ageYears >= 5
  if ( strong &&  mature) return "leader"
  if ( strong && !mature) return "challenger"
  if (!strong &&  mature) return "niche"
  return "emerging"
}

// ─── Helpers ──────────────────────────────────────────────────────────

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n))
}

/**
 * Position color — reused by the bubble chart + cards. Centralised so
 * the legend stays in sync everywhere.
 */
export const POSITION_COLOR: Record<CompetitorPosition, string> = {
  leader:     "#FF7A00", // brand orange — top-of-mind
  challenger: "#3b82f6", // blue
  niche:      "#8b5cf6", // purple
  emerging:   "#16a34a", // green
}

export const POSITION_LABEL: Record<CompetitorPosition, string> = {
  leader:     "Leader",
  challenger: "Challenger",
  niche:      "Niche player",
  emerging:   "Emerging",
}
