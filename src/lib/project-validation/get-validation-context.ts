/**
 * Project → Validation Context accessor
 * ───────────────────────────────────────────────────────────────────────────
 * Single canonical read path for downstream blueprint generators
 * (Architecture, Features, Phases, Tech-Design, Prompts) to access the
 * validation report data that justified building this Project in the first
 * place.
 *
 * Background (2026-05-30 architecture shift):
 *   Direct project creation was retired — every Project must be promoted
 *   from a validated Idea with a positive verdict. The promote endpoint
 *   freezes a ValidationContext snapshot into Project.validationContextJson
 *   for stability, AND keeps Idea.sections live so generators can drill
 *   deeper than the snapshot when needed.
 *
 * This module returns BOTH:
 *   • `snapshot`  — the frozen JSON captured at promotion time. Stable
 *                   across re-validations. Use for cheap top-level fields
 *                   (verdict, summary, primaryProblem, TAM, etc.).
 *   • `sections`  — the live Idea.sections content keyed by sectionKey.
 *                   Use when a generator needs full depth (e.g. all 8-12
 *                   competitors with strengths/weaknesses, every persona's
 *                   JTBD forces, full risk register with mitigations).
 *   • `idea`      — idea identity (id, kind, title, rawInput, verdict),
 *                   for downstream "re-validate" or "show source" CTAs.
 *
 * Why both? Snapshot is the contract — generators don't break if the
 * founder re-validates the Idea. Live sections are the depth — when the
 * snapshot field is too shallow, the generator can opt into the full
 * section content. Snapshot stays the default; live is opt-in per
 * generator.
 *
 * Used by (Phase 2 — next session):
 *   - src/lib/ai/tasks/generate-architecture.ts
 *   - src/lib/ai/tasks/generate-features.ts
 *   - src/lib/ai/tasks/generate-phases.ts
 *   - src/lib/ai/tasks/generate-tech-design.ts
 *   - src/lib/ai/tasks/generate-prompt-pack.ts
 *
 * Used by (Phase 1 — this session):
 *   - src/app/app/projects/[id]/validation/page.tsx (renders the report
 *     inline in the project shell instead of bouncing to /app/ideas/[id]).
 */

import { db } from "@/lib/db"
import type { ValidationContext } from "@/lib/idea-validation/promotion-context"
import type { Verdict, UpgradeVerdict } from "@/lib/idea-validation/types"

// ── Public type ─────────────────────────────────────────────────────────

export interface ProjectValidationContext {
  /** True iff the project has any validation context loaded. */
  hasValidation: boolean

  /** Promotion snapshot — frozen at promote time, stable across re-runs. */
  snapshot: ValidationContext | null

  /**
   * Upgrade-kind snapshot (Idea.kind="upgrade"). Null for greenfield.
   * Includes connected-repo metadata + the U.1–U.5 section findings.
   */
  upgradeSnapshot: unknown

  /** The Idea that promoted this Project — identity only, not sections. */
  idea: {
    id:           string
    kind:         "new" | "upgrade"
    title:        string | null
    rawInput:     string
    verdict:      Verdict | UpgradeVerdict | null
    verdictScore: number | null
    verdictBlurb: string | null
    intakeAnswers: unknown
    promotedAt:   Date | null
  } | null

  /**
   * Live section content keyed by sectionKey. Only sections with
   * status="complete" are included. Empty object when no sections.
   *
   * Example keys (greenfield): "problem-validation", "tam-sam-som",
   * "customer-personas", "jtbd-analysis", "competitive-landscape",
   * "willingness-to-pay", "unit-economics", "risk-register",
   * "quick-verdict", "executive-summary", "swot", "porters-five-forces",
   * "business-model-canvas", "pmf-score", "validation-experiments", …
   *
   * Example keys (upgrade): "upgrade-snapshot", "upgrade-positioning",
   * "upgrade-tech-debt", "upgrade-opportunity", "upgrade-verdict".
   */
  sections: Record<string, unknown>

  /**
   * Typed convenience accessor. Returns the parsed content of a single
   * completed section, or null if missing. Generators should prefer this
   * over reading `sections[key]` directly so the type assertion is
   * centralised.
   */
  getSection<T = unknown>(key: string): T | null
}

// ── Implementation ──────────────────────────────────────────────────────

/**
 * Load the validation context for a Project. Returns a stable shape even
 * when the Project has no validation (legacy / grandfathered projects
 * created before the 2026-05-30 strict-gate cutover) — `hasValidation`
 * will be false in that case and downstream generators should fall back
 * to the legacy ProjectIdea row + wizard fields.
 *
 * Costs ~2 DB reads (Project + Idea-with-sections). Safe to call from a
 * server action or RSC; do NOT call from a route handler hot path that
 * runs once per request — cache the result per request via React's
 * `cache()` if the same generator pipeline needs it twice.
 */
