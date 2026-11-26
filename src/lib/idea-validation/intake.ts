/**
 * Intake validation + helpers
 * ───────────────────────────────────────────────────────────────────────────
 * Validates the raw textbox dump + the 5 conversational follow-up answers.
 * Sets the rules of "good enough to generate a report":
 *
 *   • rawInput length: min 40 chars (forces user to expand "uber for X"),
 *                       max 2000 chars (anything longer truncated with toast)
 *   • All 5 follow-up steps optional individually, but UI strongly nudges
 *     toward answering at least 3 (skipping all 5 drops report quality 30-40%
 *     per docs/idea-validation/03-UX-FLOWS.md).
 *
 * These rules are the single enforcement point used by:
 *   • POST /api/ideas (create)
 *   • PATCH /api/ideas/[id]/intake (per-step save)
 *   • the intake UI client (mirrored client-side for instant feedback)
 *
 * Keep this in lockstep with src/lib/idea-validation/types.ts.
 */

import { z } from "zod"
import {
  type IntakeAnswers,
  type IntakeProgress,
  INTAKE_STEP_KEYS,
  type IntakeStepKey,
} from "./types"

// ── Hard limits ──────────────────────────────────────────────────────────
//
// Enforced both at the API boundary and at the textarea component. If user
// tries to paste 10kb of text, we truncate at the upper bound and toast.

export const RAW_INPUT_MIN_CHARS = 40
// Keep in sync with RAW_INPUT_MAX in components/idea-validation/idea-hero.tsx.
// Raised 2000 → 5000 (2026-07-05) so founders can paste a genuinely detailed
// thesis (problem + audience + how-it-works + model). Still bounded so it
// doesn't bloat every section prompt.
export const RAW_INPUT_MAX_CHARS = 5000

// ── Zod schemas — server side validation ─────────────────────────────────
//
// These are what the API route trusts. The client-side mirrors them for
// instant UX feedback but never replaces server enforcement.

export const rawInputSchema = z
  .string()
  .min(RAW_INPUT_MIN_CHARS, {
    message: `Idea must be at least ${RAW_INPUT_MIN_CHARS} characters. One-liners like "Uber for X" don't carry enough context to validate.`,
  })
  .max(RAW_INPUT_MAX_CHARS, {
    message: `Idea capped at ${RAW_INPUT_MAX_CHARS} characters. Trim down to your core thesis — the report will dig into details from there.`,
  })
  .transform((s) => s.trim())

export const intakeTargetUserSchema = z.object({
  type: z.enum(["B2B", "B2C", "B2B2C"]),
  role: z.string().trim().max(120).optional(),
  industry: z.string().trim().max(120).optional(),
})

export const intakeGeographySchema = z.enum([
  "global",
  "india",
  "us",
  "eu",
  "sea",
  "latam",
  "africa",
  "custom",
])

export const intakeBudgetSchema = z.enum(["<5k", "5-25k", "25-100k", "100k+"])

export const intakeTimelineSchema = z.enum([
  "this-month",
  "3mo",
  "6mo",
  "flexible",
])

// Partial schema — every field optional because intake is filled
// progressively across 5 steps. The server merges the partial into existing
// stored answers on each PATCH.

export const intakeAnswersSchema = z
  .object({
    targetUser: intakeTargetUserSchema.optional(),
    geography: intakeGeographySchema.optional(),
    geographyCustom: z.string().trim().max(120).optional(),
    founderAdvantage: z.string().trim().max(2000).optional(),
    budget: intakeBudgetSchema.optional(),
    timeline: intakeTimelineSchema.optional(),
    competitorWatch: z.string().trim().max(120).optional(),
  })
  .strict()

export type ValidatedIntakeAnswers = z.infer<typeof intakeAnswersSchema>

// ─── Upgrade-kind intake (Idea.kind="upgrade", 2026-05-16) ─────────────
//
// Shape diverges sharply from the greenfield intake above: instead of
// market targeting questions, we collect a repo identifier (or live URL),
// the user's "why v2?" goal, and a few optional constraints. Wire spec in
// docs/idea-validation/11-UPGRADE-WORKFLOW.md §3.

export const UPGRADE_GOAL_MIN_CHARS = 40
export const UPGRADE_GOAL_MAX_CHARS = 2000

export const upgradeGoalDimensionSchema = z.enum([
  "new-audience",
  "new-revenue-model",
  "performance",
  "platform-expansion",
  "feature-depth",
  "tech-debt",
  "compliance",
])

const githubConnectionSchema = z.object({
  installationId: z.number().int().positive(),
  repoOwner:      z.string().trim().min(1).max(120),
  repoName:       z.string().trim().min(1).max(120),
  repoUrl:        z.string().trim().url().max(500),
  defaultBranch:  z.string().trim().min(1).max(120),
}).strict()

const publicRepoSchema = z.object({
  repoUrl: z.string().trim().url().max(500),
}).strict()

