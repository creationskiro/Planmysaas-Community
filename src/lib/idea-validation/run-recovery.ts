/**
 * Validation runs that die, and how they come back.
 * ───────────────────────────────────────────────────────────────────────────
 * A full validation runs in the background of the web server (after()). A
 * deploy restarts that server, and this app deploys several times a day — so
 * a two-hour run was usually killed part-way. Production, 2026-10-06: a
 * Starter customer's run died at 16:14 UTC (the 62e0bd33 deploy) with one
 * section left in "running"; 5 of 30 sections were written, the 80 credits
 * charged for the interrupted section bought nothing, and the run could never
 * continue:
 *
 *   - the watchdog cron treated a "running" section as proof of life, so it
 *     never touched the run;
 *   - the founder's Retry hit the same check and got "already in progress".
 *
 * Now a run is dead when this server is not running it and nothing has moved
 * for DEAD_AFTER_MS. A dead run's interrupted sections are refunded and put
 * back to pending (or failed, if the same section keeps being interrupted),
 * and the run is resumed — by the watchdog on its own, or by the founder.
 */

import { db } from "@/lib/db"
import { refundSection } from "./section-pricing-server"

// ── Which runs this server is executing ─────────────────────────────────
// On globalThis so every route bundle in this process sees one registry.
const g = globalThis as unknown as { __pmsValidationRuns?: Map<string, number> }
const activeHere: Map<string, number> = (g.__pmsValidationRuns ??= new Map())

export function markRunActive(ideaId: string): void { activeHere.set(ideaId, Date.now()) }
export function markRunEnded(ideaId: string): void { activeHere.delete(ideaId) }
export function isRunActiveHere(ideaId: string): boolean { return activeHere.has(ideaId) }

/**
 * How long a run may sit without progress before it counts as dead when this
 * server is not running it. Longer than a deploy's overlap (the old container
 * finishes within a couple of minutes of the new one taking traffic), so a
 * run still alive in the old container is never resumed twice.
 */
export const DEAD_AFTER_MS = Number(process.env.IDEA_RUN_DEAD_AFTER_MS) || 10 * 60_000

/** The watchdog resumes on its own only recent runs; an older dead run is put
 *  back to a resumable state for the founder to continue. */
export const AUTO_RESUME_WITHIN_MS = 48 * 3600_000

/** A section interrupted this many times is marked failed instead of being
 *  retried again — something in it, not the deploy, is killing the run. */
export const MAX_INTERRUPTIONS = 3

export const ORPHAN_STATUSES = ["running", "generating"] as const

/** Pure decision, for the watchdog, the run route and the tests. */
export function isRunDead(args: { activeHere: boolean; lastActivityMs: number | null; now: number; deadAfterMs?: number }): boolean {
  if (args.activeHere) return false
  if (args.lastActivityMs === null) return true
  return args.now - args.lastActivityMs > (args.deadAfterMs ?? DEAD_AFTER_MS)
}

export interface RunLiveness {
  dead: boolean
  /** Milliseconds since the last section started or finished. */
  idleMs: number | null
  /** Sections left mid-flight. */
  orphaned: string[]
}

/** `sinceMs`: the idea row's own last change (updatedAt) — the status flip
 *  that starts a run — so a run that has not reached its first section yet is
 *  never taken for dead. */
export async function runLiveness(ideaId: string, sinceMs: number | null = null, now = Date.now()): Promise<RunLiveness> {
  const [orphans, latestStart, latestDone] = await Promise.all([
    db.ideaSection.findMany({ where: { ideaId, status: { in: [...ORPHAN_STATUSES] } }, select: { sectionKey: true } }),
    db.ideaSection.findFirst({ where: { ideaId, startedAt: { not: null } }, orderBy: { startedAt: "desc" }, select: { startedAt: true } }),
    db.ideaSection.findFirst({ where: { ideaId, completedAt: { not: null } }, orderBy: { completedAt: "desc" }, select: { completedAt: true } }),
  ])
  const last = Math.max(latestStart?.startedAt?.getTime() ?? 0, latestDone?.completedAt?.getTime() ?? 0, sinceMs ?? 0)
  const lastActivityMs = last > 0 ? last : null
  return {
    dead:     isRunDead({ activeHere: isRunActiveHere(ideaId), lastActivityMs, now }),
    idleMs:   lastActivityMs === null ? null : now - lastActivityMs,
    orphaned: orphans.map(o => o.sectionKey),
  }
}

/** How many times this section has already been interrupted, from the refunds
 *  written for it (the section row's own fields are reset when it reruns). */
async function interruptionsSoFar(ideaId: string, sectionKey: string): Promise<number> {
  return db.creditLedger.count({
    where: { note: { contains: `Idea ${ideaId} · section ${sectionKey} interrupted` } },
  }).catch(() => 0)
}

/**
 * Release the sections a dead run left mid-flight: refund what was charged for
 * each, and set it back to pending — or to failed once it has been
 * interrupted MAX_INTERRUPTIONS times. Each row is claimed with a guarded
 * update, so two callers can never refund the same interruption twice.
 */
export async function releaseOrphanedSections(args: { ideaId: string; workspaceId: string; userId: string }): Promise<{
  released: string[]; failed: string[]; refunded: number
}> {
  const orphans = await db.ideaSection.findMany({
    where:  { ideaId: args.ideaId, status: { in: [...ORPHAN_STATUSES] } },
    select: { sectionKey: true },
  })
  const released: string[] = []
  const failed: string[] = []
  let refunded = 0
  for (const { sectionKey } of orphans) {
    const before = await interruptionsSoFar(args.ideaId, sectionKey)
    const giveUp = before + 1 >= MAX_INTERRUPTIONS
    const claim = await db.ideaSection.updateMany({
      where: { ideaId: args.ideaId, sectionKey, status: { in: [...ORPHAN_STATUSES] } },
      data:  giveUp
        ? { status: "failed", errorMsg: `The run stopped ${MAX_INTERRUPTIONS} times while writing this section. Retry it from the report.`, completedAt: new Date() }
        : { status: "pending", errorMsg: null, startedAt: null, completedAt: null },
    })
    if (claim.count !== 1) continue
    try {
      refunded += await refundSection({
        workspaceId: args.workspaceId, userId: args.userId, sectionKey, ideaId: args.ideaId,
        reason: "interrupted", pipelineTier: "pro",
      })
    } catch (e) {
      console.error(`[run-recovery] refund failed for ${args.ideaId}/${sectionKey}:`, (e as Error)?.message)
    }
    ;(giveUp ? failed : released).push(sectionKey)
  }
  return { released, failed, refunded }
}
