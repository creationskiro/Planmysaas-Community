/**
 * NovaEvent emit helper (spec §9 + §29.6).
 *
 * Central writer for `NovaEvent` rows. Replaces the inline event-emit
 * code that was duplicated across auto-critic.ts (and would have been
 * duplicated in runner.ts, lessons, permissions, etc.).
 *
 * Design:
 *   - Best-effort — never throws (a DB blip on logging shouldn't kill
 *     the user's chat turn).
 *   - Cheap — single insert per call, no transactions.
 *   - The SSE stream endpoint at /api/nova/projects/[id]/events/stream
 *     polls this table every 2s and emits new rows to connected clients.
 *
 * Event type naming convention: `nova.<domain>.<verb>` where domain is
 * one of: session | turn | task | tool | permission | lesson | critic |
 * sentinel | mcp.  Verbs are present-tense: started, complete, failed,
 * called, denied, captured, flagged, suspended.
 */

import { db } from "@/lib/db"
import { Prisma } from "@/generated/prisma/client"

// ─── Strict event-type union ──────────────────────────────────────────

/**
 * The full vocabulary of NovaEvent.type values. Keeping this as a
 * literal union (not just `string`) lets call sites get autocomplete +
 * catch typos at boot. Adding a new type = add a string here.
 */
export type NovaEventType =
  // Session lifecycle
  | "nova.session.started"
  | "nova.session.ended"
  | "nova.session.compacted"
  // Tasks
  | "nova.task.queued"
  | "nova.task.started"
  | "nova.task.complete"
  | "nova.task.failed"
  | "nova.task.stuck"
  // Tools
  | "nova.tool.called"
  | "nova.tool.errored"
  | "nova.tool.recovered"
  // Permissions
  | "nova.permission.denied"
  | "nova.permission.asked"
  // Suspension / approval
  | "nova.suspended"
  | "nova.resumed"
  // Lessons
  | "nova.lesson.captured"
  // Critic decisions (spec §21)
  | "nova.critic.proceed"
  | "nova.critic.refine"
  | "nova.critic.pivot"
  | "nova.critic.failed"
  | "nova.critic.unparsed"
  // Sentinel watchdog (spec §23 — wired in P2.6, schema ready now)
  | "nova.sentinel.flagged"
  // User-defined hooks (spec §3.2, P2.4)
  | "nova.hook.fired"
  | "nova.hook.failed"
  // MCP server calls (external clients hitting our publish endpoint)
  | "nova.mcp.called"
  | "nova.mcp.degraded"
  // Branch exploration (spec §24, P2.7)
  | "nova.branch.created"
  | "nova.branch.archived"
  | "nova.branch.merged"

export type NovaEventSeverity = "info" | "warning" | "error"

export interface EmitEventArgs {
  projectId:  string
  type:       NovaEventType
  severity:   NovaEventSeverity
  payload:    Record<string, unknown>
  /** Optional links — surfaced in UI as deep-link chips. */
  sessionId?: string
  taskId?:    string
}

/**
 * Insert one NovaEvent row. Best-effort — logs on failure, never throws.
 *
 * Caller doesn't await unless they need ordering. For most fire-and-forget
 * cases use `void emitEvent({...})`.
 */
export async function emitEvent(args: EmitEventArgs): Promise<void> {
  try {
    await db.novaEvent.create({
      data: {
        projectId: args.projectId,
        type:      args.type,
        severity:  args.severity,
        payload:   args.payload as Prisma.InputJsonValue,
        ...(args.sessionId ? { sessionId: args.sessionId } : {}),
        ...(args.taskId    ? { taskId:    args.taskId    } : {}),
      },
    })
  } catch (e) {
    console.warn("[nova/events] emit failed:", (e as Error).message, "type:", args.type)
  }
}

// ─── Read helpers (used by SSE stream + activity log endpoint) ────────

export interface ListEventsArgs {
  projectId: string
  /** Cursor — return events strictly newer than this createdAt. */
  sinceMs?:  number
  /** Hard cap on rows per call. Default 50. */
  limit?:    number
  /** Optional severity filter. */
  severity?: NovaEventSeverity
  /** Optional type prefix filter (e.g. "nova.task." for task-only). */
  typePrefix?: string
}

export interface NovaEventRow {
  id:        string
  projectId: string
  sessionId: string | null
  taskId:    string | null
  type:      string
  severity:  string
  payload:   unknown
  createdAt: Date
}

/**
 * Newest-first when no cursor; oldest-first when paginating with sinceMs
 * (so the SSE stream can append in chronological order).
 */
export async function listEvents(args: ListEventsArgs): Promise<NovaEventRow[]> {
  const limit = args.limit ?? 50
  const cursorDate = args.sinceMs ? new Date(args.sinceMs) : null

  return db.novaEvent.findMany({
    where: {
      projectId: args.projectId,
      ...(cursorDate ? { createdAt: { gt: cursorDate } } : {}),
      ...(args.severity ? { severity: args.severity } : {}),
      ...(args.typePrefix ? { type: { startsWith: args.typePrefix } } : {}),
    },
    orderBy: { createdAt: cursorDate ? "asc" : "desc" },
    take: limit,
    select: {
      id: true, projectId: true, sessionId: true, taskId: true,
      type: true, severity: true, payload: true, createdAt: true,
    },
  }).catch(() => [])
}
