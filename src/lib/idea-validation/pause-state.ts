/**
 * lib/idea-validation/pause-state.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Decides whether a validation run should still be presented as paused.
 *
 * THE BUG THIS FIXES
 * When the V3 orchestrator hits a section it cannot pay for, it stops and
 * writes `ranOutOfCredits: true` into the report blob. The idea pages then
 * treated that stored flag as the current state:
 *
 *     const paused = reportBlob?.ranOutOfCredits === true || ...
 *
 * But `ranOutOfCredits` is a record of what happened during a PAST run, not a
 * fact about now. Nothing clears it when the customer tops up. So a user who
 * paid — and whose balance the header correctly showed as full — still hit
 * "credits have run out" on every section, with an upgrade button that sent
 * them to a billing page they had already paid on. That is exactly what
 * a customer reported in Sep 2026, straight after their Team purchase was
 * finally activated: credits visibly present, product still refusing to work.
 *
 * A pause caused by money must be re-evaluated against the money. If the
 * workspace can now afford the next section, the run is not paused any more,
 * whatever the old blob says.
 *
 * A pause the USER asked for (`userPausedAt`) is different — that is a real
 * intent and stays until they resume, regardless of balance.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export interface ReportPauseBlob {
  ranOutOfCredits?: boolean
  userPausedAt?: string
  /** What the orchestrator said it needed to charge the next pending section. */
  minCreditsToResume?: number | null
}

export interface PauseState {
  /** Should the UI present this run as paused at all? */
  paused: boolean
  /** Paused specifically because the balance is still short. */
  creditPaused: boolean
  /** Paused because the user pressed Pause. */
  userPaused: boolean
  /** Credits needed to resume, when known. */
  minCreditsToResume: number | null
}

export function derivePauseState(
  blob: ReportPauseBlob | null | undefined,
  workspaceCredits: number,
): PauseState {
  const userPaused = typeof blob?.userPausedAt === "string"

  // Fall back to 1 when the orchestrator did not record a figure: a workspace
  // with a zero balance still cannot run anything, so it stays paused, while
  // any positive balance is enough to let the user try again.
  const needed =
    typeof blob?.minCreditsToResume === "number" && blob.minCreditsToResume > 0
      ? blob.minCreditsToResume
      : 1

  const creditPaused = blob?.ranOutOfCredits === true && workspaceCredits < needed

  return {
    paused: userPaused || creditPaused,
    creditPaused,
    userPaused,
    minCreditsToResume:
      typeof blob?.minCreditsToResume === "number" ? blob.minCreditsToResume : null,
  }
}
