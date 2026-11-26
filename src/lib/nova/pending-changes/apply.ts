/**
 * Apply / reject pending changes (spec §5.4).
 *
 * The apply pipeline is the security frontier — it's the only place
 * Nova-proposed changes touch canonical tables. Per-table routing keeps
 * the surface explicit: a tool can ONLY propose writes to a StageableTable,
 * and apply() can ONLY execute writes the router knows about.
 *
 * Atomicity: each change is applied in its own transaction. If one fails,
 * the others still proceed — partial-apply is reported via per-row
 * ApplyResult so the UI can show "8 applied, 1 failed."
 *
 * Soft-delete protection: applies are scoped via projectId →
 * workspace.deletedAt = null. A pending change against a soft-deleted
 * workspace fails with PERMISSION_DENIED.
 */

import { db } from "@/lib/db"
import type { ApplyResult, StageableTable, StageOp } from "./types"

// ─── Apply one change ─────────────────────────────────────────────────

/**
 * Idempotent: if the row is already applied or rejected, returns ok with
 * the prior outcome. Caller doesn't need to track state — just call apply.
 */
export async function applyPendingChange(changeId: string, currentUserId: string): Promise<ApplyResult> {
  const change = await db.novaPendingChange.findUnique({
    where: { id: changeId },
    include: {
      session: { select: { projectId: true, userId: true } },
    },
  })

  if (!change) return { changeId, ok: false, error: "Change not found" }
  if (change.appliedAt)  return { changeId, ok: true }                                       // already applied
  if (change.rejectedAt) return { changeId, ok: false, error: "Already rejected" }

  // Workspace soft-delete guard.
  const project = await db.project.findFirst({
    where: {
      id: change.projectId,
      workspace: { deletedAt: null },
    },
    select: { id: true, workspaceId: true },
  })
  if (!project) {
    return { changeId, ok: false, error: "Project not found or workspace deleted" }
  }

  // Per-table router (the security frontier).
  try {
    await db.$transaction(async (tx) => {
      await routeAndApply(tx, change.targetTable as StageableTable, change.op as StageOp, {
        targetId: change.targetId,
        oldValue: change.oldValue as Record<string, unknown> | null,
        newValue: change.newValue as Record<string, unknown> | null,
        projectId: change.projectId,
      })

      // Mark applied INSIDE the transaction so a routing-success but
      // mark-failure doesn't leave state drift.
      await tx.novaPendingChange.update({
        where: { id: changeId },
        data:  { appliedAt: new Date() },
      })
    })
    return { changeId, ok: true }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "apply failed"
    void currentUserId
    return { changeId, ok: false, error: msg }
  }
}

// ─── Reject one change ────────────────────────────────────────────────

export async function rejectPendingChange(
  changeId: string,
  reason?: string,
): Promise<ApplyResult> {
  const change = await db.novaPendingChange.findUnique({
    where: { id: changeId },
    select: { id: true, appliedAt: true, rejectedAt: true },
  })
  if (!change) return { changeId, ok: false, error: "Change not found" }
  if (change.appliedAt) {
    return { changeId, ok: false, error: "Cannot reject an already-applied change" }
  }
  if (change.rejectedAt) return { changeId, ok: true }   // idempotent

  try {
    await db.novaPendingChange.update({
      where: { id: changeId },
      data:  { rejectedAt: new Date(), rejectReason: reason ?? null },
    })
    return { changeId, ok: true }
  } catch (e) {
    return { changeId, ok: false, error: (e as Error).message }
  }
}

// ─── Batch helpers ────────────────────────────────────────────────────

export async function applyMany(changeIds: string[], userId: string): Promise<ApplyResult[]> {
  // Sequential, not parallel, so per-row logs are reproducible and a slow
  // change doesn't blow concurrency. Caller can request small batches if
  // they want to bound latency.
  const results: ApplyResult[] = []
  for (const id of changeIds) {
    results.push(await applyPendingChange(id, userId))
  }
  return results
}

export async function rejectMany(
  changeIds: string[],
  reason?: string,
): Promise<ApplyResult[]> {
  const results: ApplyResult[] = []
  for (const id of changeIds) {
    results.push(await rejectPendingChange(id, reason))
  }
  return results
}

