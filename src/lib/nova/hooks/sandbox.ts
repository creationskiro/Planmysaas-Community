/**
 * vm-based sandbox for user-defined hooks (spec §3.2).
 *
 * We use Node's built-in `vm.runInNewContext()` because it gives genuine
 * v8 context isolation — the user's code can't reach into our globals.
 * No `process`, no `require`, no `fetch`, no `globalThis`. The only
 * affordances are the `event`, `payload`, `ctx`, and `helpers` we hand in.
 *
 * Timeout = 5s per call. Errors propagate up so the runner can audit them.
 *
 * Caveat: `vm` is NOT a security boundary against motivated attackers
 * (CVE history is well-documented). For workspace-scoped JS where the
 * code author IS the workspace owner, this is the right tradeoff —
 * we're protecting against accidents, not adversaries.
 */

import vm from "node:vm"
import type { HookInvocation } from "./types"

const HOOK_TIMEOUT_MS = 5_000
const HOOK_EXECUTION_ENABLED = false as boolean

export interface ExecuteHookResult {
  ok:        boolean
  durationMs: number
  error?:    string
  /** Anything the user passed to helpers.log() during this run. */
  logs:      string[]
}

/**
 * Run user code with the given invocation context. `code` is wrapped in
 * an async IIFE so users can use `await` naturally:
 *
 *   await helpers.notifySlack(payload.webhookUrl, "Build done")
 */
export async function executeHookInSandbox(
  code:       string,
  invocation: HookInvocation,
): Promise<ExecuteHookResult> {
  const startedAt = Date.now()
  const logs: string[] = []

  // Turned off 2026-10-14 (security audit). Node's vm is not a boundary:
  // any host object handed in (Object, helpers.log, payload…) leads back to
  // the host Function constructor, so `Object.constructor("return process")()`
  // gave a hook author the server's environment (database URL, JWT secret,
  // AI keys) and child_process. Every user owns a workspace, so "the author
  // is the owner" protected nothing. Hooks stay saved but never run here
  // until they move to a real isolate (isolated-vm / an external sandbox
  // with no secrets). Not an env switch on purpose: flipping one would
  // reopen the hole.
  if (!HOOK_EXECUTION_ENABLED) {
    void code; void invocation
    return { ok: false, durationMs: Date.now() - startedAt, error: "Custom hook code is turned off while it moves to an isolated sandbox.", logs }
  }

  // Wrap the user's helpers.log so we can capture into `logs[]` for audit.
  const wrappedHelpers = {
    log: (...args: unknown[]) => {
      try { logs.push(args.map(formatArg).join(" ")) }
      catch { /* never throw in the audit path */ }
      // Mirror to the user's helper too (in case they injected their own).
      try { invocation.helpers.log(...args) } catch { /* no-op */ }
    },
    notifySlack: invocation.helpers.notifySlack,
  }

  // Build the sandbox globals. Anything not in this object is unavailable.
  const sandbox = {
    event:    invocation.event,
    payload:  invocation.payload,
    ctx:      invocation.ctx,
    helpers:  wrappedHelpers,
    // Minimum non-dangerous primitives. Console is convenient for debugging
    // and goes nowhere visible to the user — they should use helpers.log.
    console:  { log: wrappedHelpers.log },
    JSON,
    Math,
    Date,
    Number,
    String,
    Boolean,
    Object,
    Array,
    Promise,
    Error,
    setTimeout: undefined, // explicitly disable scheduling primitives
    setInterval: undefined,
  }

  // Wrap code in an async IIFE so we can await its result + apply timeout.
  // Trailing semicolon protects against expression-style code that lacks one.
  const wrapped = `(async () => { ; ${code} \n })()`

  try {
    const ctx = vm.createContext(sandbox, { name: "nova-user-hook" })
    const script = new vm.Script(wrapped, {
      filename:    "user-hook.vm.js",
      lineOffset:  0,
    })
    // runInContext respects the timeout for SYNC code only. We additionally
    // race the resulting Promise against a timeout so async hooks can't
    // hang the parent flow forever.
    const promise = script.runInContext(ctx, { timeout: HOOK_TIMEOUT_MS }) as Promise<unknown>
    await Promise.race([
      promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`hook exceeded ${HOOK_TIMEOUT_MS}ms`)), HOOK_TIMEOUT_MS),
      ),
    ])
    return { ok: true, durationMs: Date.now() - startedAt, logs }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    return { ok: false, durationMs: Date.now() - startedAt, error: message, logs }
  }
}

function formatArg(a: unknown): string {
  if (typeof a === "string") return a
  if (typeof a === "number" || typeof a === "boolean") return String(a)
  if (a === null || a === undefined) return String(a)
  try { return JSON.stringify(a) } catch { return String(a) }
}
