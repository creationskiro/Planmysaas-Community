/**
 * Idea → Project shape adapter (Phase I, 2026-05-19)
 * ───────────────────────────────────────────────────────────────────────────
 * When a validated Idea is promoted to a Project, the Project pages
 * (research, analysis, idea-validation) need pre-populated data shaped the
 * way THEY read it — not the way IdeaSection rows store it.
 *
 * Audit finding (2026-05-18): without this adapter, a promoted project
 * lands with EMPTY Research summary, EMPTY Analysis tabs (SWOT/Porter's/BMC/
 * PMF/exec-summary), partial Competitors view. Effectively a regression
 * from what the project-level surfaces used to show under v1 autopilot.
 *
 * This adapter reads completed IdeaSection rows and returns:
 *   • deepResearchJson  — Json blob set on the freshly-created ResearchRun
 *   • competitors[]     — rows for the project's Competitor table
 *   • clusters[]        — rows for ProblemCluster (pain groupings)
 *   • gaps[]            — rows for FeatureGap (whitespace + opportunities)
 *   • insights[]        — rows for ResearchInsight (headline takeaways)
 *
 * Called from /api/ideas/[id]/promote inside the project-creation transaction
 * so a partial failure rolls back the whole promotion (no half-populated
 * project state).
 *
 * Quality vs completeness: every field is best-effort. If a section is
 * missing/failed, the corresponding output slice is omitted gracefully —
 * no throws, no empty-shell rows. Downstream readers tolerate missing
 * fields. (This mirrors the same tolerance philosophy as promotion-context.ts.)
 */

import { db } from "@/lib/db"

// ── Output shape ────────────────────────────────────────────────────────

export interface AdaptedResearchData {
  /** Json blob to set on `ResearchRun.deepResearchJson`. */
  deepResearchJson: Record<string, unknown>
  /** Rows for the project's Competitor table. */
  competitors: AdaptedCompetitor[]
  /** Rows for ProblemCluster. */
  clusters: AdaptedCluster[]
  /** Rows for FeatureGap. */
  gaps: AdaptedGap[]
  /** Rows for ResearchInsight. */
  insights: AdaptedInsight[]
  /** Rows for SuggestedFeature (derived from whitespace / opportunity scoring). */
  suggestedFeatures: AdaptedSuggestedFeature[]
}

export interface AdaptedCompetitor {
  name:               string
  url:                string | null
  description:        string | null
  strengths:          string[]
  weaknesses:         string[]
  opportunityScore:   number | null
  strength:           number | null
  position:           "leader" | "challenger" | "niche" | "emerging" | null
  tier:               "direct" | "adjacent" | "substitute" | "manual" | null
  foundedYear:        number | null
  fundingStage:       string | null
  estimatedEmployees: number | null
  estimatedTraffic:   number | null
}

export interface AdaptedCluster {
  theme:     string
  frequency: number
  severity:  "low" | "medium" | "high" | "critical" | null
  examples:  string[]
}

export interface AdaptedGap {
  feature:        string
  rationale:      string | null
  marketSize:     string | null
  difficulty:     string | null
}

export interface AdaptedInsight {
  /** Bucket — "market" | "competitive" | "demand" | "pricing" | "risk" | "general". */
  category:  string
  insight:   string
  /** Source section key — surfaces as `reasoning` on the Prisma row so the
   *  founder can audit which section the insight came from. */
  reasoning: string
}

export interface AdaptedSuggestedFeature {
  /** Maps to ResearchRun.suggestedFeatures[].name. */
  name:       string
  rationale:  string
  priority:   "critical" | "high" | "medium" | "low"
}

// ── Entrypoint ──────────────────────────────────────────────────────────

/**
 * Read the idea's completed sections and produce shapes the project pages
 * consume. Skip sections that are still pending/failed — produces partial
 * but never throws.
 */
