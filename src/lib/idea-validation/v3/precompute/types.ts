/**
 * V3 Precompute — deterministic evidence gathering BEFORE the LLM research call.
 * ───────────────────────────────────────────────────────────────────────────
 * For sections where the right answer is partly already in a curated catalog
 * (legal rules per jurisdiction, common tech stacks per category, brand-name
 * APIs, etc.), precompute runs FIRST and feeds high-confidence evidence into
 * the section's evidence pack.
 *
 * Why: LLM hallucination on regulatory and stack questions is high. A
 * curated catalog with cited sources is deterministic, cheap, auditable.
 * The LLM still narrates + applies it to the founder's specific idea.
 *
 * Pattern: each section that benefits registers a PrecomputeFn in the
 * registry. Research stage calls it (if registered) and PREPENDS the
 * returned EvidenceItems to whatever Sonnet+web_search finds.
 */

import type { EvidenceItem } from "../types"
import type { IntakeAnswers, UpgradeIntakeAnswers, ReportTier } from "../../types"

export interface PrecomputeContext {
  rawIdea: string
  intake: IntakeAnswers
  upgradeIntake?: UpgradeIntakeAnswers
  tier: ReportTier
}

export interface PrecomputeResult {
  items: EvidenceItem[]
  /** Questions this precompute could NOT answer — falls through to LLM. */
  stillNeeded: string[]
  /** Tool/lookup errors — non-fatal, surfaced as warnings. */
  errors: string[]
}

export type PrecomputeFn = (ctx: PrecomputeContext) => Promise<PrecomputeResult>