const liveProbeSchema = z.object({
  status:      z.number().int(),
  server:      z.string().trim().max(120).optional(),
  framework:   z.string().trim().max(80).optional(),
  title:       z.string().trim().max(160).optional(),
  description: z.string().trim().max(280).optional(),
}).strict()

// Base object — exposed separately so PATCH /api/ideas/[id]/intake can call
// `.partial()` on it (Zod refinements wrap the object into a ZodEffects which
// can't be `.partial()`d). Create-time validation runs through the refined
// version below.
export const upgradeIntakeAnswersObjectSchema = z
  .object({
    // ── Connection (one of these is set) ────────────────────────────
    github:      githubConnectionSchema.optional(),
    publicRepo:  publicRepoSchema.optional(),

    // ── Optional live URL + cached probe result ─────────────────────
    liveUrl:     z.string().trim().url().max(500).optional(),
    liveProbe:   liveProbeSchema.optional(),

    // ── Business intent for v2 (the only REQUIRED narrative field) ──
    upgradeGoal: z
      .string()
      .trim()
      .min(UPGRADE_GOAL_MIN_CHARS, `Tell us why v2 — at least ${UPGRADE_GOAL_MIN_CHARS} characters.`)
      .max(UPGRADE_GOAL_MAX_CHARS, `Keep the v2 goal under ${UPGRADE_GOAL_MAX_CHARS} characters.`),
    goalDimensions: z.array(upgradeGoalDimensionSchema).max(7).optional(),

    // ── Optional constraints ────────────────────────────────────────
    mustKeep:    z.string().trim().max(2000).optional(),
    mustChange:  z.string().trim().max(2000).optional(),
    budget:      intakeBudgetSchema.optional(),
    timeline:    intakeTimelineSchema.optional(),
  })
  .strict()

export const upgradeIntakeAnswersSchema = upgradeIntakeAnswersObjectSchema
  // Exactly-one-of: if either of the connection fields is supplied we
  // accept it; null/absent both is also OK at create time (the user can
  // attach a connection in a follow-up step).
  .refine(
    (v) => !(v.github && v.publicRepo),
    { message: "Pass either `github` or `publicRepo`, not both." },
  )

export type ValidatedUpgradeIntakeAnswers = z.infer<typeof upgradeIntakeAnswersSchema>

// ── Helpers ──────────────────────────────────────────────────────────────

/**
 * Merges a per-step partial update into the existing stored intakeAnswers
 * blob. Used by PATCH /api/ideas/[id]/intake — never overwrites existing
 * fields with undefined (so partial updates don't accidentally clear data
 * the user previously entered on another step).
 */
export function mergeIntakeAnswers(
  existing: IntakeAnswers,
  patch: ValidatedIntakeAnswers,
): IntakeAnswers {
  const next: IntakeAnswers = { ...existing }
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(next as any)[key] = value
    }
  }
  // Defensive: if user switched off "custom" geography, drop the orphan
  // geographyCustom field so it doesn't render as stale text.
  if (next.geography && next.geography !== "custom") {
    delete next.geographyCustom
  }
  return next
}

/**
 * Computes how far through the 5-step intake a user is, based on what answers
 * are present in their stored blob. Used by:
 *   • UI progress bar
 *   • API response shaping (returns alongside the idea)
 *   • Quality gate (warning modal on "skip all" intent before generation)
 *
 * "Answered" semantics per step (must match INTAKE_STEP_KEYS order):
 *   step 1 (targetUser):       targetUser.type set
 *   step 2 (geography):         geography set (and geographyCustom if "custom")
 *   step 3 (founderAdvantage):  founderAdvantage non-empty
 *   step 4 (budgetTimeline):    EITHER budget OR timeline set (loose — single optional pair)
 *   step 5 (competitorWatch):   competitorWatch non-empty (incl. literal "none")
 */
export function computeIntakeProgress(
  answers: IntakeAnswers,
): IntakeProgress {
  const answeredFlags: Record<IntakeStepKey, boolean> = {
    targetUser: !!answers.targetUser?.type,
    geography:
      !!answers.geography &&
      (answers.geography !== "custom" || !!answers.geographyCustom?.trim()),
    founderAdvantage: !!answers.founderAdvantage?.trim(),
    budgetTimeline: !!answers.budget || !!answers.timeline,
    competitorWatch: !!answers.competitorWatch?.trim(),
  }

  const answeredSteps = Object.values(answeredFlags).filter(Boolean).length
  const skippedSteps = INTAKE_STEP_KEYS.filter((k) => !answeredFlags[k])

  return {
    totalSteps: INTAKE_STEP_KEYS.length,
    answeredSteps,
    isComplete: answeredSteps === INTAKE_STEP_KEYS.length,
    skippedSteps,
  }
}

/**
 * Quality threshold — if user skipped 3+ of 5 steps, we surface a warning
 * before generation: "Reports without context score 30-40% lower in quality.
 * Continue anyway?" (per UX-FLOWS Flow B edge cases).
 */
export function shouldWarnOnSparseIntake(progress: IntakeProgress): boolean {
  return progress.skippedSteps.length >= 3
}