export async function mapIdeaSectionsToProjectData(
  ideaId: string,
): Promise<AdaptedResearchData> {
  const rows = await db.ideaSection.findMany({
    where:  { ideaId, status: "complete" },
    select: { sectionKey: true, content: true },
  })
  return adaptSectionContent(rows)
}

/**
 * The transform itself, without the database — completed sections in,
 * project shapes out. Separate so it can be tested without touching any
 * database (this machine's DATABASE_URL is production).
 */
export function adaptSectionContent(
  rows: Array<{ sectionKey: string; content: unknown }>,
): AdaptedResearchData {
  // Build a content map keyed by sectionKey for fast lookups.
  const content = new Map<string, unknown>()
  for (const r of rows) {
    if (r.content !== null && r.content !== undefined) {
      content.set(r.sectionKey, r.content)
    }
  }

  // Each step is independent + tolerant — failing to read one section
  // doesn't abort the others.
  return {
    deepResearchJson:  buildDeepResearchJson(content),
    competitors:       extractCompetitors(content),
    clusters:          extractClusters(content),
    gaps:              extractGaps(content),
    insights:          extractInsights(content),
    suggestedFeatures: extractSuggestedFeatures(content),
  }
}

// ── Builders for each output slice ──────────────────────────────────────

function buildDeepResearchJson(content: Map<string, unknown>): Record<string, unknown> {
  const research = asObject(content.get("research-synthesis"))
  const swot     = asObject(content.get("swot"))
  const porters  = asObject(content.get("porters-five-forces"))
  const bmc      = asObject(content.get("business-model-canvas"))
  const pmf      = asObject(content.get("pmf-score"))
  const exec     = asObject(content.get("executive-summary"))
  const comp     = asObject(content.get("competitive-landscape"))

  // researchSummary block — the Project's Research page reads this directly
  // (deepResearchJson.researchSummary.{strongestOpportunity, recommendedWedge, ...}).
  // We pull from research-synthesis section first; fall back to verdict-blurb-style
  // hints if research-synthesis didn't run.
  const researchSummary = {
    marketType:           research?.marketType ?? "competitive",
    confidence:           research?.confidence ?? "medium",
    strongestOpportunity: research?.strongestOpportunity ?? "",
    recommendedWedge:     research?.recommendedWedge ?? "",
    primaryBuyer:         research?.primaryBuyer ?? "",
    keyRecommendation:    research?.keyRecommendation ?? "",
    productDirection:     research?.productDirection ?? "",
    finalTakeaway:        research?.finalTakeaway ?? "",
    strategicRecommendations: asArray(research?.strategicRecommendations),
    marketTags:           asArray(research?.marketTags),
  }

  // competitorPatterns — pulls from competitive-landscape.marketPatterns. The
  // analysis API reads `deep.competitorPatterns` to add narrative context.
  const competitorPatterns = asArray(comp?.marketPatterns)
    .map((p) => {
      const pObj = asObject(p)
      const pattern = typeof pObj?.pattern === "string" ? pObj.pattern : ""
      const impl    = typeof pObj?.implication === "string" ? pObj.implication : ""
      return pattern && impl ? `${pattern}: ${impl}` : (pattern || impl)
    })
    .filter(Boolean)

  return {
    // Headline synthesis surfaces (research page reads these)
    researchSummary,
    competitorPatterns,
    headlineInsight:      typeof comp?.headlineInsight === "string" ? comp.headlineInsight : "",

    // Analysis-page-friendly blocks — packaged here so the analysis generator
    // can lift them directly into its output instead of regenerating. Each
    // is the FULL content of the corresponding section — analysis API can
    // pick what it needs.
    swot:                 swot,
    portersFiveForces:    porters,
    businessModelCanvas:  bmc,
    pmfScore:             pmf,
    executiveSummary:     exec,

    // Provenance — so downstream consumers can audit which sections fed which
    // fields and detect missing data quickly.
    sourcedFrom: {
      researchSynthesis:    !!research,
      swot:                 !!swot,
      portersFiveForces:    !!porters,
      businessModelCanvas:  !!bmc,
      pmfScore:             !!pmf,
      executiveSummary:     !!exec,
      competitiveLandscape: !!comp,
    },
  }
}

