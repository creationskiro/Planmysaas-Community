// ────────────────────────────────────────────────────────────────────────────
// Observability — single entry point for recording application errors.
//
//   reportError({ level, kind, error, route, userId, ... })
//
// Deduplicates by fingerprint (upsert), increments `occurrences`, and for
// newly-seen errors fires a best-effort admin email. Never throws.
// ────────────────────────────────────────────────────────────────────────────

import crypto from "crypto"
import { db } from "@/lib/db"

export type ReportLevel = "error" | "warn" | "info"
export type ReportKind = "client" | "server" | "api" | "job" | "webhook"

export interface ReportInput {
  level?: ReportLevel
  kind?: ReportKind
  error?: unknown            // an Error, string, or anything thrown
  message?: string           // explicit message (used if error is falsy)
  name?: string
  stack?: string
  digest?: string
  route?: string
  url?: string
  method?: string
  statusCode?: number
  durationMs?: number
  userId?: string | null
  workspaceId?: string | null
  projectId?: string | null
  userAgent?: string | null
  meta?: Record<string, any>
}

interface NormalisedReport {
  level: ReportLevel
  kind: ReportKind
  message: string
  name: string
  stack: string | null
  digest: string | null
  route: string | null
  url: string | null
  method: string | null
  statusCode: number | null
  durationMs: number | null
  userId: string | null
  workspaceId: string | null
  projectId: string | null
  userAgent: string | null
  meta: Record<string, any> | null
  fingerprint: string
}

// Pull message/name/stack from anything thrown.
function extractError(err: unknown): { message: string; name: string; stack: string | null } {
  if (err instanceof Error) {
    return { message: err.message || "Unknown error", name: err.name || "Error", stack: err.stack ?? null }
  }
  if (typeof err === "string") return { message: err, name: "Error", stack: null }
  try {
    return { message: JSON.stringify(err), name: "Error", stack: null }
  } catch {
    return { message: "Unknown error", name: "Error", stack: null }
  }
}

// Stable-ish fingerprint so the same bug hitting 100 users creates 1 row.
// Keyed on: kind + route + message-prefix + first stack line.
function fingerprintOf(r: NormalisedReport): string {
  const stackTop = (r.stack ?? "").split("\n").slice(1, 3).join("|").trim()
  const sig = [r.kind, r.route ?? "", r.name, r.message.slice(0, 120), stackTop].join("::")
  return crypto.createHash("sha256").update(sig).digest("hex").slice(0, 40)
}

function normalise(input: ReportInput): NormalisedReport {
  const { message: errMsg, name: errName, stack: errStack } = extractError(input.error)
  const r: NormalisedReport = {
    level: input.level ?? "error",
    kind: input.kind ?? "server",
    message: (input.message ?? errMsg ?? "Unknown error").slice(0, 2000),
    name: (input.name ?? errName ?? "Error").slice(0, 120),
    stack: (input.stack ?? errStack ?? null)?.slice(0, 8000) ?? null,
    digest: input.digest ?? null,
    route: input.route ?? null,
    url: input.url ?? null,
    method: input.method ?? null,
    statusCode: input.statusCode ?? null,
    durationMs: input.durationMs ?? null,
    userId: input.userId ?? null,
    workspaceId: input.workspaceId ?? null,
    projectId: input.projectId ?? null,
    userAgent: input.userAgent?.slice(0, 400) ?? null,
    meta: input.meta ?? null,
    fingerprint: "",
  }
  r.fingerprint = fingerprintOf(r)
  return r
}

/**
 * Record an error. Returns the DB row (or null on failure). Never throws —
 * observability should never take down the path that invoked it.
 */
