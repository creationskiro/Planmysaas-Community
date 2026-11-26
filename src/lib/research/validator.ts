/**
 * Research Quality Control — Deterministic Validator + Auto-Corrector
 *
 * Layer 2 of the research pipeline.
 * Runs AFTER generation, BEFORE saving to DB.
 * Checks hard rules, structural rules, and business logic.
 * Auto-corrects what can be fixed. Flags what cannot.
 */

// ── Hard-coded classification overrides ──
const FORCE_SUBSTITUTE = [
  "chatgpt", "chat gpt", "openai", "claude", "gemini", "bard",
  "perplexity", "copilot", "github copilot", "jasper ai", "jasper",
  "writesonic", "copy.ai", "rytr", "grammarly", "quillbot",
  "notion ai", "bing chat", "bing ai", "meta ai",
]

const FORCE_MANUAL = [
  "spreadsheet", "spreadsheets", "excel", "google sheets",
  "manual review", "manual process", "manual testing",
  "slack review", "slack feedback", "slack",
  "email chain", "email chains", "email thread",
  "post-send learning", "gut feeling", "intuition",
  "trial and error", "a/b testing manually", "manual a/b",
  "word of mouth", "asking colleagues",
]

// ── Types ──
export interface ValidationIssue {
  severity: "critical" | "warning" | "info"
  rule: string
  message: string
  field?: string
  autoFixed?: boolean
}

export interface ValidationResult {
  passed: boolean
  hardRulesPassed: boolean
  qualityScore: number
  issues: ValidationIssue[]
  corrections: number
}

