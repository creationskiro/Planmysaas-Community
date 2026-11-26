// ────────────────────────────────────────────────────────────────────────────
// Who a model call is for, carried without threading it through everything.
//
// The ledger needs a workspace, a user and a project on every row. The obvious
// way to get them there is an argument, and the obvious way fails: `generate()`
// is called from about fifty places, the idea-validation pipeline alone passes
// through six stage functions before it reaches a provider, and every one of
// those signatures would have to change and stay changed. Attribution added
// that way is attribution that decays — the next stage anyone writes forgets
// the parameter and its spend goes unowned.
//
// So it is ambient instead. A route or an orchestrator opens a context once,
// everything it calls inherits it, and `recordUsage` reads it at the boundary.
// Node's AsyncLocalStorage keeps it correct across awaits and across
// concurrent requests — two validations running at once do not see each
// other's context.
//
// An explicit `meta` on a call still wins, so a caller that knows better than
// the ambient context can say so.
// ────────────────────────────────────────────────────────────────────────────

import { AsyncLocalStorage } from "node:async_hooks"
import { randomBytes } from "node:crypto"
import type { UsageAttribution } from "./usage"

export interface UsageContext extends UsageAttribution {
  /** Prefix for `purpose` when the call site does not set its own, e.g.
   *  "idea-validation" turning a stage's "draft" into
   *  "idea-validation.draft". */
  purposePrefix?: string
  /** The metered run every call inside belongs to (see meteredAction). */
  runId?: string
  /** What the run is, e.g. "architecture", "idea-validation", "sabha.agent". */
  action?: string
  /** Whose key pays the provider for calls inside: "platform" (ours) unless a
   *  user's own key is in use. */
  keySource?: "platform" | "user"
  /** The run's running total, shared by every context inside it. */
  meter?: RunMeter
}

/** What a run has cost us so far, counted as each call is recorded — so it
 *  can be billed without waiting for the usage rows to reach the database. */
export interface RunMeter {
  /** USD on our key (calls on a founder's own key are not counted). */
  costUsd: number
  /** Usage rows still being written. */
  pending: Set<Promise<unknown>>
  /** Set when the run is billed (lib/credits/ledger.ts billRun): settles the
   *  run's calls since. Called when the run's work ends — meteredAction and
   *  bindRun do it — and never throws. */
  onSettle?: () => Promise<void>
}

/** Settle the run behind `meter` if it has been billed. Never throws. */
async function settleBilled(meter: RunMeter | undefined): Promise<void> {
  if (!meter?.onSettle) return
  try { await meter.onSettle() } catch { /* the settle cron catches up */ }
}

function newMeter(): RunMeter {
  return { costUsd: 0, pending: new Set() }
}

const storage = new AsyncLocalStorage<UsageContext>()

/**
 * Run `fn` with attribution attached to every model call it makes, however
 * deep. Nesting merges: an inner context overrides only the fields it sets.
 */
export function withUsageContext<T>(ctx: UsageContext, fn: () => Promise<T>): Promise<T> {
  const parent = storage.getStore()
  return storage.run({ ...parent, ...ctx }, fn)
}

/** The context in force, if any. */
export function currentUsageContext(): UsageContext | undefined {
  return storage.getStore()
}

// ── Metered runs ────────────────────────────────────────────────────────────
//
// The unit the founder is charged for is a run: one user-visible piece of
// work — a stage generated, a validation, an agent's run, a chat turn. Every
// model call inside shares the run's id, so what the work cost us is the sum
// of its calls (AiUsageEvent.runId), and the charge for it carries the same
// id (CreditLedger.runId). Metered credits = cost × 2.5 at 1 credit = $0.01
// (lib/credits/metered.ts).
//
// A run nested in another run is its own run: its calls are its own, never
// counted twice. A plain withUsageContext inside a run keeps the run's id.

export function newRunId(): string {
  return `run_${Date.now().toString(36)}${randomBytes(6).toString("hex")}`
}

export interface MeteredActionInput extends UsageAttribution {
  action: string
  purposePrefix?: string
  keySource?: "platform" | "user"
}

/** Run `fn` as one metered run: every model call inside is attributed to
 *  this account, project and action, and shares one run id. */