function extractCompetitors(content: Map<string, unknown>): AdaptedCompetitor[] {
  const comp = asObject(content.get("competitive-landscape"))
  const list = asArray(comp?.competitors)

  return list.flatMap((raw) => {
    const c = asObject(raw)
    if (!c) return []
    const name = typeof c.name === "string" ? c.name.trim() : ""
    if (!name) return []

    // Tier mapping — IdeaSection uses "direct"|"adjacent"|"substitute"|"manual",
    // Competitor table uses the same set; pass through.
    const tier = isOneOf(c.tier, ["direct", "adjacent", "substitute", "manual"] as const) ? c.tier : null

    // Strength + position — Phase H.6 added opportunityScore to the schema,
    // but strength + position aren't in the idea-section schema (they're
    // computed by the projects' competitor-research scoring on its own).
    // We pass them through as null so the project's research can fill them
    // later from real signals.
    const opportunityScore = typeof c.opportunityScore === "number" ? c.opportunityScore : null

    // Employees + traffic — schema stores employees as STRING ("10-50") and
    // traffic as an object {monthly, source}. Adapt to Competitor table shapes.
    const employees = parseEmployees(typeof c.estimatedEmployees === "string" ? c.estimatedEmployees : null)
    const trafficObj = asObject(c.estimatedTraffic)
    const traffic = trafficObj && typeof trafficObj.monthly === "number" ? trafficObj.monthly : null

    return [{
      name,
      url:                typeof c.url === "string" ? c.url : null,
      description:        typeof c.oneLiner === "string" ? c.oneLiner : null,
      strengths:          asStringArray(c.strengths),
      weaknesses:         asStringArray(c.weaknesses),
      opportunityScore,
      strength:           null,
      position:           null,
      tier,
      foundedYear:        typeof c.foundedYear === "number" ? c.foundedYear : null,
      fundingStage:       typeof c.fundingStage === "string" ? c.fundingStage : null,
      estimatedEmployees: employees,
      estimatedTraffic:   traffic,
    }]
  })
}

function extractClusters(content: Map<string, unknown>): AdaptedCluster[] {
  const out: AdaptedCluster[] = []

  // Primary source: competitive-landscape.keyClusters (Phase H.6 addition).
  const comp = asObject(content.get("competitive-landscape"))
  for (const raw of asArray(comp?.keyClusters)) {
    const k = asObject(raw)
    if (!k) continue
    const label = typeof k.label === "string" ? k.label.trim() : ""
    if (!label) continue
    out.push({
      theme:     label,
      frequency: asArray(k.competitors).length,
      severity:  null,
      examples:  asStringArray(k.competitors),
    })
  }

  // Secondary source: customer-personas painPoints — group all pains across
  // personas into a single cluster per pain text. Severity inherits from the
  // worst persona-level severity.
  const personas = asObject(content.get("customer-personas"))
  const painsByTheme = new Map<string, { count: number; severity: AdaptedCluster["severity"] }>()
  for (const p of asArray(personas?.personas)) {
    const pObj = asObject(p)
    for (const pain of asArray(pObj?.painPoints)) {
      const painObj = asObject(pain)
      const text = typeof painObj?.pain === "string" ? painObj.pain.trim() : ""
      if (!text) continue
      const severity = isOneOf(painObj?.severity, ["low", "medium", "high", "critical"] as const)
        ? (painObj.severity as AdaptedCluster["severity"])
        : null
      const existing = painsByTheme.get(text)
      if (existing) {
        existing.count++
        if (severity && rank(severity) > rank(existing.severity)) existing.severity = severity
      } else {
        painsByTheme.set(text, { count: 1, severity })
      }
    }
  }
  for (const [theme, info] of painsByTheme) {
    out.push({
      theme,
      frequency: info.count,
      severity:  info.severity,
      examples:  [],
    })
  }

  return out
}

