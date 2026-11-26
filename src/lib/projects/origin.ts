// ────────────────────────────────────────────────────────────────────────────
// Which route produced a project, and what that route is allowed to generate.
//
// There are two ways into a project and they need different things:
//
//   Validation first (origin "validated") — the founder ran the thirty-section
//   idea validation, got a verdict, and promoted it. Every question the
//   in-project Research and Analysis pages ask has already been answered, in
//   more depth, and paid for once. Re-deriving them would bill the founder a
//   second time for a worse version of an answer they already have.
//
//   Straight to build (origin "direct") — no validation ran. Research,
//   Analysis and the in-project Idea page are the only grounding this project
//   will ever get, so they generate, they are visible, and they are billed.
//
// "legacy" is neither: those projects predate the Idea system. They were never
// wired to Research or Analysis, so they follow the validated rule and keep
// the three pages hidden. Surfacing three permanently-empty pages on somebody's
// existing project is a regression, not a feature.
//
// One function, because this rule is read by the sidebar, the three pages, the
// two generation endpoints and the project API. Four copies of an `=== "direct"`
// check is how a page ends up visible while the endpoint behind it 404s.
// ────────────────────────────────────────────────────────────────────────────

export type ProjectOrigin = "validated" | "direct" | "legacy"

export const PROJECT_ORIGINS: ProjectOrigin[] = ["validated", "direct", "legacy"]

export function normaliseOrigin(value: unknown): ProjectOrigin {
  return PROJECT_ORIGINS.includes(value as ProjectOrigin)
    ? (value as ProjectOrigin)
    // An unrecognised value is treated as legacy rather than direct: hiding a
    // page is recoverable, silently opening a billable generator is not.
    : "legacy"
}

/**
 * Do the in-project Research, Analysis and Idea pages exist for this project?
 *
 * Used for BOTH the navigation entry and the endpoint guard, so a founder can
 * never reach a generator whose page is hidden, or see a page whose generator
 * refuses.
 */
export function hasGroundingStage(origin: unknown): boolean {
  return normaliseOrigin(origin) === "direct"
}

/** Human-readable reason, shown when one of those routes is reached anyway. */
export function groundingHiddenReason(origin: unknown): string {
  return normaliseOrigin(origin) === "validated"
    ? "This project was promoted from a completed idea validation, so its research and analysis already live in the validation report."
    : "This project predates the research and analysis stage."
}
