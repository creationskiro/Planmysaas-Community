/**
 * NovaTask runner helpers (spec §5).
 *
 * The Task Registry replaces today's scattered `(globalThis as any).waitUntil?.(task)`
 * and `after(task)` patterns with one centralized record so:
 *   - The activity feed knows what's running
 *   - The /doctor command can report stuck tasks
 *   - Credit charging happens AFTER success (not before)
 *   - Failed tasks preserve the prior persisted artifact (audit fix #10.1 lesson)
 *
 * Lifecycle:
 *   queued → running → complete | failed | stuck
 *
 * The "stuck" state is set by a janitor cron (not in this file) when a
 * task has been "running" for >5min. That covers Vercel function
 * timeouts, network drops, and code-path bugs.
 */

import { db } from "@/lib/db"
import { Prisma } from "@/generated/prisma/client"
import { emitEvent } from "../events"

// ─── Create ───────────────────────────────────────────────────────────

export interface CreateTaskInput {
  projectId:    string
  workspaceId:  string
  userId:       string
  /** "architecture.regenerate" | "features.regenerate" | etc. */
  kind:         string
  /** Anything the worker needs to replay the work. JSON-serializable. */
  input:        Record<string, unknown>
  /** Optional links back to the chat session that spawned it. */
  sessionId?:   string
  parentTurnId?: string
}

export async function createTask(args: CreateTaskInput): Promise<{ id: string }> {
  const row = await db.novaTask.create({
    data: {
      projectId:    args.projectId,
      workspaceId:  args.workspaceId,
      userId:       args.userId,
      kind:         args.kind,
      status:       "queued",
      input:        args.input as Prisma.InputJsonValue,
      sessionId:    args.sessionId    ?? null,
      parentTurnId: args.parentTurnId ?? null,
    },
    select: { id: true },
  })
  void emitEvent({
    projectId: args.projectId,
    type:      "nova.task.queued",
    severity:  "info",
    payload:   { kind: args.kind, taskId: row.id },
    sessionId: args.sessionId,
    taskId:    row.id,
  })
  return row
}

// ─── State transitions ───────────────────────────────────────────────

/**
 * Mark the task running. Idempotent — multiple workers calling this on
 * the same task is safe (only the first wins; later calls update startedAt
 * harmlessly).
 */
export async function markRunning(taskId: string): Promise<void> {
  try {
    const row = await db.novaTask.update({
      where: { id: taskId },
      data:  { status: "running", startedAt: new Date() },
      select: { projectId: true, kind: true, sessionId: true },
    })
    void emitEvent({
      projectId: row.projectId,
      type:      "nova.task.started",
      severity:  "info",
      payload:   { kind: row.kind, taskId },
      sessionId: row.sessionId ?? undefined,
      taskId,
    })
  } catch (e) {
    console.error("[nova/tasks] markRunning failed:", (e as Error).message)
  }
}

export interface CompleteTaskInput {
  taskId:     string
  output:     Record<string, unknown>
  costUsd?:   number
  tokensUsed?: number
}

export async function completeTask(args: CompleteTaskInput): Promise<void> {
  try {
    const row = await db.novaTask.update({
      where: { id: args.taskId },
      data: {
        status:     "complete",
        output:     args.output as Prisma.InputJsonValue,
        finishedAt: new Date(),
        costUsd:    args.costUsd    ?? null,
        tokensUsed: args.tokensUsed ?? null,
      },
      select: { projectId: true, kind: true, sessionId: true, startedAt: true },
    })
    const durationMs = row.startedAt ? Date.now() - row.startedAt.getTime() : null
    void emitEvent({
      projectId: row.projectId,
      type:      "nova.task.complete",
      severity:  "info",
      payload:   { kind: row.kind, taskId: args.taskId, durationMs, costUsd: args.costUsd ?? null },
      sessionId: row.sessionId ?? undefined,
      taskId:    args.taskId,
    })
  } catch (e) {
    console.error("[nova/tasks] completeTask failed:", (e as Error).message)
  }
}

export async function failTask(taskId: string, error: string): Promise<void> {
  try {
    const row = await db.novaTask.update({
      where: { id: taskId },
      data: {
        status:     "failed",
        error:      error.slice(0, 4000),     // hard cap so giant stack traces don't blow row size
        finishedAt: new Date(),
      },
      select: { projectId: true, kind: true, sessionId: true },
    })
    void emitEvent({
      projectId: row.projectId,
      type:      "nova.task.failed",
      severity:  "error",
      payload:   { kind: row.kind, taskId, error: error.slice(0, 500) },
      sessionId: row.sessionId ?? undefined,
      taskId,
    })
  } catch (e) {
    console.error("[nova/tasks] failTask failed:", (e as Error).message)
  }
}

// ─── Read helpers ────────────────────────────────────────────────────

export async function getTask(taskId: string): Promise<{
  id:           string
  kind:         string
  status:       string
  input:        unknown
  output:       unknown
  error:        string | null
  startedAt:    Date | null
  finishedAt:   Date | null
  costUsd:      number | null
  tokensUsed:   number | null
  createdAt:    Date
  refineCount:  number
} | null> {
  return db.novaTask.findUnique({
    where: { id: taskId },
    select: {
      id: true, kind: true, status: true, input: true, output: true,
      error: true, startedAt: true, finishedAt: true,
      costUsd: true, tokensUsed: true, createdAt: true, refineCount: true,
    },
  }).catch(() => null)
}

// ─── Wrapper that handles the full lifecycle ─────────────────────────

/**
 * Convenience: wrap an async worker so its lifecycle (queued → running →
 * complete | failed) is handled automatically.
 *
 * Use inside a tool's execute(). Return a `{taskId, status:"queued"}`
 * synchronously to the model, then runWithLifecycle fires in the
 * background via Vercel's `after()`.
 *
 * The worker function receives the task id so it can write progress
 * notes (future: NovaEvent rows for streaming UI updates).
 */
export async function runWithLifecycle<T extends Record<string, unknown>>(
  taskId: string,
  worker: (taskId: string) => Promise<T>,
  options?: { rethrow?: boolean },
): Promise<void> {
  await markRunning(taskId)
  try {
    const output = await worker(taskId)
    await completeTask({ taskId, output })
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Worker failed without message"
    console.error(`[nova/tasks] task ${taskId} failed:`, msg)
    await failTask(taskId, msg)
    if (options?.rethrow) {
      throw e
    }
  }
}