function extractGaps(content: Map<string, unknown>): AdaptedGap[] {
  const comp = asObject(content.get("competitive-landscape"))
  return asArray(comp?.whitespace).flatMap((raw) => {
    const w = asObject(raw)
    if (!w) return []
    const feature = typeof w.gap === "string" ? w.gap.trim() : ""
    if (!feature) return []
    return [{
      feature,
      rationale:  typeof w.whyUnclaimed === "string" ? w.whyUnclaimed : null,
      marketSize: typeof w.sizeEstimate === "string" ? w.sizeEstimate : null,
      difficulty: null,
    }]
  })
}

function extractInsights(content: Map<string, unknown>): AdaptedInsight[] {
  const insights: AdaptedInsight[] = []

  // Each section that emits a headline insight contributes one row. Category
  // is set explicitly per section so the project's Research page can group
  // insights by theme (market / competitive / demand / pricing / risk).
  const headlineMap: Array<{ key: string; field: string; category: string }> = [
    { key: "competitive-landscape", field: "headlineInsight",  category: "competitive" },
    { key: "tam-sam-som",           field: "headlineInsight",  category: "market" },
    { key: "problem-validation",    field: "headlineFinding",  category: "problem" },
    { key: "demand-signals",        field: "narrative",        category: "demand" },
    { key: "why-now",               field: "thesis",           category: "timing" },
    { key: "research-synthesis",    field: "finalTakeaway",    category: "synthesis" },
  ]

  for (const { key, field, category } of headlineMap) {
    const section = asObject(content.get(key))
    const value = section?.[field]
    if (typeof value !== "string" || !value.trim()) continue
    insights.push({
      category,
      insight:   value.trim(),
      reasoning: `Sourced from idea-validation section "${key}"`,
    })
  }

  return insights
}

function extractSuggestedFeatures(content: Map<string, unknown>): AdaptedSuggestedFeature[] {
  // Build from research-synthesis.strategicRecommendations — those are
  // pre-prioritised actionable ideas the user could implement as features.
  const research = asObject(content.get("research-synthesis"))
  return asArray(research?.strategicRecommendations).flatMap((raw) => {
    const r = asObject(raw)
    if (!r) return []
    const title = typeof r.title === "string" ? r.title.trim() : ""
    if (!title) return []
    const priority = isOneOf(r.priority, ["critical", "high", "medium", "low"] as const)
      ? (r.priority as AdaptedSuggestedFeature["priority"])
      : "medium"
    return [{
      name:      title,
      rationale: typeof r.rationale === "string" ? r.rationale : "",
      priority,
    }]
  })
}

// ── Tiny utility helpers ────────────────────────────────────────────────

function asObject(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === "string")
}

function isOneOf<T extends readonly string[]>(
  v: unknown,
  allowed: T,
): v is T[number] {
  return typeof v === "string" && (allowed as readonly string[]).includes(v)
}

function rank(severity: AdaptedCluster["severity"]): number {
  switch (severity) {
    case "critical": return 4
    case "high":     return 3
    case "medium":   return 2
    case "low":      return 1
    default:         return 0
  }
}

/** Parse "200+", "10-50", "5,000", "1000" → integer. Range → midpoint. */
function parseEmployees(s: string | null): number | null {
  if (!s) return null
  const cleaned = s.replace(/[,\s]/g, "")
  const range = cleaned.match(/^(\d+)\s*[-–]\s*(\d+)/)
  if (range) {
    const lo = parseInt(range[1], 10)
    const hi = parseInt(range[2], 10)
    if (!isNaN(lo) && !isNaN(hi)) return Math.round((lo + hi) / 2)
  }
  const plus = cleaned.match(/^(\d+)\+/)
  if (plus) return parseInt(plus[1], 10)
  const flat = cleaned.match(/^(\d+)/)
  if (flat) return parseInt(flat[1], 10)
  return null
}
