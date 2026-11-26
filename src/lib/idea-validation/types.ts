/**
 * Idea Validation — shared TypeScript types
 * ───────────────────────────────────────────────────────────────────────────
 * Source of truth for the structured shapes used by:
 *   • API routes (request/response validation via Zod schemas)
 *   • Generators (per-section output schemas — Sprint 2+)
 *   • UI components (props for the report renderer)
 *   • Project handoff (validationContextJson on Project)
 *
 * Full schemas per section live in docs/idea-validation/02-SECTION-CATALOG.md.
 * This file captures only the cross-cutting types used in Sprint 1.
 *
 * When updating: keep this file aligned with prisma/schema.prisma. If a field
 * shape changes here but not in the schema (or vice-versa), the runtime Prisma
 * client typing and Zod schemas drift — surface bugs are subtle.
 */

// ── Idea lifecycle states ────────────────────────────────────────────────
//
// Mirrors `Idea.status` in Prisma. Centralised here so the API + UI never
// hand-roll status strings.

export const IDEA_STATUSES = [
  "draft",
  "intake_complete",
  "quick_running",
  "quick_done",
  "full_running",
  "full_done",
  // Upgrade-kind run (5-section U.1–U.5 analysis of an existing product).
  // Added 2026-05-17 alongside ReportTier "upgrade-quick".
  "upgrade_running",
  "upgrade_done",
  "promoted",
  "abandoned",
] as const

export type IdeaStatus = (typeof IDEA_STATUSES)[number]

// ── Verdict categories ───────────────────────────────────────────────────
//
// The 4 outcomes the report can land on. Distribution target across a healthy
// test set: ~30% BUILD_NOW / ~30% BUILD_WITH_PIVOT / ~25% RECONSIDER /
// ~15% DO_NOT_BUILD. If everything reads BUILD_NOW the prompt is too soft.

export const VERDICTS = [
  "BUILD_NOW",
  "BUILD_WITH_PIVOT",
  "RECONSIDER",
  "DO_NOT_BUILD",
] as const

export type Verdict = (typeof VERDICTS)[number]

// ── Upgrade-tier verdict categories ──────────────────────────────────────
//
// Stored in the same `Idea.verdict` String column as greenfield verdicts —
// disambiguation is by `Idea.kind` (only kind="upgrade" produces these).
//
// Distribution target across a healthy upgrade-run sample:
//   ~30% MAJOR_UPGRADE / ~35% INCREMENTAL / ~20% PIVOT / ~15% MAINTAIN.
// If MAJOR_UPGRADE dominates, the U.5 prompt is over-bullish.

export const UPGRADE_VERDICTS = [
  "MAJOR_UPGRADE",     // clear v2 opportunity with high leverage — invest
  "INCREMENTAL",       // small fixes only, don't rebuild
  "PIVOT",             // current direction is wrong; rethink target/positioning
  "MAINTAIN",          // keep it running, deploy resources elsewhere
] as const

export type UpgradeVerdict = (typeof UPGRADE_VERDICTS)[number]

// Union for surfaces that render either kind without caring which discriminator
// produced it (DTOs, UI badges). Disambiguated by Idea.kind at render time.
export type AnyVerdict = Verdict | UpgradeVerdict

// ── Conversational intake answers ────────────────────────────────────────
//
// The 5 follow-up questions captured AFTER the initial textbox dump. Every
// field is optional — user can skip any (with quality penalty noted in
// docs/idea-validation/03-UX-FLOWS.md). Stored in `Idea.intakeAnswers` as
// free-form JSONB; this type defines the canonical shape.

export type IntakeTargetUserType = "B2B" | "B2C" | "B2B2C"

export type IntakeGeography =
  | "global"
  | "india"
  | "us"
  | "eu"
  | "sea"
  | "latam"
  | "africa"
  | "custom"

export type IntakeBudget = "<5k" | "5-25k" | "25-100k" | "100k+"

export type IntakeTimeline = "this-month" | "3mo" | "6mo" | "flexible"

