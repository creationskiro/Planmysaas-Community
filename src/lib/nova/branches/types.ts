/**
 * Branch Exploration (spec §24, P2.7) — type contracts.
 *
 * A "branch" is a labeled fork of a chat session that runs the same
 * regenerate tools with a different context override. Outputs land as
 * normal draft versions but are tagged with `branchId` (via NovaTask)
 * so the compare UI can group them.
 */

/** Stage names users can fork on. Mirrors the *.regenerate tool family. */
export const FORKABLE_KINDS = [
  "architecture.regenerate",
  "features.regenerate",
  "phases.regenerate",
  "tech_design.regenerate",
  "prompts.regenerate",
] as const

export type ForkableKind = (typeof FORKABLE_KINDS)[number]

/** Free-shape override the user types when creating a branch. */
export interface BranchContextOverride {
  /** Free-text to prepend to every regenerate's input.context. */
  extraPrompt?:    string
  /** Convenience fields the UI form exposes; collapsed into extraPrompt. */
  targetAudience?: string
  excludedModules?: string[]
  techConstraints?: string
}

export interface CreateBranchInput {
  parentSessionId: string
  name:            string
  contextOverride: BranchContextOverride
  /** Which regenerate tools to spawn under this branch. */
  kinds:           ForkableKind[]
}

export interface BranchSummary {
  id:              string
  parentSessionId: string
  projectId:       string
  workspaceId:     string
  name:            string
  contextOverride: BranchContextOverride
  status:          "exploring" | "winning" | "archived"
  archivedReason?: string | null
  createdAt:       string
  archivedAt?:     string | null
  lastActivityAt:  string
  /** Count of regenerate tasks spawned under this branch (any status). */
  taskCount:       number
  /** Count of regenerate tasks that finished successfully. */
  completedCount:  number
}

export const BRANCH_HARD_CAP = 3            // §24.3 — max simultaneous branches per session
export const BRANCH_AUTO_ARCHIVE_DAYS = 7   // §24.3 — auto-archive after 7 days idle
