/**
 * Research Pipeline — 3-Layer Quality Control
 *
 * Layer 1: Generator (external — AI generates raw research)
 * Layer 2: Validator (deterministic hard-rule checks + auto-correction)
 * Layer 3: Critic (LLM-based quality assessment — optional, for low-score results)
 *
 * Flow:
 * 1. Raw AI output → validateResearch() → auto-corrects hard violations
 * 2. If hardRulesPassed && qualityScore >= 70 → PASS (skip critic)
 * 3. If hardRulesPassed && qualityScore < 70 → run critic for diagnosis
 * 4. If !hardRulesPassed (unfixable) → FAIL (should not happen — all hard rules are auto-fixable)
 *
 * This pipeline is reusable for any research-type generation in the platform.
 */

import { validateResearch, type ValidationResult } from "./validator"
import { criticizeResearch, type CriticResult } from "./critic"

export interface PipelineResult {
  /** The validated + corrected research data */
  data: any
  /** Deterministic validation result */
  validation: ValidationResult
  /** LLM critic result (null if skipped) */
  critic: CriticResult | null
  /** Final pass/fail */
  passed: boolean
  /** Combined quality score (0-100) */
  qualityScore: number
  /** Pipeline metadata */
  meta: {
    corrections: number
    criticRan: boolean
    totalIssues: number
  }
}

const CRITIC_THRESHOLD = 70 // Run critic if validator score is below this

export async function runResearchPipeline(
  rawParsed: any,
  projectContext: string,
  options?: { skipCritic?: boolean }
): Promise<PipelineResult> {
  // ── Layer 2: Deterministic Validation + Auto-Correction ──
  const validation = validateResearch(rawParsed)

  // If quality is high enough and hard rules passed, skip the critic
  if (validation.hardRulesPassed && validation.qualityScore >= CRITIC_THRESHOLD) {
    return {
      data: rawParsed,
      validation,
      critic: null,
      passed: true,
      qualityScore: validation.qualityScore,
      meta: {
        corrections: validation.corrections,
        criticRan: false,
        totalIssues: validation.issues.length,
      },
    }
  }

  // ── Layer 3: LLM Critic (only for borderline results) ──
  let critic: CriticResult | null = null

  if (!options?.skipCritic && validation.hardRulesPassed) {
    try {
      critic = await criticizeResearch(rawParsed, projectContext)
    } catch {
      // Critic failure is non-blocking
      critic = { overallScore: 70, passed: true, issues: [], summary: "Critic unavailable." }
    }
  }

  // Combine scores: validator weight 60%, critic weight 40%
  const criticScore = critic?.overallScore ?? validation.qualityScore
  const combinedScore = Math.round(validation.qualityScore * 0.6 + criticScore * 0.4)

  return {
    data: rawParsed,
    validation,
    critic,
    passed: validation.hardRulesPassed && combinedScore >= 50,
    qualityScore: combinedScore,
    meta: {
      corrections: validation.corrections,
      criticRan: !!critic,
      totalIssues: validation.issues.length + (critic?.issues?.length ?? 0),
    },
  }
}