export interface IntakeAnswers {
  // Step 1 — who's the user?
  targetUser?: {
    type: IntakeTargetUserType
    role?: string                       // e.g. "CTO", "freelance writer"
    industry?: string                   // e.g. "fintech", "education"
  }
  // Step 2 — primary geography
  geography?: IntakeGeography
  geographyCustom?: string              // when geography === "custom"
  // Step 3 — founder-market-fit signal
  founderAdvantage?: string             // narrative; FMF generator uses this
  // Step 4 — context for unit-economics + GTM sections
  budget?: IntakeBudget
  timeline?: IntakeTimeline
  // Step 5 — competitor anchor
  competitorWatch?: string              // single name founder is afraid of, or "none"
}

// ── Upgrade-kind intake (Idea.kind="upgrade") ────────────────────────────
//
// Shape stored in `Idea.intakeAnswers` when kind="upgrade". Distinct from
// the greenfield IntakeAnswers above — only `budget` + `timeline` overlap.
// Full Zod validation lives in src/lib/idea-validation/intake.ts.

export type UpgradeGoalDimension =
  | "new-audience"
  | "new-revenue-model"
  | "performance"
  | "platform-expansion"
  | "feature-depth"
  | "tech-debt"
  | "compliance"

export interface UpgradeIntakeAnswers {
  // Repo connection — exactly one of these or neither (paste live URL only)
  github?: {
    installationId: number
    repoOwner: string
    repoName: string
    repoUrl: string
    defaultBranch: string
  }
  publicRepo?: {
    repoUrl: string
  }
  // Live URL probe (optional but encouraged)
  liveUrl?: string
  liveProbe?: {
    status: number
    server?: string
    framework?: string
    title?: string
    description?: string
  }
  // The only REQUIRED narrative field — why v2?
  upgradeGoal: string
  goalDimensions?: UpgradeGoalDimension[]
  // Optional constraints
  mustKeep?: string
  mustChange?: string
  budget?: IntakeBudget
  timeline?: IntakeTimeline
  /**
   * 2026-05-30: scan facts injected by the orchestrator before sections run.
   * Carries the latest UpgradeScanRun output (framework, prisma models,
   * commit cadence, etc.) so upgrade-snapshot / upgrade-tech-debt /
   * upgrade-opportunity sections can produce evidence-grounded analysis
   * instead of guessing from the founder narrative + URL meta alone.
   *
   * Shape is the run-time prompt block produced by
   * `formatExistingAppForPrompt()` — already-formatted multi-line string
   * so sections just inject it as evidence without re-deriving fields.
   * null when no scan exists (free-text-only flow).
   */
  scanFactsPrompt?: string | null
}

// Helpers used by the API + UI to know how complete intake is.
// Keep in lockstep with INTAKE_STEP_KEYS — both must be edited together.

export const INTAKE_STEP_KEYS = [
  "targetUser",
  "geography",
  "founderAdvantage",
  "budgetTimeline",   // step 4 covers two fields together
  "competitorWatch",
] as const

export type IntakeStepKey = (typeof INTAKE_STEP_KEYS)[number]

export interface IntakeProgress {
  totalSteps: number          // = INTAKE_STEP_KEYS.length (5)
  answeredSteps: number       // 0-5
  isComplete: boolean         // answeredSteps === totalSteps OR user explicitly finalised
  skippedSteps: IntakeStepKey[]
}

// ── Tier discriminator ───────────────────────────────────────────────────
//
// "quick"         — 5-section greenfield Quick Check (kind="new")
// "full"          — 22-section greenfield Full Report (kind="new")
// "upgrade-quick" — 5-section U.1–U.5 upgrade analysis (kind="upgrade")
//
// Tier is chosen by the API route; the orchestrator only branches on tier,
// never on kind directly. Idea.kind="upgrade" implies tier="upgrade-quick".