export function meteredAction<T>(input: MeteredActionInput, fn: () => Promise<T>): Promise<T> {
  const meter = newMeter()
  return withUsageContext({ ...input, runId: newRunId(), meter }, async () => {
    try {
      return await fn()
    } finally {
      // The work is done: bill whatever it cost since it was billed.
      await settleBilled(meter)
    }
  })
}

/** The run in force, if any — for stamping a charge with what it paid for. */
export function currentRunId(): string | null {
  return storage.getStore()?.runId ?? null
}

/** Join the run in force (adding attribution), or start one when there is
 *  none — for work reached both from a route that opened a run and from
 *  places that didn't (a cron, a retry). */
export function inRun<T>(input: MeteredActionInput, fn: () => Promise<T>): Promise<T> {
  const current = storage.getStore()
  return current?.runId ? withUsageContext({ ...input, action: current.action ?? input.action }, fn) : meteredAction(input, fn)
}

/** A function that runs inside the context in force now — for work handed to
 *  after(), queues or timers, so it stays in its run whatever the scheduler
 *  does with async context. */
export function bindRun<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ctx = storage.getStore()
  if (!ctx) return fn
  return (...args: A) => storage.run(ctx, () => {
    const out = fn(...args)
    // Work handed to after() is usually where a run's money is spent: when it
    // ends, settle what it cost (a no-op unless the run was billed).
    if (out instanceof Promise) return out.finally(() => settleBilled(ctx.meter)) as R
    return out
  })
}

/**
 * Begin a metered run for the rest of the current request handler or job,
 * without nesting its code: every model call and credit charge after this
 * line, through every await, belongs to the run. Returns the run id.
 *
 * It is not scoped to the function that calls it: Node carries it back into
 * whoever awaited that function (measured on Node 20 and 22 — see
 * __tests__/metered.test.ts). Two places are safe:
 *
 *   - a route handler's own body. Each request has its own async context, so
 *     the run reaches Next's handling of that request and nothing else;
 *   - inside scopeRuns(), which a helper that starts runs — a cron over
 *     agents, a scheduler over leads — wraps its whole body in.
 *
 * Work handed to after() is wrapped in bindRun().
 */
export function startRun(input: MeteredActionInput): string {
  const runId = newRunId()
  storage.enterWith({ ...storage.getStore(), ...input, runId, meter: newMeter() })
  return runId
}

/**
 * Begin a run nested in the current one, for the rest of this async function
 * or until the returned function puts the outer run back. For a sequential
 * loop whose items are billed — and refunded — one by one (a validation's
 * sections): each item's charge, model calls and refund concern it alone.
 * Same placement rule as startRun: call it in the loop's own function body.
 */
export function enterSubRun(input: Partial<MeteredActionInput> & { action: string }): () => void {
  const outer = storage.getStore()
  storage.enterWith({ ...outer, ...input, runId: newRunId(), meter: newMeter() })
  return () => storage.enterWith(outer as UsageContext)
}

/** Run `fn` outside any run, keeping the attribution: a flat charge made in
 *  there is final, not a hold trued up to the run's metered usage. For work
 *  on the founder's own key, whose meter stays at zero. */
export function outsideRun<T>(fn: () => Promise<T>): Promise<T> {
  const store = storage.getStore()
  return storage.run({ ...store, runId: undefined, action: undefined, meter: undefined }, fn)
}

/** Leave the run in force: what follows belongs to no run until the next
 *  starts. For a loop that starts one run per item, after the loop. */
export function endRun(): void {
  const store = storage.getStore()
  if (store?.runId) storage.enterWith({ ...store, runId: undefined, action: undefined, meter: undefined })
}

/** The meter of the run in force, if any. */
export function currentMeter(): RunMeter | undefined {
  return storage.getStore()?.meter
}

/** Wait for this run's usage rows to be written, so a settlement reading the
 *  database sees all of them. Never throws; gives up after `timeoutMs`. */
export async function flushRunUsage(timeoutMs = 5_000): Promise<void> {
  const m = storage.getStore()?.meter
  if (!m || m.pending.size === 0) return
  await Promise.race([
    Promise.allSettled([...m.pending]),
    new Promise(r => setTimeout(r, timeoutMs)),
  ])
}

/** Keep any run started inside `fn` (startRun) inside `fn`: its caller's
 *  context is untouched when it returns. Attribution in force is inherited. */
export function scopeRuns<T>(fn: () => Promise<T>): Promise<T> {
  return storage.run({ ...storage.getStore() }, fn)
}

