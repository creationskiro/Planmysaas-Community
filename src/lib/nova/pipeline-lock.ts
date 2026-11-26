/**
 * Pipeline lock (spec §14) — prevent concurrent regenerations of the
 * same stage on the same project.
 *
 * Why this matters: two users in the same workspace clicking
 * "Regenerate features" within seconds of each other = two parallel
 * generators writing two new draft FeatureSpecVersion rows + double
 * credit charge. Worse: race where the LATER one's draft loses to the
 * earlier write because the user's UI was already showing the first one.
 *
 * Implementation: app-level check against NovaTask. We treat tasks
 * with status `running` (and recently-queued ones) as the lock holder.
 * No Postgres advisory locks — Prisma connection pooling makes session-
 * scoped advisory locks unreliable, and the NovaTask table IS our
 * durable concurrency record anyway.
 *
 * Stale-task safety: a task stuck in "running" >5min is considered dead
 * and ignored (the janitor cron will eventually flip it to "stuck").
 * Without this, a Vercel function timeout would block the stage forever.
 */

import { db } from "@/lib/db"

const STALE_RUNNING_MS = 5 * 60_000   // 5 minutes — matches spec §5.2 stuck-task janitor threshold
const RECENT_QUEUED_MS = 60_000        // 60s — newly queued but not yet started

export interface ActiveTaskInfo {
  taskId:    string
  status:    "queued" | "running"
  startedAt: Date | null
  ageMs:     number          // how long it's been in this state
}

/**
 * Look up the active task for (projectId, kind), if any. Returns null
 * when the stage is free.
 *
 * "Active" = status in {queued, running} AND not stale.
 */
export async function getActiveStageTask(
  projectId: string,
  kind:      string,
): Promise<ActiveTaskInfo | null> {
  const now = Date.now()
  const staleRunningCutoff = new Date(now - STALE_RUNNING_MS)
  const staleQueuedCutoff  = new Date(now - RECENT_QUEUED_MS * 10)  // queued >10min = abandoned

  const tasks = await db.novaTask.findMany({
    where: {
      projectId,
      kind,
      OR: [
        { status: "running", startedAt: { gt: staleRunningCutoff } },
        { status: "queued",  createdAt: { gt: staleQueuedCutoff } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take:    1,
    select:  { id: true, status: true, startedAt: true, createdAt: true },
  }).catch(() => [])

  const t = tasks[0]
  if (!t) return null

  const stateTimestamp = t.startedAt ?? t.createdAt
  return {
    taskId:    t.id,
    status:    t.status as "queued" | "running",
    startedAt: t.startedAt,
    ageMs:     now - stateTimestamp.getTime(),
  }
}

// ─── Acquire / Release ────────────────────────────────────────────────

export type AcquireResult =
  | { acquired: true }
  | { acquired: false; existing: ActiveTaskInfo; reason: string }

/**
 * Try to acquire the lock for (projectId, kind). Returns acquired:true
 * when the stage is free. When already locked, returns acquired:false
 * with the existing task info so the caller can build a useful error
 * message ("Stage already in progress — task abc, started 12s ago").
 *
 * Note: this is OPTIMISTIC checking. Between this call and the
 * subsequent createTask() there's a tiny race window. Two callers within
 * ~50ms could both succeed. We accept this — credit ledger preflight
 * still runs per call, and the cost of a duplicate draft version is one
 * extra wasted generation, not data corruption.
 */
export async function tryAcquirePipelineLock(
  projectId: string,
  kind:      string,
): Promise<AcquireResult> {
  const existing = await getActiveStageTask(projectId, kind)
  if (!existing) return { acquired: true }

  const ageSecs = Math.round(existing.ageMs / 1000)
  const reason  =
    existing.status === "running"
      ? `Stage "${kind}" already running for this project (taskId ${existing.taskId}, ${ageSecs}s elapsed). Wait for it to finish or check /api/nova/tasks/${existing.taskId}.`
      : `Stage "${kind}" was queued ${ageSecs}s ago (taskId ${existing.taskId}) and hasn't started yet. Wait a moment and retry.`

  return { acquired: false, existing, reason }
}

/**
 * No-op release — lock state is implied by the NovaTask row's lifecycle
 * (queued/running → complete/failed/stuck). When the worker calls
 * completeTask/failTask in runner.ts, the lock effectively releases
 * because subsequent acquire-checks no longer find the task in
 * {queued, running}. Kept as a function for future Postgres advisory
 * lock backends.
 */
export async function releasePipelineLock(_projectId: string, _kind: string): Promise<void> {
  // Intentional no-op. See doc above.
  void _projectId; void _kind
}
