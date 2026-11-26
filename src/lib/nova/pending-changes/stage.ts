/**
 * Stage a pending change — the writer side. Tools call this from their
 * `execute()` instead of touching the DB directly.
 *
 * The function does NO validation of the actual `newValue` shape — that's
 * the job of the per-table router in apply.ts (and ultimately Prisma's
 * type-checking when the apply runs). Rationale: separating staging from
 * validation lets the user review BAD proposals and reject them, which is
 * useful (silent rejection at stage time hides what the model proposed).
 */

import { db } from "@/lib/db"
import { Prisma } from "@/generated/prisma/client"
import type { PendingChangeInput } from "./types"

export interface StageResult {
  /** New NovaPendingChange row id. */
  id:        string
  /** Echo of the staged change shape (for tool return values). */
  staged:    PendingChangeInput
}

/**
 * Insert a NovaPendingChange row. Returns the row id so the caller can
 * surface "staged change #abc — review at /pending" to the user.
 */
export async function stagePendingChange(input: PendingChangeInput): Promise<StageResult> {
  const created = await db.novaPendingChange.create({
    data: {
      sessionId:   input.sessionId,
      taskId:      input.taskId ?? null,
      projectId:   input.projectId,
      branchId:    input.branchId ?? null,
      targetTable: input.targetTable,
      targetId:    input.targetId ?? null,
      op:          input.op,
      // Prisma JSON columns: pass `Prisma.DbNull` to write SQL NULL, or
      // omit the key entirely. We omit when undefined; pass DbNull when
      // explicitly null so the diff UI shows "field cleared" semantics.
      oldValue:    input.oldValue === undefined ? Prisma.DbNull : (input.oldValue as Prisma.InputJsonValue),
      newValue:    input.newValue === undefined ? Prisma.DbNull : (input.newValue as Prisma.InputJsonValue),
    },
    select: { id: true },
  })

  return { id: created.id, staged: input }
}
