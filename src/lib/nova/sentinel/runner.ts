/**
 * Sentinel runner (spec §23, P2.6).
 *
 * Takes a worker output + project context, runs every cheap-tier check,
 * persists each flag as a NovaSentinelFlag row + emits one
 * nova.sentinel.flagged event per flag.
 *
 * Returns the flags so the caller (auto-critic) can downgrade a PROCEED
 * decision to REFINE when there's a high-severity flag.
 */

import { db } from "@/lib/db"
import type { Prisma } from "@/generated/prisma/client"

import { checkNanInf, checkSchemaValidity, checkStageConsistency } from "./checks"
import type { SentinelFlag, SentinelInput } from "./checks"
import { emitEvent } from "../events"
import { runUserHooks } from "../hooks/runner"

export interface RunSentinelArgs {
  taskId:       string
  kind:         string
  projectId:    string
  workspaceId:  string
  sessionId?:   string
  userId?:      string
  workerOutput: Record<string, unknown>
}

export interface SentinelResult {
  flags:           SentinelFlag[]
  highSeverity:    number
  mediumSeverity:  number
  lowSeverity:     number
}

export async function runSentinelForRegen(args: RunSentinelArgs): Promise<SentinelResult> {
  const input: SentinelInput = {
    kind:         args.kind,
    workerOutput: args.workerOutput,
    projectId:    args.projectId,
  }

  // Cheap, sync checks first.
  const flags: SentinelFlag[] = [
    ...checkSchemaValidity(input),
    ...checkNanInf(input),
  ]

  // Project-scoped DB-touching check.
  try {
    flags.push(...await checkStageConsistency(input))
  } catch (e) {
    console.warn("[sentinel] stage_consistency check failed:", (e as Error).message)
  }

  // Persist + emit one event per flag.
  for (const f of flags) {
    await db.novaSentinelFlag.create({
      data: {
        projectId: args.projectId,
        taskId:    args.taskId,
        ...(args.sessionId ? { sessionId: args.sessionId } : {}),
        check:     f.check,
        severity:  f.severity,
        message:   f.message,
        evidence:  (f.evidence ?? {}) as Prisma.InputJsonValue,
      },
    }).catch(e => console.warn("[sentinel] flag persist failed:", (e as Error).message))

    void emitEvent({
      projectId: args.projectId,
      sessionId: args.sessionId,
      taskId:    args.taskId,
      type:      "nova.sentinel.flagged",
      severity:  f.severity === "high" ? "error" : f.severity === "medium" ? "warning" : "info",
      payload: {
        check:    f.check,
        severity: f.severity,
        message:  f.message,
        kind:     args.kind,
        ...(f.evidence ? { evidence: f.evidence } : {}),
      },
    })

    // P2.4 — fan to user hooks (sandboxed). Best-effort.
    void runUserHooks(
      "onSentinelFlag",
      {
        check:    f.check,
        severity: f.severity,
        message:  f.message,
        kind:     args.kind,
        taskId:   args.taskId,
        ...(f.evidence ? { evidence: f.evidence } : {}),
      },
      {
        workspaceId: args.workspaceId,
        projectId:   args.projectId,
        sessionId:   args.sessionId,
        userId:      args.userId,
      },
    ).catch(() => { /* best-effort */ })
  }

  let high = 0, med = 0, low = 0
  for (const f of flags) {
    if (f.severity === "high")   high++
    else if (f.severity === "medium") med++
    else                              low++
  }
  return { flags, highSeverity: high, mediumSeverity: med, lowSeverity: low }
}