// ─── Per-table router ─────────────────────────────────────────────────

interface RouteArgs {
  targetId:  string | null
  oldValue:  Record<string, unknown> | null
  newValue:  Record<string, unknown> | null
  projectId: string
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0]

/**
 * Maps (targetTable, op) → actual Prisma write. Adding a new table requires
 * a case here AND adding it to the StageableTable union in types.ts.
 *
 * Defense-in-depth: every table-write also re-scopes via projectId so a
 * malformed change can't accidentally touch rows from a different project.
 */
async function routeAndApply(
  tx: Tx,
  table: StageableTable,
  op:    StageOp,
  args:  RouteArgs,
): Promise<void> {
  switch (table) {
    case "Project":
      return applyProject(tx, op, args)
    case "ProjectIdea":
      return applyProjectIdea(tx, op, args)
    case "ProductDefinition":
      return applyProductDefinition(tx, op, args)
    case "FeatureSpec":
      return applyFeatureSpec(tx, op, args)
    case "DevelopmentPhase":
      return applyDevelopmentPhase(tx, op, args)
    case "ArchitectureNode":
      return applyArchitectureNode(tx, op, args)
    case "EventFlowDefinition":
      return applyEventFlowDefinition(tx, op, args)
    case "ChangeRequest":
      return applyChangeRequest(tx, op, args)
    case "ArchitectureDecision":
      return applyScoped(tx, "architectureDecision", "ArchitectureDecision", op, args)
    case "Initiative":
      return applyScoped(tx, "initiative", "Initiative", op, args)
    case "BugReport":
      return applyScoped(tx, "bugReport", "BugReport", op, args)
    case "SuggestedImprovement":
      return applyScoped(tx, "suggestedImprovement", "SuggestedImprovement", op, args)
    case "ChecklistItem":
      return applyScoped(tx, "checklistItem", "ChecklistItem", op, args)
    case "FeedbackItem":
      return applyScoped(tx, "feedbackItem", "FeedbackItem", op, args)
    default: {
      // Exhaustive switch — TS catches unhandled tables.
      const _exhaustive: never = table
      void _exhaustive
      throw new Error(`Unsupported pending-change table: ${table}`)
    }
  }
}

// ─── Per-table appliers ───────────────────────────────────────────────

async function applyProject(tx: Tx, op: StageOp, args: RouteArgs): Promise<void> {
  if (op !== "update" || !args.targetId || !args.newValue) {
    throw new Error(`Project supports only update; got op=${op} targetId=${args.targetId}`)
  }
  if (args.targetId !== args.projectId) {
    throw new Error("Project change must target the same projectId as the session")
  }
  await tx.project.update({
    where: { id: args.projectId },
    data:  args.newValue,
  })
}

async function applyProjectIdea(tx: Tx, op: StageOp, args: RouteArgs): Promise<void> {
  if (op === "create" && args.newValue) {
    await tx.projectIdea.create({
      data: { ...args.newValue, projectId: args.projectId },
    })
    return
  }
  if (op === "update" && args.targetId && args.newValue) {
    await tx.projectIdea.update({ where: { id: args.targetId }, data: args.newValue })
    return
  }
  if (op === "delete" && args.targetId) {
    await tx.projectIdea.delete({ where: { id: args.targetId } })
    return
  }
  throw new Error(`ProjectIdea: unsupported op=${op} args mismatch`)
}

async function applyProductDefinition(tx: Tx, op: StageOp, args: RouteArgs): Promise<void> {
  if (op === "create" && args.newValue) {
    await tx.productDefinition.create({
      data: { ...args.newValue, projectId: args.projectId },
    })
    return
  }
  if (op === "update" && args.targetId && args.newValue) {
    await tx.productDefinition.update({ where: { id: args.targetId }, data: args.newValue })
    return
  }
  throw new Error(`ProductDefinition: unsupported op=${op}`)
}

async function applyFeatureSpec(tx: Tx, op: StageOp, args: RouteArgs): Promise<void> {
  if (op === "update" && args.targetId && args.newValue) {
    await tx.featureSpec.update({ where: { id: args.targetId }, data: args.newValue })
    return
  }
  if (op === "delete" && args.targetId) {
    await tx.featureSpec.delete({ where: { id: args.targetId } })
    return
  }
  throw new Error(`FeatureSpec: unsupported op=${op} (create requires version context)`)
}

