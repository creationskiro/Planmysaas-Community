/**
 * Auto-Critic spawn after a `*.regenerate` tool succeeds (spec §6.2 + §21).
 *
 * Pattern: each generation tool's worker calls
 * `triggerCriticForRegen({...})` AFTER the new version row lands. The
 * Critic reads the project state via the Nova read tools (constrained
 * to read-only mode), evaluates the freshly-generated artifact, and
 * returns a CriticDecision { action, qualityScore, issues, ... }.
 *
 * What we DO with the decision:
 *   - PROCEED  → write a NovaEvent (info) so the UI can show "Critic OK 87/100"
 *   - REFINE   → NovaEvent (warning) — UI surfaces refinement hint
 *   - PIVOT    → NovaEvent (error) + writeLesson kind:quality_gap so future
 *                regenerate calls avoid the same failure mode
 *
 * Always non-blocking — runs INSIDE the existing background runWithLifecycle
 * worker. If the Critic itself fails (model down, parse error), we log
 * and continue — the generation already succeeded; the user gets their
 * artifact regardless.
 */

import { db } from "@/lib/db"
import { Prisma } from "@/generated/prisma/client"

import { runSubAgent } from "./run"
import type { CriticDecision } from "./types"
import { writeLesson } from "../lessons"
import { emitEvent, type NovaEventType, type NovaEventSeverity } from "../events"
import { triggerRefineForRegen } from "./auto-refine"
import { runSentinelForRegen } from "../sentinel/runner"

/**
 * Map regenerate-tool kind → human-readable stage label for the Critic
 * objective. Centralized so prompts stay consistent.
 */
const STAGE_LABEL: Record<string, string> = {
  "architecture.regenerate":   "system architecture",
  "features.regenerate":       "feature specifications",
  "phases.regenerate":         "development phase plan",
  "tech_design.regenerate":    "technical design",
  "prompts.regenerate":        "AI prompt pack",
}

export interface TriggerCriticArgs {
  /** The completed NovaTask whose output we're reviewing. */
  taskId:       string
  /** Generation tool kind (e.g. "architecture.regenerate"). */
  kind:         string
  /** Project + workspace + user context for the Critic. */
  userId:       string
  workspaceId:  string
  projectId:    string
  /** Optional parent session id — links the Critic's child session to the chat. */
  parentSessionId?: string
  /** Output payload from the worker — passed to Critic for context. */
  workerOutput: Record<string, unknown>
  /**
   * Respawn the regenerate tool on REFINE. Default true (the Nova chat tools).
   * The studio pipeline passes false: its stages already run critique →
   * refine and the deterministic consistency checks inline, before the
   * version is saved, and the regenerate tools use a lighter generator (idea
   * text only — no product definition, no spine) that wrote "draft" versions
   * which readers then picked up as newest. See lib/blueprint/current.ts.
   */
  autoRefine?:  boolean
}

/**
 * Fire-and-forget Critic spawn. Returns the CriticDecision (or null on
 * failure). Caller can ignore the return — side effects (NovaEvent +
 * NovaLesson + NovaTask metadata bump) are what matter.
 */