export const REPORT_TIERS = ["quick", "full", "upgrade-quick"] as const
export type ReportTier = (typeof REPORT_TIERS)[number]

// ── Credit costs (single source of truth) ────────────────────────────────
//
// Mirror of plan in docs/idea-validation/05-COST-MODEL.md. Charged via
// existing src/lib/credits/charge.ts. If these change, also update:
//   • docs/idea-validation/05-COST-MODEL.md
//   • UI confirmation modals in src/app/app/ideas/

export const IDEA_CREDIT_COSTS = {
  quickCheck:        100,    // one Quick Check uses entire Free monthly allowance
  fullReport:        1200,   // initial Full Report
  fullReportRerun:   1000,   // repeat-run discount
  sectionRerunQuick:   30,
  sectionRerunFull:    80,
  // 5-section U.1–U.5 upgrade analysis. Same scale as quickCheck because the
  // section count + token budget mirror the Quick tier; cost ceiling capped
  // at $1 in the orchestrator (perRunUsdQuick).
  upgradeAnalysis:   100,
  sectionRerunUpgrade: 30,
} as const

export type IdeaCreditAction = keyof typeof IDEA_CREDIT_COSTS

// ── Soft-archive threshold ───────────────────────────────────────────────
//
// Per D2 in 08-OPEN-DECISIONS.md: no hard expiry, but ideas inactive >90 days
// without being promoted get hidden from default lists (still recoverable
// via "Show archived" filter). Cron lives in Sprint 8.

export const IDEA_ARCHIVE_AFTER_DAYS = 90

// ── Source citation primitive ────────────────────────────────────────────
//
// Used inside every section's content JSON. Stored separately in IdeaSource
// table for liveness checking, dedup, and reputation tracking. This client
// shape is what generators emit; orchestrator post-processing extracts each
// `Source` object into its own IdeaSource row.

export const SOURCE_TYPES = [
  "url",
  "study",
  "dataset",
  "interview",
  "founder",
  "calculation",
  "industry-knowledge",
] as const

export type SourceType = (typeof SOURCE_TYPES)[number]

export interface Source {
  url?: string
  title?: string
  quote?: string                        // 200-char excerpt — survives link rot
  sourceType: SourceType
}

// ── DTO shape returned by the GET /api/ideas/[id] route ──────────────────
//
// The full shape exposed to the client. Sections + sources expand only when
// caller passes ?expand=sections,sources. Lite by default to keep list views
// fast.

export interface IdeaSummaryDTO {
  id: string
  workspaceId: string
  userId: string
  /** "new" (greenfield) or "upgrade" (existing-product v2 analysis). */
  kind: "new" | "upgrade"
  /** Auto-generated short label, present once the title generator has run. */
  title: string | null
  rawInput: string
  intakeAnswers: IntakeAnswers
  status: IdeaStatus
  // Holds either a greenfield Verdict (kind="new") or an UpgradeVerdict
  // (kind="upgrade"). Disambiguate at render time using Idea.kind.
  verdict: AnyVerdict | null
  verdictScore: number | null
  verdictBlurb: string | null
  promotedAt: string | null
  projectId: string | null
  createdAt: string
  updatedAt: string
}

export interface IdeaDetailDTO extends IdeaSummaryDTO {
  quickReport: unknown | null           // typed in Sprint 2 once schemas exist
  fullReport: unknown | null
  roastText: string | null
  // Optional expansions — present only when ?expand= requested
  sections?: IdeaSectionDTO[]
  sources?: IdeaSourceDTO[]
}

export interface IdeaSectionDTO {
  id: string
  sectionKey: string
  phase: number
  tier: ReportTier
  status: "pending" | "running" | "complete" | "failed" | "skipped"
  content: unknown | null
  qualityScore: number | null
  startedAt: string | null
  completedAt: string | null
}

export interface IdeaSourceDTO {
  id: string
  sectionId: string | null
  url: string | null
  title: string | null
  domain: string | null
  sourceType: SourceType
  quote: string | null
  isAlive: boolean
}
