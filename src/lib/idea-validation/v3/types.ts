/**
 * V3 Pipeline Types
 * ───────────────────────────────────────────────────────────────────────────
 * Shared types across the 6-stage per-section pipeline. Each stage takes a
 * StageContext and returns a StageResult — keeping the runner agnostic of
 * which stage is which.
 *
 * Spec: docs/idea-validation/15-V3-REBUILD-PLAN.md § Architecture
 */

import type { SectionDef, SectionGenerationContext } from "../sections/types"
import type { IntakeAnswers, UpgradeIntakeAnswers, ReportTier } from "../types"

// ── Per-section dependency strategy ─────────────────────────────────────

/**
 * V3 splits each section's dependencies into hard (block-on-fail) and soft
 * (degrade-on-fail). Default: every existing dependency is hard. Soft deps
 * are added selectively in the SECTION_DEPS_V3 map.
 */
export interface SectionDepsV3 {
  hard: readonly string[]
  soft: readonly string[]
}

// ── Stage 1: Plan ───────────────────────────────────────────────────────

export interface PlanInput {
  ideaId: string
  section: SectionDef
  rawIdea: string
  intake: IntakeAnswers
  upgradeIntake?: UpgradeIntakeAnswers
  tier: ReportTier
  /** Compressed digest of all upstream complete sections (3k-5k tokens). */
  upstreamDigest: string
}

export interface SectionPlan {
  /** 3-6 specific questions this section must answer. */
  researchQuestions: string[]
  /** Named frameworks/lenses to apply (e.g., "JTBD switch interview", "5 forces"). */
  frameworksToApply: string[]
  /** Concrete evidence the section needs (e.g., "Cleartax revenue", "3 dead competitors"). */
  evidenceNeeded: string[]
  /** What success looks like for this section in plain English. */
  successCriteria: string
}

// ── Stage 2: Research ───────────────────────────────────────────────────

export interface EvidenceItem {
  source: string                    // URL, "RDAP:domain.in", "HN:storyId", etc.
  sourceType: "web" | "hn" | "reddit" | "uspto" | "rdap" | "github" | "internal"
  quote: string                     // verbatim snippet, max 500 chars
  relevance: string                 // 1-2 sentence why this matters
  confidence: "high" | "medium" | "low"
  fetchedAt: string                 // ISO date
}

export interface EvidencePack {
  items: EvidenceItem[]
  /** Questions from the plan we could NOT find evidence for — honest gap list. */
  unansweredQuestions: string[]
  /** Tools that errored (non-fatal) — surfaced in section warnings. */
  toolErrors: string[]
}

// ── Stage 3: Draft ──────────────────────────────────────────────────────

export interface DraftInput {
  section: SectionDef
  ideaId: string
  rawIdea: string
  intake: IntakeAnswers
  upgradeIntake?: UpgradeIntakeAnswers
  tier: ReportTier
  plan: SectionPlan
  evidence: EvidencePack
  /** Full content of every upstream complete section, keyed by sectionKey. */
  upstreamFull: Record<string, unknown>
  /** Optional digest replacing upstreamFull on late sections (token budget). */
  upstreamDigest?: string
  /** Free-text founder refinement instruction for this section, if any. */
  userFeedback?: string
  /**
   * Files the founder attached to this idea. Resolved once per run by the
   * orchestrator and carried down, so thirty sections read the same documents
   * without thirty lookups and thirty fetches.
   */
  attachments?: Array<{ mimeType: string; filename: string; base64: string }>
  /**
   * Who this run is for, so its spend has an owner in the ledger.
   *
   * Without it every section lands as "unattributed": 206 of the first 207
   * recorded calls had no workspace, user or project on them, which made the
   * per-workspace cost view — the one that answers whether the business works
   * — a single row saying "(no workspace)".
   */
  meta?: { workspaceId?: string | null; userId?: string | null; ideaId?: string | null }
}

export interface DraftOutput {
  /** Parsed structured content — shape matches section's Zod schema. */
  content: unknown
  /** Raw model text (for debugging / rawText field). */
  rawText: string
  /** Any warnings emitted by the section's parser. */
  warnings: string[]
  /** Tokens spent on this draft attempt. */
  inputTokens: number
  outputTokens: number
  /** Which model produced this (for cost attribution). */
  modelUsed: string
}

// ── Stage 4: Critique ───────────────────────────────────────────────────

export interface CritiqueGap {
  /** Which rubric axis is weak. */
  axis: "specificity" | "evidence" | "honesty" | "actionability" | "completeness" | "clarity"
  /** 1-2 sentence description of the specific weakness. */
  issue: string
  /** Concrete fix — what the refine pass should change. */
  suggestedFix: string
  /** Severity 0-1 — refine should focus on highest-severity gaps first. */
  severity: number
}

export interface CritiqueOutput {
  /** Composite 0-1 score across axes. */
  qualityScore: number
  /** Per-axis breakdown. */
  axes: {
    specificity: number
    evidence: number
    honesty: number
    actionability: number
    completeness: number
    clarity: number
  }
  /** Specific gaps with fix suggestions. */
  gaps: CritiqueGap[]
  /** Recommendation. */
  decision: "ship" | "refine"
  /** Plain-English summary of biggest issue (for admin/log). */
  notes: string
}

// ── Stage 5: Refine ─────────────────────────────────────────────────────

export interface RefineInput {
  section: SectionDef
  draft: DraftOutput
  critique: CritiqueOutput
  evidence: EvidencePack
  upstreamFull: Record<string, unknown>
  rawIdea: string
  intake: IntakeAnswers
  tier: ReportTier
}

