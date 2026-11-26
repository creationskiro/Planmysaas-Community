/**
 * Branch repo: list / get / archive helpers (spec §24, P2.7).
 *
 * The fork engine (fork.ts) handles creation. This module covers the
 * read paths the API + UI need, plus the archive sweep used by the
 * 7-day auto-cleanup helper.
 */

import { db } from "@/lib/db"

import { emitEvent } from "../events"
import {
  BRANCH_AUTO_ARCHIVE_DAYS,
  type BranchContextOverride, type BranchSummary,
} from "./types"

// ─── List ─────────────────────────────────────────────────────────────

/**
 * All branches under a session. Includes per-branch task counts so the
 * UI can show progress without N+1 queries.
 */
export async function listBranchesForSession(parentSessionId: string): Promise<BranchSummary[]> {
  return _listBranches({ parentSessionId })
}

/** Project-wide list — every branch across every session of the project. */
export async function listBranchesForProject(projectId: string): Promise<BranchSummary[]> {
  return _listBranches({ projectId })
}

async function _listBranches(filter: { parentSessionId?: string; projectId?: string }): Promise<BranchSummary[]> {
  const rows = await db.novaSessionBranch.findMany({
    where:   filter,
    orderBy: { createdAt: "desc" },
  })
  if (rows.length === 0) return []

  const ids = rows.map(r => r.id)
  const taskAgg = await db.novaTask.groupBy({
    by:    ["branchId", "status"],
    where: { branchId: { in: ids } },
    _count: { _all: true },
  })

  const counts = new Map<string, { total: number; complete: number }>()
  for (const r of taskAgg) {
    const key = r.branchId ?? ""
    const cur = counts.get(key) ?? { total: 0, complete: 0 }
    cur.total += r._count._all
    if (r.status === "complete") cur.complete += r._count._all
    counts.set(key, cur)
  }

  return rows.map(r => ({
    id:              r.id,
    parentSessionId: r.parentSessionId,
    projectId:       r.projectId,
    workspaceId:     r.workspaceId,
    name:            r.name,
    contextOverride: (r.contextOverride ?? {}) as unknown as BranchContextOverride,
    status:          r.status as BranchSummary["status"],
    archivedReason:  r.archivedReason ?? null,
    createdAt:       r.createdAt.toISOString(),
    archivedAt:      r.archivedAt?.toISOString() ?? null,
    lastActivityAt:  r.lastActivityAt.toISOString(),
    taskCount:       counts.get(r.id)?.total    ?? 0,
    completedCount:  counts.get(r.id)?.complete ?? 0,
  }))
}

export async function getBranch(branchId: string): Promise<BranchSummary | null> {
  const r = await db.novaSessionBranch.findUnique({ where: { id: branchId } })
  if (!r) return null
  const counts = await db.novaTask.groupBy({
    by:     ["status"],
    where:  { branchId: r.id },
    _count: { _all: true },
  }).catch(() => [])
  let total = 0, complete = 0
  for (const c of counts) { total += c._count._all; if (c.status === "complete") complete += c._count._all }
  return {
    id:              r.id,
    parentSessionId: r.parentSessionId,
    projectId:       r.projectId,
    workspaceId:     r.workspaceId,
    name:            r.name,
    contextOverride: (r.contextOverride ?? {}) as unknown as BranchContextOverride,
    status:          r.status as BranchSummary["status"],
    archivedReason:  r.archivedReason ?? null,
    createdAt:       r.createdAt.toISOString(),
    archivedAt:      r.archivedAt?.toISOString() ?? null,
    lastActivityAt:  r.lastActivityAt.toISOString(),
    taskCount:       total,
    completedCount:  complete,
  }
}

// ─── Archive ──────────────────────────────────────────────────────────

export async function archiveBranch(
  branchId: string,
  reason:   "merged" | "user-discarded" | "auto-7d-idle",
): Promise<boolean> {
  const r = await db.novaSessionBranch.findUnique({
    where:  { id: branchId },
    select: { id: true, projectId: true, status: true },
  })
  if (!r || r.status === "archived") return false

  await db.novaSessionBranch.update({
    where: { id: r.id },
    data:  {
      status:         "archived",
      archivedAt:     new Date(),
      archivedReason: reason,
    },
  })

  void emitEvent({
    projectId: r.projectId,
    type:      reason === "merged" ? "nova.branch.merged" : "nova.branch.archived",
    severity:  "info",
    payload:   { branchId: r.id, reason },
  })

  return true
}

/**
 * Janitor sweep — archive branches with no activity for >= 7 days.
 * Returns the count archived. Safe to call from any cron / health probe.
 */
export async function archiveIdleBranches(): Promise<number> {
  const cutoff = new Date(Date.now() - BRANCH_AUTO_ARCHIVE_DAYS * 24 * 60 * 60 * 1000)
  const stale = await db.novaSessionBranch.findMany({
    where:  { status: "exploring", lastActivityAt: { lt: cutoff } },
    select: { id: true, projectId: true },
  })
  if (stale.length === 0) return 0

  await db.novaSessionBranch.updateMany({
    where: { id: { in: stale.map(s => s.id) } },
    data:  {
      status:         "archived",
      archivedAt:     new Date(),
      archivedReason: "auto-7d-idle",
    },
  })

  // Best-effort fan-out emit (cheap; one row per branch).
  for (const s of stale) {
    void emitEvent({
      projectId: s.projectId,
      type:      "nova.branch.archived",
      severity:  "info",
      payload:   { branchId: s.id, reason: "auto-7d-idle" },
    })
  }

  return stale.length
}

/**
 * Compare-view payload: for each task in a branch, return the kind +
 * status + output snapshot so the UI can render side-by-side without
 * extra round-trips.
 */
export interface BranchCompareItem {
  taskId:     string
  kind:       string
  status:     string
  output:     unknown        // worker's output JSON
  finishedAt: string | null
  costUsd:    number | null
}

export async function getBranchCompareItems(branchId: string): Promise<BranchCompareItem[]> {
  const tasks = await db.novaTask.findMany({
    where:   { branchId },
    orderBy: { createdAt: "asc" },
    select:  { id: true, kind: true, status: true, output: true, finishedAt: true, costUsd: true },
  })
  return tasks.map(t => ({
    taskId:     t.id,
    kind:       t.kind,
    status:     t.status,
    output:     t.output as unknown,
    finishedAt: t.finishedAt?.toISOString() ?? null,
    costUsd:    t.costUsd ?? null,
  }))
}

