/**
 * Pending Changes — barrel.
 *
 * Three operations:
 *   stagePendingChange(input)        — tools write here instead of DB
 *   applyPendingChange(id, userId)   — commit one (idempotent)
 *   rejectPendingChange(id, reason)  — discard one (idempotent)
 *
 * Plus batch helpers `applyMany` / `rejectMany`.
 *
 * See types.ts for shapes and apply.ts for per-table routing.
 */

export { stagePendingChange, type StageResult } from "./stage"
export {
  applyPendingChange,
  rejectPendingChange,
  applyMany,
  rejectMany,
} from "./apply"
export type {
  StageableTable,
  StageOp,
  PendingChangeInput,
  ApplyResult,
} from "./types"