export async function getProjectValidationContext(
  projectId: string,
): Promise<ProjectValidationContext> {
  // 1) Project snapshot + upgrade snapshot. The snapshot is the contract;
  //    even if the Idea is deleted, the Project keeps these JSON blobs.
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: {
      id:                    true,
      validationContextJson: true,
      upgradeContextJson:    true,
    },
  })

  if (!project) {
    return emptyContext()
  }

  // 2) Linked Idea + its complete sections. Idea.projectId is unique so
  //    findFirst here is at most one row. We filter for `status="complete"`
  //    server-side so failed/skipped/pending sections never leak into the
  //    accessor — a generator should never have to defend against partial
  //    content for a Project that passed the strict promote gate.
  const idea = await db.idea.findFirst({
    where:  { projectId },
    select: {
      id:            true,
      kind:          true,
      title:         true,
      rawInput:      true,
      verdict:       true,
      verdictScore:  true,
      verdictBlurb:  true,
      intakeAnswers: true,
      promotedAt:    true,
      sections: {
        where:  { status: "complete" },
        select: { sectionKey: true, content: true },
      },
    },
  })

  const sectionsMap: Record<string, unknown> = {}
  if (idea) {
    for (const s of idea.sections) {
      // Skip null content — happens when a section completed via the
      // "skip" path (e.g. user cancelled mid-run). Treat as missing.
      if (s.content !== null && s.content !== undefined) {
        sectionsMap[s.sectionKey] = s.content
      }
    }
  }

  const ideaPayload = idea
    ? {
        id:            idea.id,
        kind:          (idea.kind === "upgrade" ? "upgrade" : "new") as "new" | "upgrade",
        title:         idea.title,
        rawInput:      idea.rawInput,
        verdict:       (idea.verdict ?? null) as Verdict | UpgradeVerdict | null,
        verdictScore:  idea.verdictScore,
        verdictBlurb:  idea.verdictBlurb,
        intakeAnswers: idea.intakeAnswers,
        promotedAt:    idea.promotedAt,
      }
    : null

  const snapshot = (project.validationContextJson ?? null) as ValidationContext | null

  return {
    hasValidation: Boolean(snapshot) || Object.keys(sectionsMap).length > 0,
    snapshot,
    upgradeSnapshot: project.upgradeContextJson ?? null,
    idea: ideaPayload,
    sections: sectionsMap,
    getSection<T = unknown>(key: string): T | null {
      const v = sectionsMap[key]
      return (v ?? null) as T | null
    },
  }
}

// ── Helpers ─────────────────────────────────────────────────────────────

function emptyContext(): ProjectValidationContext {
  return {
    hasValidation: false,
    snapshot: null,
    upgradeSnapshot: null,
    idea: null,
    sections: {},
    getSection: () => null,
  }
}

// ── Section-key constants ───────────────────────────────────────────────
//
// Re-export the canonical section keys downstream generators reach for
// most often. Importing from this file (rather than hand-typing strings)
// keeps the contract tight — when section-config.ts renames a key, the
// generator breaks at typecheck instead of silently returning null.
//
// Not exhaustive — generators that need a niche section can read
// `sections[key]` directly with their own const.

export const SECTION_KEYS = {
  // Phase 1 — Problem & customer
  problemValidation:    "problem-validation",
  customerPersonas:     "customer-personas",
  jtbdAnalysis:         "jtbd-analysis",
  demandSignals:        "demand-signals",
  founderMarketFit:     "founder-market-fit",

  // Phase 2 — Market
  tamSamSom:            "tam-sam-som",
  whyNow:               "why-now",

  // Phase 3 — Competition
  competitiveLandscape: "competitive-landscape",
  brandNamingCheck:     "brand-naming-check",
  contentSeoLandscape:  "content-seo-landscape",
  switchingCosts:       "switching-costs",
  analogiesPostmortems: "analogies-postmortems",

  // Phase 4 — Economics
  willingnessToPay:     "willingness-to-pay",
  unitEconomics:        "unit-economics",
  distributionChannels: "distribution-channels",

  // Phase 5 — Risk & legal & action
  legalRegulatory:      "legal-regulatory",
  founderSideLegal:     "founder-side-legal",
  techStackLockin:      "tech-stack-lockin",
  talentHiring:         "talent-hiring",
  riskRegister:         "risk-register",
  validationExperiments: "validation-experiments",
  customerInterviewPlan: "customer-interview-plan",

  // Phase 6 — Synthesis
  quickVerdict:         "quick-verdict",
  executiveSummary:     "executive-summary",
  roast:                "roast",
  swot:                 "swot",
  portersFiveForces:    "porters-five-forces",
  businessModelCanvas:  "business-model-canvas",
  pmfScore:             "pmf-score",
  researchSynthesis:    "research-synthesis",

  // Upgrade (Idea.kind="upgrade")
  upgradeSnapshot:      "upgrade-snapshot",
  upgradePositioning:   "upgrade-positioning",
  upgradeTechDebt:      "upgrade-tech-debt",
  upgradeOpportunity:   "upgrade-opportunity",
  upgradeVerdict:       "upgrade-verdict",
} as const

export type SectionKey = (typeof SECTION_KEYS)[keyof typeof SECTION_KEYS]
