/**
 * Fork engine (spec §24, P2.7).
 *
 * createBranchAndSpawn() does three things in one call:
 *   1. Validates the parent session + branch cap (§24.3 — max 3 active).
 *   2. Inserts a NovaSessionBranch row.
 *   3. Spawns each requested regenerate tool with the override merged
 *      into input.context. Each spawned NovaTask carries branchId so the
 *      compare UI can group them.
 *
 * NOTE on staged-write semantics: per §24 the spec wants outputs as
 * branch-tagged NovaPendingChange rows. The current regenerate tools
 * write versions DIRECTLY (with status='draft'). We accept that gap for
 * v1 — the compare UI groups by NovaTask.branchId and renders the draft
 * versions side-by-side. Migrating regenerate tools to staged mode is
 * tracked separately.
 */

import { db } from "@/lib/db"
import type { Prisma } from "@/generated/prisma/client"

import { getTool } from "../tools/registry"
import type { Capability, ToolContext } from "../tools/types"
import { isError } from "../tools/envelope"
import { buildToolContext } from "../persistence"
import { emitEvent } from "../events"

import {
  BRANCH_HARD_CAP,
  type BranchContextOverride, type CreateBranchInput, type ForkableKind,
} from "./types"

export type ForkResult =
  | {
      ok: true
      branchId:   string
      spawned:    Array<{ kind: ForkableKind; taskId: string }>
      skipped:    Array<{ kind: ForkableKind; reason: string }>
    }
  | {
      ok: false
      reason: "cap-reached" | "session-not-found" | "no-kinds" | "tool-missing"
              | "paid-tier-required" | "insufficient-credits"
      details?: string
    }

// §24.3 — paid-tier gate. Free plan can't fork (multiplies cost).
const PAID_PLANS = new Set(["starter", "pro", "team"])

// §24.3 — per-branch credit preflight. Each spawned regenerate burns
// approximately this much; we sum per-branch and require headroom upfront
// instead of letting the spawn fail mid-run with INSUFFICIENT_CREDITS.
const APPROX_COST_PER_KIND: Record<string, number> = {
  "architecture.regenerate": 25,
  "features.regenerate":     30,
  "phases.regenerate":       20,
  "tech_design.regenerate":  25,
  "prompts.regenerate":      30,
}

/**
 * Compose the user's structured override into a single context string
 * the regenerate tool can splice into its prompt.
 */
export function composeOverrideContext(o: BranchContextOverride): string {
  const lines: string[] = []
  if (o.extraPrompt?.trim())     lines.push(o.extraPrompt.trim())
  if (o.targetAudience?.trim())  lines.push(`TARGET AUDIENCE OVERRIDE: ${o.targetAudience.trim()}`)
  if (o.techConstraints?.trim()) lines.push(`TECH CONSTRAINTS: ${o.techConstraints.trim()}`)
  if (o.excludedModules && o.excludedModules.length > 0) {
    lines.push(`EXCLUDE THESE MODULES: ${o.excludedModules.join(", ")}`)
  }
  return lines.join("\n").slice(0, 1900) // tools cap context at 2000 chars
}

export async function createBranchAndSpawn(
  input:  CreateBranchInput,
  caller: { userId: string; workspaceId: string; projectId: string },
): Promise<ForkResult> {
  if (input.kinds.length === 0) return { ok: false, reason: "no-kinds" }

  // Validate parent session exists + matches caller's scope.
  const parent = await db.novaSession.findUnique({
    where:  { id: input.parentSessionId },
    select: { id: true, projectId: true, userId: true, status: true },
  })
  if (!parent) return { ok: false, reason: "session-not-found" }
  if (parent.projectId !== caller.projectId || parent.userId !== caller.userId) {
    return { ok: false, reason: "session-not-found" }
  }

  // Cap: max 3 ACTIVE branches per parent session.
  const active = await db.novaSessionBranch.count({
    where:  { parentSessionId: parent.id, status: "exploring" },
  })
  if (active >= BRANCH_HARD_CAP) {
    return { ok: false, reason: "cap-reached", details: `${active}/${BRANCH_HARD_CAP}` }
  }

  // Community Edition: no plan or credit gate on branches.

  // Insert the branch row.
  const branch = await db.novaSessionBranch.create({
    data: {
      parentSessionId: parent.id,
      projectId:       caller.projectId,
      workspaceId:     caller.workspaceId,
      name:            input.name.trim().slice(0, 80),
      contextOverride: input.contextOverride as unknown as Prisma.InputJsonValue,
      status:          "exploring",
    },
    select: { id: true },
  })

  const overrideText = composeOverrideContext(input.contextOverride)

  // Build the synthetic ToolContext used for each spawn.
  const ctx: ToolContext = buildToolContext({
    userId:         caller.userId,
    workspaceId:    caller.workspaceId,
    projectId:      caller.projectId,
    sessionId:      parent.id,
    permissionMode: "editor",
    hitlMode:       "full-auto",
    capabilities:   ["canRead", "canWrite", "canRunAI", "canExport"] as readonly Capability[],
  })

  // Spawn each kind in parallel. Failures don't block siblings.
  const spawned: Array<{ kind: ForkableKind; taskId: string }> = []
  const skipped: Array<{ kind: ForkableKind; reason: string }> = []

  await Promise.all(input.kinds.map(async (kind) => {
    const tool = getTool(kind)
    if (!tool) { skipped.push({ kind, reason: "tool-not-registered" }); return }

    try {
      const result = await tool.execute({ context: overrideText } as Parameters<typeof tool.execute>[0], ctx)
      if (isError(result)) {
        skipped.push({ kind, reason: result.error.message })
        return
      }
      const taskId = (result.ok && typeof (result.data as { taskId?: unknown }).taskId === "string")
        ? (result.data as { taskId: string }).taskId
        : null
      if (!taskId) { skipped.push({ kind, reason: "no-taskId-returned" }); return }

      // Stamp the spawned task with branchId so the compare UI can group.
      await db.novaTask.update({
        where: { id: taskId },
        data:  { branchId: branch.id },
      }).catch(() => { /* best-effort */ })

      spawned.push({ kind, taskId })
    } catch (e) {
      skipped.push({ kind, reason: e instanceof Error ? e.message : "spawn failed" })
    }
  }))

  // Bump activity + emit event for observability.
  await db.novaSessionBranch.update({
    where: { id: branch.id },
    data:  { lastActivityAt: new Date() },
  }).catch(() => { /* best-effort */ })

  void emitEvent({
    projectId: caller.projectId,
    sessionId: parent.id,
    type:      "nova.branch.created",
    severity:  "info",
    payload: {
      branchId: branch.id,
      branchName: input.name,
      spawnedCount: spawned.length,
      skippedCount: skipped.length,
    },
  })

  return { ok: true, branchId: branch.id, spawned, skipped }
}
