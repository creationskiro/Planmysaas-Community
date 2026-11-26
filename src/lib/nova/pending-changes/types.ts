/**
 * Types for the Pending Changes subsystem (spec §5.4).
 *
 * Plandex-inspired: AI-generated changes accumulate as `NovaPendingChange`
 * rows, never touching canonical tables until the user (or `/plan apply`)
 * commits them.
 *
 * Pending lifecycle (nullable timestamps double as state + audit log):
 *   - `appliedAt = NULL && rejectedAt = NULL` → pending
 *   - `appliedAt = <ts>`                       → applied (committed to DB)
 *   - `rejectedAt = <ts>`                       → rejected (won't apply)
 */

/**
 * Tables Nova is allowed to stage changes against. Adding a new table here
 * requires a corresponding case in apply.ts's per-table router. Keeping
 * the union narrow is the security gate — tools can't propose writes to
 * arbitrary tables.
 */
export type StageableTable =
  | "Project"
  | "ProjectIdea"
  | "ProductDefinition"
  | "FeatureSpec"
  | "DevelopmentPhase"
  | "ArchitectureNode"
  | "EventFlowDefinition"
  | "ChangeRequest"
  // Added for the registry-driven entity tools (src/lib/nova/entities).
  // Each still needs its case in apply.ts — the switch is exhaustive, so
  // TypeScript refuses to build if one is added here and forgotten there.
  | "ArchitectureDecision"
  | "Initiative"
  | "BugReport"
  | "SuggestedImprovement"
  | "ChecklistItem"
  | "FeedbackItem"

/** create / update / delete. */
export type StageOp = "create" | "update" | "delete"

/**
 * A change to be staged. The library normalizes this into a NovaPendingChange
 * row. Tools use `stagePendingChange()` to write; the API + cron use
 * `applyPendingChange()` to commit.
 */
export interface PendingChangeInput {
  sessionId:   string
  taskId?:     string
  projectId:   string
  branchId?:   string                          // §24 branch exploration; null = main
  targetTable: StageableTable
  targetId?:   string                          // null for create, set for update/delete
  op:          StageOp
  /**
   * Pre-change snapshot for rollback context + diff display. Tools should
   * always populate this for `update`/`delete` so the UI can show a real
   * before/after. For `create` it's null.
   */
  oldValue?:   Record<string, unknown> | null
  /**
   * Post-change payload — what `apply` will write to the DB. For `delete`
   * it's null. For `update`, only the fields that change should be present
   * (apply uses these as Prisma update data).
   */
  newValue?:   Record<string, unknown> | null
}

/**
 * Result of applying ONE pending change. The batch APIs return
 * `Array<ApplyResult>` so partial-success surfaces cleanly.
 */
export interface ApplyResult {
  changeId: string
  ok:       boolean
  error?:   string
}