// ── Main Validator ──
export function validateResearch(parsed: any): ValidationResult {
  const issues: ValidationIssue[] = []
  let corrections = 0

  // ═══ HARD RULES — violations are critical ═══

  // 1. Competitor category enforcement
  if (parsed.competitors?.length) {
    for (const comp of parsed.competitors) {
      const name = (comp.name ?? "").toLowerCase().trim()

      // Force substitute for AI tools
      if (FORCE_SUBSTITUTE.some(s => name.includes(s))) {
        if (comp.category !== "substitute") {
          issues.push({
            severity: "critical",
            rule: "HARD_CATEGORY_AI_TOOL",
            message: `"${comp.name}" is a general AI tool — forced to "substitute" (was "${comp.category}")`,
            field: `competitors.${comp.name}.category`,
            autoFixed: true,
          })
          comp.category = "substitute"
          corrections++
        }
        // Cap score
        if ((comp.opportunityScore ?? 0) > 6) {
          comp.opportunityScore = 6
          issues.push({ severity: "warning", rule: "SCORE_CAP_AI", message: `Score capped at 6 for substitute tool "${comp.name}"`, autoFixed: true })
          corrections++
        }
        comp.confidence = comp.confidence === "high" ? "medium" : (comp.confidence ?? "medium")
      }

      // Force manual-alternative
      if (FORCE_MANUAL.some(s => name.includes(s))) {
        if (comp.category !== "manual-alternative") {
          issues.push({
            severity: "critical",
            rule: "HARD_CATEGORY_MANUAL",
            message: `"${comp.name}" is a manual workflow — forced to "manual-alternative" (was "${comp.category}")`,
            field: `competitors.${comp.name}.category`,
            autoFixed: true,
          })
          comp.category = "manual-alternative"
          corrections++
        }
        if ((comp.opportunityScore ?? 0) > 5) {
          comp.opportunityScore = 5
          corrections++
        }
      }

      // Normalize "indirect" → "substitute"
      if (comp.category === "indirect") {
        comp.category = "substitute"
        corrections++
      }

      // Score-confidence consistency
      if (comp.confidence === "limited" && (comp.opportunityScore ?? 0) > 6) {
        issues.push({
          severity: "warning",
          rule: "SCORE_CONFIDENCE_MISMATCH",
          message: `"${comp.name}" has limited confidence but score ${comp.opportunityScore} — capped at 6`,
          autoFixed: true,
        })
        comp.opportunityScore = 6
        corrections++
      }
    }
  }

  // 2. Required competitor mix
  const categories = (parsed.competitors ?? []).map((c: any) => c.category)
  const hasSubstitute = categories.includes("substitute")
  const hasManual = categories.includes("manual-alternative")

  if (!hasSubstitute) {
    issues.push({
      severity: "warning",
      rule: "MISSING_SUBSTITUTE",
      message: "No substitute tool in competitor list. Research should include at least 1 (e.g. ChatGPT, generic AI).",
    })
  }
  if (!hasManual) {
    issues.push({
      severity: "warning",
      rule: "MISSING_MANUAL",
      message: "No manual alternative in competitor list. Research should include at least 1 (e.g. spreadsheets, manual review).",
    })
  }

  // 3. Competitor count bounds
  const compCount = (parsed.competitors ?? []).length
  if (compCount < 3) {
    issues.push({ severity: "warning", rule: "TOO_FEW_COMPETITORS", message: `Only ${compCount} competitors — expected 5-8.` })
  }
  if (compCount > 12) {
    issues.push({ severity: "warning", rule: "TOO_MANY_COMPETITORS", message: `${compCount} competitors — trim to 5-8 most relevant.` })
  }

  // ═══ STRUCTURAL RULES — sections must exist ═══

  if (!parsed.researchSummary) {
    issues.push({ severity: "critical", rule: "MISSING_SUMMARY", message: "Research summary section is missing." })
  }
  if (!parsed.problemClusters?.length) {
    issues.push({ severity: "warning", rule: "MISSING_PROBLEMS", message: "No problem clusters generated." })
  }
  if (!parsed.marketGaps?.length) {
    issues.push({ severity: "warning", rule: "MISSING_GAPS", message: "No market gaps generated." })
  }
  if (!parsed.strategicInsights?.length) {
    issues.push({ severity: "warning", rule: "MISSING_INSIGHTS", message: "No strategic insights generated." })
  }
  if (!parsed.suggestedFeatures?.length) {
    issues.push({ severity: "warning", rule: "MISSING_FEATURES", message: "No feature suggestions generated." })
  }
  if (!parsed.productDirection) {
    issues.push({ severity: "warning", rule: "MISSING_DIRECTION", message: "Product direction section is missing." })
  }
  if (!parsed.finalTakeaway) {
    issues.push({ severity: "warning", rule: "MISSING_TAKEAWAY", message: "Final takeaway section is missing." })
  }

  // ═══ BUSINESS LOGIC RULES ═══

  // Problem clusters should have explanations, not just examples
  for (const cluster of parsed.problemClusters ?? []) {
    if (!cluster.explanation && !cluster.commercialImplication) {
      issues.push({
        severity: "info",
        rule: "SHALLOW_PROBLEM",
        message: `Problem "${cluster.theme}" lacks explanation or commercial implication.`,
      })
    }
  }

  // Insights should have suggested actions
  for (const insight of parsed.strategicInsights ?? []) {
    if (!insight.suggestedAction) {
      issues.push({
        severity: "info",
        rule: "INSIGHT_NO_ACTION",
        message: `Insight "${insight.title}" has no suggested action.`,
      })
    }
  }

  // Features should have phase and priority
  for (const feat of parsed.suggestedFeatures ?? []) {
    if (!feat.priority || !feat.phase) {
      issues.push({
        severity: "info",
        rule: "FEATURE_NO_PHASE",
        message: `Feature "${feat.name}" is missing priority or phase.`,
      })
    }
  }

  // ═══ QUALITY SCORE ═══
  let score = 100
  for (const issue of issues) {
    if (issue.severity === "critical" && !issue.autoFixed) score -= 20
    else if (issue.severity === "critical" && issue.autoFixed) score -= 5 // fixed, minor penalty
    else if (issue.severity === "warning") score -= 5
    else if (issue.severity === "info") score -= 2
  }
  score = Math.max(0, Math.min(100, score))

  const hardRulesPassed = issues.filter(i => i.severity === "critical" && !i.autoFixed).length === 0

  return {
    passed: hardRulesPassed && score >= 50,
    hardRulesPassed,
    qualityScore: score,
    issues,
    corrections,
  }
}

// ── Exported for reuse across research pages ──
export { FORCE_SUBSTITUTE, FORCE_MANUAL }
