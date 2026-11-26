/**
 * Auto-Refine (spec §21.2 — REFINE branch of the Critic decision tree, P2.5).
 *
 * When the Critic returns `action: "REFINE"` we don't surface to the user —
 * we automatically respawn the same regenerate tool with the Critic's
 * `refinementHint` injected into the prompt context.
 *
 * Anti-loop guard: max 2 refines per stage per session (refineCount on
 * NovaTask). Past attempts are summarised into the next attempt's prompt
 * via NovaTask.refineHistory so the model doesn't repeat them.
 *
 * This module is called from auto-critic.ts AFTER the critic's NovaEvent
 * has already fired. Side-effects only — never blocks the original worker.
 */

import { db } from "@/lib/db"
import { Prisma } from "@/generated/prisma/client"

import { getTool } from "../tools/registry"
import type { Capability, ToolContext } from "../tools/types"
import { isError } from "../tools/envelope"
import { emitEvent } from "../events"
import { buildToolContext } from "../persistence"

const MAX_REFINES = 2

export interface TriggerRefineArgs {
  originalTaskId:  string
  refinementHint:  string
  qualityScore:    number
  /** The kind/name of the tool to re-call (e.g. "architecture.regenerate"). */
  kind:            string
  userId:          string
  workspaceId:     string
  projectId:       string
  parentSessionId?: string
}

export type RefineOutcome =
  | { ran: true;  newTaskId: string; depth: number }
  | { ran: false; reason: "max-refines-reached" | "tool-not-found" | "tool-rejected" | "invalid-task"; details?: string }

export async function triggerRefineForRegen(args: TriggerRefineArgs): Promise<RefineOutcome> {
  const original = await db.novaTask.findUnique({
    where: { id: args.originalTaskId },
    select: { id: true, refineCount: true, refineHistory: true, input: true },
  })
  if (!original) return { ran: false, reason: "invalid-task" }

  const currentDepth = original.refineCount ?? 0
  if (currentDepth >= MAX_REFINES) {
    void emitEvent({
      projectId: args.projectId,
      type:      "nova.critic.refine",
      severity:  "warning",
      payload: {
        taskId:        args.originalTaskId,
        kind:          args.kind,
        qualityScore:  args.qualityScore,
        rationale:     "Max refines reached — surfacing to user instead of auto-refining.",
        depth:         currentDepth,
        maxDepth:      MAX_REFINES,
      },
      taskId:    args.originalTaskId,
    })
    return { ran: false, reason: "max-refines-reached", details: `${currentDepth}/${MAX_REFINES}` }
  }

  const tool = getTool(args.kind)
  if (!tool) return { ran: false, reason: "tool-not-found", details: args.kind }

  // Build enriched context: original context + critic hint + summary of past attempts.
  const originalContext = extractOriginalContext(original.input)
  const pastSummary     = summarisePastAttempts(original.refineHistory)
  const enrichedContext = [
    originalContext,
    "",
    `--- REFINEMENT ATTEMPT ${currentDepth + 1} / ${MAX_REFINES} ---`,
    `Critic flagged the previous output (score ${args.qualityScore}/100).`,
    `Refinement hint: ${args.refinementHint}`,
    pastSummary ? `\nDo NOT repeat patterns from prior attempts:\n${pastSummary}` : "",
  ].filter(Boolean).join("\n").trim().slice(0, 1900) // tools cap context at 2000 chars

  // Build a synthetic ToolContext — capabilities default to the writer set
  // because regeneration is canRunAI work. Permission mode "editor" matches
  // the original chat session's contract.
  const ctx: ToolContext = buildToolContext({
    userId:         args.userId,
    workspaceId:    args.workspaceId,
    projectId:      args.projectId,
    sessionId:      args.parentSessionId,
    permissionMode: "editor",
    hitlMode:       "full-auto",
    capabilities:   ["canRead", "canWrite", "canRunAI", "canExport"] as readonly Capability[],
  })

  const result = await tool.execute({ context: enrichedContext } as Parameters<typeof tool.execute>[0], ctx)
  if (isError(result)) {
    return { ran: false, reason: "tool-rejected", details: result.error.message }
  }
  // The regenerate tools return { taskId, status, message } from the
  // ok-path. Pull out taskId so we can stamp depth bookkeeping.
  const newTaskId = (result.ok && result.data && typeof (result.data as { taskId?: unknown }).taskId === "string")
    ? (result.data as { taskId: string }).taskId
    : null
  if (!newTaskId) {
    return { ran: false, reason: "tool-rejected", details: "tool returned no taskId" }
  }

  // Bookkeeping: bump the new task's refineCount + push this attempt onto
  // the parent's refineHistory so future refines see it.
  const refineEntry = {
    refineDepth:    currentDepth + 1,
    parentTaskId:   args.originalTaskId,
    refinementHint: args.refinementHint,
    qualityScore:   args.qualityScore,
    spawnedAt:      new Date().toISOString(),
  }
  const newHistory: Prisma.InputJsonValue =
    [...(Array.isArray(original.refineHistory) ? original.refineHistory : []), refineEntry] as Prisma.InputJsonValue

  await db.novaTask.update({
    where: { id: newTaskId },
    data:  { refineCount: currentDepth + 1 },
  }).catch(() => { /* best-effort */ })

  await db.novaTask.update({
    where: { id: args.originalTaskId },
    data:  { refineHistory: newHistory },
  }).catch(() => { /* best-effort */ })

  void emitEvent({
    projectId: args.projectId,
    type:      "nova.critic.refine",
    severity:  "info",
    payload: {
      action:        "auto-refined",
      originalTaskId: args.originalTaskId,
      newTaskId,
      depth:         currentDepth + 1,
      maxDepth:      MAX_REFINES,
      qualityScore:  args.qualityScore,
      refinementHint: args.refinementHint,
    },
    taskId:    newTaskId,
  })

  return { ran: true, newTaskId, depth: currentDepth + 1 }
}

// ─── Helpers ──────────────────────────────────────────────────────────

function extractOriginalContext(input: Prisma.JsonValue): string {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const obj = input as Record<string, unknown>
    if (typeof obj.context === "string") return obj.context
  }
  return ""
}

function summarisePastAttempts(history: Prisma.JsonValue): string {
  if (!Array.isArray(history) || history.length === 0) return ""
  const lines: string[] = []
  for (const h of history) {
    if (h && typeof h === "object") {
      const obj = h as Record<string, unknown>
      const depth = typeof obj.refineDepth === "number" ? obj.refineDepth : "?"
      const score = typeof obj.qualityScore === "number" ? obj.qualityScore : "?"
      const hint  = typeof obj.refinementHint === "string" ? obj.refinementHint.slice(0, 200) : ""
      lines.push(`- attempt ${depth} (score ${score}/100): ${hint}`)
    }
  }
  return lines.join("\n")
}