export async function reportError(input: ReportInput): Promise<{ id: string; isNew: boolean } | null> {
  try {
    const r = normalise(input)
    const now = new Date()

    // Does this fingerprint already exist? Upsert-like, but we want to know
    // "isNew" so we can decide to email admins.
    const existing = await db.errorReport.findUnique({
      where: { fingerprint: r.fingerprint },
      select: { id: true, status: true },
    })

    let isNew = false
    let id: string
    if (!existing) {
      const created = await db.errorReport.create({
        data: {
          level: r.level,
          kind: r.kind,
          fingerprint: r.fingerprint,
          message: r.message,
          name: r.name,
          stack: r.stack,
          digest: r.digest,
          route: r.route,
          url: r.url,
          method: r.method,
          statusCode: r.statusCode,
          durationMs: r.durationMs,
          userId: r.userId,
          workspaceId: r.workspaceId,
          projectId: r.projectId,
          userAgent: r.userAgent,
          meta: r.meta as any,
          firstSeenAt: now,
          lastSeenAt: now,
        },
        select: { id: true },
      })
      id = created.id
      isNew = true
    } else {
      const updated = await db.errorReport.update({
        where: { id: existing.id },
        data: {
          occurrences: { increment: 1 },
          lastSeenAt: now,
          // If it was previously resolved and is now happening again, flip
          // back to "new" so it re-appears at the top of the admin feed.
          status: existing.status === "fixed" || existing.status === "ignored" ? "new" : existing.status,
        },
        select: { id: true },
      })
      id = updated.id
      // Only treat as "new for notification" if it used to be resolved.
      isNew = existing.status === "fixed" || existing.status === "ignored"
    }

    // Fire-and-forget admin notification on new reports.
    if (isNew) {
      ;(async () => {
        try {
          const { notifyAdminOfError } = await import("./notify-admin")
          await notifyAdminOfError({ ...r, id })
        } catch (err: any) {
          // Never throw from the reporter.
          // eslint-disable-next-line no-console
          console.error("[observability] admin notify failed:", err?.message)
        }
      })()
    }

    // Fire-and-forget user acknowledgement — sends "we caught your error"
    // exactly once per (error, user). On retries the upsert no-ops because
    // ackEmailedAt is already stamped. Only fires when we actually know
    // who the user is.
    if (r.userId) {
      ;(async () => {
        try {
          const { sendAckEmailIfFirstHit } = await import("./notify-user")
          await sendAckEmailIfFirstHit({
            errorReportId: id,
            errorFingerprint: r.fingerprint,
            userId: r.userId as string,
            route: r.route ?? null,
            occurredAt: now,
          })
        } catch (err: any) {
          // eslint-disable-next-line no-console
          console.error("[observability] user ack email failed:", err?.message)
        }
      })()
    }

    return { id, isNew }
  } catch (err: any) {
    // Last resort — we couldn't even write the report. Log locally.
    // eslint-disable-next-line no-console
    console.error("[observability] reportError failed:", err?.message, input)
    return null
  }
}

/**
 * Mark an error as intentionally swallowed (fire-and-forget side-effect
 * failed but the caller chose to continue). Use this INSTEAD of
 * `.catch(() => {})` when the failure is expected/recoverable but you
 * still want a record.
 *
 * Categories (ARCH §4.6):
 *   1. **OK to silent-swallow** — `findUnique` returning null, clipboard
 *      writes, optimistic UI updates. Use plain `.catch(() => null)`.
 *   2. **Should-log-and-continue** — fire-and-forget side-effects that
 *      matter but shouldn't block (audit log writes, lifecycle emails,
 *      analytics pings). Use this helper.
 *   3. **Never swallow** — critical paths (auth, billing writes, credit
 *      ledger). Propagate or wrap in withAudit.
 *
 * @example
 *   notifyCreditsLow(userId).catch(err => noteSwallowed("notify-credits-low", err, { userId }))
 */
export function noteSwallowed(
  reason: string,
  err: unknown,
  context?: Pick<ReportInput, "userId" | "workspaceId" | "projectId" | "route" | "meta">,
): void {
  // Console first so devs see it immediately during dev.
  // eslint-disable-next-line no-console
  console.warn(`[swallowed] ${reason}:`, err instanceof Error ? err.message : String(err))
  // Best-effort observability write. Never throws.
  reportError({
    level:       "warn",
    kind:        "server",
    name:        "SwallowedError",
    error:       err,
    message:     `[swallowed] ${reason}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500),
    userId:      context?.userId      ?? undefined,
    workspaceId: context?.workspaceId ?? undefined,
    projectId:   context?.projectId   ?? undefined,
    route:       context?.route       ?? undefined,
    meta:        { reason, ...(context?.meta ?? {}) },
  }).catch(() => null)
}
