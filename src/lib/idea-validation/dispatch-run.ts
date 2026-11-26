/**
 * Starting a validation run in the background — one path for the run route
 * (founder's Run / Retry) and the watchdog cron (automatic resume).
 */

import { db } from "@/lib/db"
import { runIdeaPipelineV3 } from "./orchestrator-v3"
import { loadAnthropicKey } from "@/lib/ai/user-keys"
import type { IntakeAnswers, UpgradeIntakeAnswers } from "./types"

export interface ValidationRunArgs {
  ideaId:      string
  workspaceId: string
  userId:      string
  rawInput:    string
  intakeAnswers: unknown
  kind:        "new" | "upgrade"
  retryFailedAndBlocked: boolean
  reRunSectionKeys?: string[]
  fullReValidate?: boolean
  reRunFeedback?: Record<string, string>
  keepPromoted: boolean
  /** Run on the founder's own Anthropic key (AiProviderKey of `userId`). */
  ownKey?: boolean
}

/** Run the pipeline to the end; on a crash, leave the idea resumable rather
 *  than "running" forever. Call inside after(). */
export async function runValidationGuarded(a: ValidationRunArgs): Promise<void> {
  try {
    // Own key: decrypted here, only for the run. Gone (removed meanwhile) →
    // stop rather than run on ours at the founder's flat-fee price.
    const ownAnthropicKey = a.ownKey ? await loadAnthropicKey(a.userId) : undefined
    if (a.ownKey && !ownAnthropicKey) {
      console.warn(`[validation-run] ${a.ideaId} was to run on the founder's own key, which is no longer saved — not started`)
      await db.idea.update({
        where: { id: a.ideaId },
        data:  { status: a.keepPromoted ? "promoted" : "intake_complete", runKeySource: null },
      }).catch(() => null)
      return
    }
    await runIdeaPipelineV3({
      ownAnthropicKey: ownAnthropicKey ?? undefined,
      ideaId:      a.ideaId,
      workspaceId: a.workspaceId,
      userId:      a.userId,
      rawIdea:     a.rawInput,
      intake:      (a.intakeAnswers as IntakeAnswers) ?? {},
      upgradeIntake: a.kind === "upgrade" ? (a.intakeAnswers as unknown as UpgradeIntakeAnswers) : undefined,
      kind:        a.kind,
      retryFailedAndBlocked: a.retryFailedAndBlocked,
      reRunSectionKeys: a.reRunSectionKeys,
      fullReValidate:   a.fullReValidate,
      reRunFeedback:    a.reRunFeedback,
      keepPromoted:     a.keepPromoted,
    })
  } catch (e) {
    console.error(`[validation-run] background pipeline crashed for ${a.ideaId}:`, (e as Error)?.message, (e as Error)?.stack)
    await db.idea.update({
      where: { id: a.ideaId },
      data:  { status: a.keepPromoted ? "promoted" : "intake_complete" },
    }).catch(() => null)
  }
}

/**
 * Take over a dead run: succeeds for exactly one caller. Compares the idea's
 * updatedAt with the value the caller read, so the founder's Retry and the
 * watchdog firing together cannot both resume it.
 */
export async function claimDeadRun(ideaId: string, observedUpdatedAt: Date, runningStatus: string): Promise<boolean> {
  const r = await db.idea.updateMany({
    where: { id: ideaId, updatedAt: observedUpdatedAt },
    data:  { status: runningStatus },
  }).catch(() => ({ count: 0 }))
  return r.count === 1
}