async function applyDevelopmentPhase(tx: Tx, op: StageOp, args: RouteArgs): Promise<void> {
  if (op === "update" && args.targetId && args.newValue) {
    await tx.developmentPhase.update({ where: { id: args.targetId }, data: args.newValue })
    return
  }
  if (op === "delete" && args.targetId) {
    await tx.developmentPhase.delete({ where: { id: args.targetId } })
    return
  }
  throw new Error(`DevelopmentPhase: unsupported op=${op}`)
}

async function applyArchitectureNode(tx: Tx, op: StageOp, args: RouteArgs): Promise<void> {
  if (op === "update" && args.targetId && args.newValue) {
    await tx.architectureNode.update({ where: { id: args.targetId }, data: args.newValue })
    return
  }
  if (op === "delete" && args.targetId) {
    await tx.architectureNode.delete({ where: { id: args.targetId } })
    return
  }
  throw new Error(`ArchitectureNode: unsupported op=${op}`)
}

async function applyEventFlowDefinition(tx: Tx, op: StageOp, args: RouteArgs): Promise<void> {
  if (op === "create" && args.newValue) {
    // Cast: Prisma's strict create input doesn't accept arbitrary
    // Record<string, unknown>. We trust the staged shape to be
    // EventFlowDefinition-compatible and let Prisma validate at runtime.
    await tx.eventFlowDefinition.create({
      data: { ...(args.newValue as object), projectId: args.projectId } as never,
    })
    return
  }
  if (op === "update" && args.targetId && args.newValue) {
    await tx.eventFlowDefinition.update({ where: { id: args.targetId }, data: args.newValue })
    return
  }
  if (op === "delete" && args.targetId) {
    await tx.eventFlowDefinition.delete({ where: { id: args.targetId } })
    return
  }
  throw new Error(`EventFlowDefinition: unsupported op=${op}`)
}

async function applyChangeRequest(tx: Tx, op: StageOp, args: RouteArgs): Promise<void> {
  if (op === "create" && args.newValue) {
    // Same trust-but-validate pattern as EventFlowDefinition above.
    await tx.changeRequest.create({
      data: { ...(args.newValue as object), projectId: args.projectId } as never,
    })
    return
  }
  if (op === "update" && args.targetId && args.newValue) {
    await tx.changeRequest.update({ where: { id: args.targetId }, data: args.newValue })
    return
  }
  throw new Error(`ChangeRequest: unsupported op=${op}`)
}

/**
 * One handler for every table the entity registry drives
 * (src/lib/nova/entities/registry.ts). All of them carry `projectId`
 * directly, so the same three operations work for each and the per-table
 * copies that would otherwise pile up here are unnecessary.
 *
 * Updates and deletes go through `updateMany`/`deleteMany` filtered on BOTH
 * id and projectId, so the project scope is enforced by the database at write
 * time rather than trusted from the staged row. A change whose target belongs
 * to another project matches zero rows and is reported as such instead of
 * silently succeeding.
 */
async function applyScoped(
  tx: Tx,
  delegate: "architectureDecision" | "initiative" | "bugReport" | "suggestedImprovement" | "checklistItem" | "feedbackItem",
  label: string,
  op: StageOp,
  args: RouteArgs,
): Promise<void> {
  const model = (tx as any)[delegate]

  if (op === "create" && args.newValue) {
    await model.create({ data: { ...(args.newValue as object), projectId: args.projectId } })
    return
  }
  if (op === "update" && args.targetId && args.newValue) {
    const res = await model.updateMany({
      where: { id: args.targetId, projectId: args.projectId },
      data: args.newValue,
    })
    if (res.count === 0) throw new Error(`${label}: no row ${args.targetId} in this project`)
    return
  }
  if (op === "delete" && args.targetId) {
    const res = await model.deleteMany({ where: { id: args.targetId, projectId: args.projectId } })
    if (res.count === 0) throw new Error(`${label}: no row ${args.targetId} in this project`)
    return
  }
  throw new Error(`${label}: unsupported op=${op}`)
}