export async function triggerCriticForRegen(args: TriggerCriticArgs): Promise<CriticDecision | null> {
  const stageLabel = STAGE_LABEL[args.kind] ?? args.kind

  // P2.6 — Sentinel runs FIRST, before the Critic sub-agent. Cheap rule-
  // based checks that catch obvious schema drift / NaN / stage mismatch
  // without spending a model call. High-severity flags later downgrade
  // PROCEED → REFINE so we never ship broken artifacts past the gate.
  const sentinel = await runSentinelForRegen({
    taskId:       args.taskId,
    kind:         args.kind,
    projectId:    args.projectId,
    workspaceId:  args.workspaceId,
    sessionId:    args.parentSessionId,
    userId:       args.userId,
    workerOutput: args.workerOutput,
  }).catch(e => {
    console.warn("[auto-critic] sentinel run failed:", (e as Error).message)
    return { flags: [], highSeverity: 0, mediumSeverity: 0, lowSeverity: 0 }
  })

  try {
    const result = await runSubAgent({
      agentRole: "critic",
      objective:
        `Review the freshly-regenerated ${stageLabel} for this project. ` +
        `Use the *.read tools to fetch the latest version + adjacent stages. ` +
        `Return a JSON CriticDecision: action (PROCEED|REFINE|PIVOT), ` +
        `qualityScore (0-100), rationale, refinementHint (for REFINE), ` +
        `pivotDirection (for PIVOT), issues[] with severity.`,
      context: {
        userId:           args.userId,
        workspaceId:      args.workspaceId,
        projectId:        args.projectId,
        parentSessionId:  args.parentSessionId,
      },
      inputData: {
        regenerateKind:   args.kind,
        stageLabel,
        workerOutput:     args.workerOutput,
      },
      budget: { maxStepCount: 4 },
    })

    if (result.status === "failed") {
      // Log + bail. Generation itself succeeded; missing critic isn't fatal.
      console.warn(`[auto-critic] sub-agent failed for ${args.kind}:`, result.warnings.join("; "))
      void emitEvent({
        projectId: args.projectId,
        type:      "nova.critic.failed",
        severity:  "warning",
        payload:   { kind: args.kind, taskId: args.taskId, warnings: result.warnings },
        taskId:    args.taskId,
      })
      return null
    }

    const decision = result.data as CriticDecision | undefined
    if (!decision || typeof decision.action !== "string") {
      // Critic returned prose instead of JSON. Log + bail.
      console.warn(`[auto-critic] no parseable decision for ${args.kind}`)
      void emitEvent({
        projectId: args.projectId,
        type:      "nova.critic.unparsed",
        severity:  "warning",
        payload:   { kind: args.kind, taskId: args.taskId, rawOutputLen: result.output.length },
        taskId:    args.taskId,
      })
      return null
    }

    // P2.6 gate — high-severity Sentinel flags forcibly downgrade PROCEED
    // to REFINE so a broken artifact never lands as "Critic-approved".
    // The refinementHint synthesised from flags lets the auto-refine path
    // tell the model exactly what Sentinel objected to.
    if (decision.action === "PROCEED" && sentinel.highSeverity > 0) {
      const flagSummary = sentinel.flags
        .filter(f => f.severity === "high")
        .map(f => `[${f.check}] ${f.message}`)
        .join("\n")
      decision.action         = "REFINE"
      decision.refinementHint = [
        decision.refinementHint?.trim() || "",
        `Sentinel flagged ${sentinel.highSeverity} high-severity issue(s):`,
        flagSummary,
      ].filter(Boolean).join("\n\n")
      decision.qualityScore   = Math.min(decision.qualityScore, 65)
    }

    // ── Side effects per action ────────────────────────────────────────
    const eventSeverity: NovaEventSeverity =
      decision.action === "PROCEED" ? "info"    :
      decision.action === "REFINE"  ? "warning" :
      /* PIVOT */                     "error"
    const eventType: NovaEventType =
      decision.action === "PROCEED" ? "nova.critic.proceed" :
      decision.action === "REFINE"  ? "nova.critic.refine"  :
      /* PIVOT */                     "nova.critic.pivot"

    void emitEvent({
      projectId: args.projectId,
      type:      eventType,
      severity:  eventSeverity,
      payload: {
        taskId:        args.taskId,
        kind:          args.kind,
        qualityScore:  decision.qualityScore,
        rationale:     decision.rationale,
        issueCount:    decision.issues?.length ?? 0,
        ...(decision.refinementHint ? { refinementHint: decision.refinementHint } : {}),
        ...(decision.pivotDirection ? { pivotDirection: decision.pivotDirection } : {}),
      },
      taskId:    args.taskId,
    })

    // P2.5 — auto-refine when the Critic asks for a refinement. Anti-loop
    // guard (max 2 refines per stage) lives inside triggerRefineForRegen.
    // Fire-and-forget; the spawned tool creates its own NovaTask + worker,
    // and ITS auto-critic will run the next iteration of the decision loop.
    if (decision.action === "REFINE" && decision.refinementHint && args.autoRefine !== false) {
      void triggerRefineForRegen({
        originalTaskId:  args.taskId,
        refinementHint:  decision.refinementHint,
        qualityScore:    decision.qualityScore,
        kind:            args.kind,
        userId:          args.userId,
        workspaceId:     args.workspaceId,
        projectId:       args.projectId,
        parentSessionId: args.parentSessionId,
      }).catch(e => console.warn("[auto-critic] auto-refine failed:", (e as Error).message))
    }

    // Capture lesson when Critic flags PIVOT — this is high-confidence
    // signal that the proposal pattern was off (spec §20.3).
    if (decision.action === "PIVOT") {
      void writeLesson({
        workspaceId:    args.workspaceId,
        projectId:      args.projectId,
        userId:         args.userId,
        agentId:        "subagent.critic",
        toolName:       args.kind,
        stageContext:   stageLabel,
        kind:           "quality_gap",
        observation:    `Critic flagged ${args.kind} output (score ${decision.qualityScore}/100): ${decision.rationale}`,
        recommendation: decision.pivotDirection ?? "Review the issues list and try a different approach.",
        confidence:     0.7,                          // Critic = strong signal
        sourceSessionId: args.parentSessionId,
      })
    }

    // Stamp the NovaTask output with the critic decision for UI surfacing.
    await db.novaTask.update({
      where: { id: args.taskId },
      data:  {
        output: {
          // Preserve worker's original output — merge critic into a sibling key.
          ...(args.workerOutput ?? {}),
          critic: {
            action:        decision.action,
            qualityScore:  decision.qualityScore,
            rationale:     decision.rationale,
            issueCount:    decision.issues?.length ?? 0,
            childSessionId: result.childSessionId,
            ...(decision.refinementHint ? { refinementHint: decision.refinementHint } : {}),
            ...(decision.pivotDirection ? { pivotDirection: decision.pivotDirection } : {}),
          },
        } as Prisma.InputJsonValue,
      },
    }).catch(e => console.warn("[auto-critic] task output update failed:", (e as Error).message))

    return decision
  } catch (e) {
    console.warn("[auto-critic] unexpected failure:", (e as Error).message)
    return null
  }
}

// (Local emitEvent helper removed in #17.2 — now uses the central
//  src/lib/nova/events.ts helper which all subsystems share.)