/** Refine returns the same shape as Draft. */
export type RefineOutput = DraftOutput

// ── Stage 5.5: Polish ───────────────────────────────────────────────────

export interface PolishInput {
  section: SectionDef
  content: unknown
  rawIdea: string
}

export interface ActionItem {
  /** Verb-led sentence, max ~25 words. */
  text: string
  /** Optional WHY — surfaces as tooltip in UI. */
  why?: string
}

export interface PolishOutput {
  /** One-sentence TL;DR (40-200 chars). */
  tldr: string
  /** Exactly 3 concrete actions the founder can do this week. */
  thisWeek: ActionItem[]
  /** Did the original content contain banned consultant-jargon words? */
  hadJargon: boolean
  /** Specific banned words detected (for admin/log). */
  jargonHits: string[]
  /** When hadJargon is true, this is the rewritten content (same shape as input). */
  rewrittenContent?: unknown
}

/**
 * Metadata stored alongside section content for V3 sections. Read by the UI's
 * VerdictHero, ActionChecklist, and ConfidenceBadge components.
 */
export interface V3SectionMeta {
  pipelineVersion: "v3"
  tldr: string
  thisWeek: ActionItem[]
  jargonRewritten: boolean
}

// ── Per-section run result ──────────────────────────────────────────────

export interface SectionRunResultV3 {
  sectionKey: string
  outcome: "complete" | "failed" | "blocked"
  finalContent?: unknown
  warnings: string[]
  /** Quality score after critique (and refine if it ran). */
  finalQualityScore: number | null
  /** Whether refine actually ran. */
  refined: boolean
  /** Per-stage tokens, for cost attribution + admin visibility. */
  stageMetrics: StageMetrics[]
  errorMsg?: string
}

export interface StageMetrics {
  stage: "plan" | "research" | "draft" | "critique" | "refine" | "polish" | "persist"
  durationMs: number
  inputTokens?: number
  outputTokens?: number
  modelUsed?: string
  ok: boolean
  errorMsg?: string
}

// ── Top-level orchestrator types ────────────────────────────────────────

export interface RunPipelineV3Args {
  ideaId: string
  workspaceId: string
  userId: string
  rawIdea: string
  intake: IntakeAnswers
  upgradeIntake?: UpgradeIntakeAnswers
  kind: "new" | "upgrade"
  /** When true, reset failed/blocked rows to pending before run. */
  retryFailedAndBlocked?: boolean
  /**
   * Targeted re-run: reset these already-complete sections back to pending
   * (and clear their `stale` flag) before the loop, so they regenerate with
   * the edited intake. Downstream completed sections are left untouched — the
   * affected set is curated (see sectionsAffectedBy) to already include the
   * important dependents like the verdict.
   */
  reRunSectionKeys?: string[]
  /**
   * Per-section free-text refinement instructions (sectionKey → feedback),
   * for the section-level "discuss & improve" path. Threaded into the draft
   * stage of the matching section only. Empty/absent for a plain re-run.
   */
  reRunFeedback?: Record<string, string>
  /**
   * The idea was "promoted" before this run (an in-place re-run of a promoted
   * idea). Keep it promoted at the end instead of ending on full_done — the
   * promotion link (projectId) and the project's own snapshot are unaffected.
   */
  keepPromoted?: boolean
  /**
   * The founder's own Anthropic key (decrypted, server-only). When set, every
   * model call of the run goes on it (lib/ai/own-key.ts), nothing falls back
   * to ours, and each section costs the flat own-AI step fee instead of its
   * section price.
   */
  ownAnthropicKey?: string
  /**
   * Full re-validate in place: reset EVERY already-complete section back to
   * pending so the whole report regenerates within this same Idea (no clone).
   * Distinct from reRunSectionKeys (targeted) — this tags the pass as
   * "revalidate" and produces a new "Re-validated" report version. Downstream
   * of the in-idea versioning rewrite (2026-09).
   */
  fullReValidate?: boolean
}

export interface RunPipelineV3Result {
  finalStatus: string
  totalSectionsAttempted: number
  completedSections: number
  failedSections: number
  blockedSections: number
  netCreditsCharged: number
  totalCostUsd: number
  totalDurationMs: number
  ranOutOfCredits: boolean
  perSection: SectionRunResultV3[]
}

// ── Helpers ─────────────────────────────────────────────────────────────

/**
 * Adapts V3 stage inputs into the existing SectionGenerationContext shape so
 * we can still call existing `section.buildPrompt(ctx)` and `section.parse(...)`
 * without rewriting all 30 sections. The plan + evidence are appended to the
 * prompt by the draft stage in addition to whatever section.buildPrompt returns.
 */
export function adaptToSectionContext(args: {
  draftInput: DraftInput
}): SectionGenerationContext {
  return {
    ideaId: args.draftInput.ideaId,
    rawInput: args.draftInput.rawIdea,
    intake: args.draftInput.intake,
    upgradeIntake: args.draftInput.upgradeIntake,
    upstream: args.draftInput.upstreamFull,
    prefetched: {
      // V3 puts the plan + evidence here so existing sections that read
      // ctx.prefetched continue to work, while V3-aware sections can also
      // read the structured plan + evidence directly.
      v3_plan: args.draftInput.plan,
      v3_evidence: args.draftInput.evidence,
    },
    tier: args.draftInput.tier,
  }
}
