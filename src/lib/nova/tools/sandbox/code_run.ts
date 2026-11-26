/**
 * Tool: `code.run` (spec §P3.2 — Sandbox + Code-Run).
 *
 * Executes a JS snippet inside a Node `vm` sandbox with whitelisted
 * globals + a 5-second timeout. Designed for the agent to verify a
 * computation, transform a piece of project data, or sanity-check JSON
 * shape — NOT for arbitrary system access.
 *
 * Security stance:
 *   - vm.runInNewContext is NOT a hardened sandbox (well-known v8 escape
 *     vectors exist). It IS sufficient against accidents + naive prompt
 *     injection by the model itself.
 *   - For untrusted-code-from-public-input scenarios, the production
 *     deployment should swap this implementation for E2B / Modal /
 *     Cloudflare Workers Sandbox (same tool name + interface — only
 *     execute() body changes).
 *   - requireApproval=true forces user OK before EVERY call regardless
 *     of HITL mode. The user reads the snippet first.
 *
 * Output contract: { stdout, stderr, returnValue, durationMs, timedOut }
 * — stdout/stderr are user-supplied via console.log / console.error
 * inside the sandbox, captured into arrays.
 */

import { z } from "zod"
import vm from "node:vm"

import { registerTool } from "../registry"
import { ok, err, ERR } from "../envelope"
import type { NovaTool } from "../types"

const SANDBOX_TIMEOUT_MS = 5_000
const CODE_RUN_ENABLED   = false as boolean
const MAX_OUTPUT_LINES   = 50
const MAX_LINE_CHARS     = 1_000

const InputSchema = z.object({
  language: z.literal("js").default("js"),
  code:     z.string().min(1).max(8_000),
  /** Optional input value made available to the snippet as `input`. */
  input:    z.unknown().optional(),
}).strict()

const OutputSchema = z.object({
  stdout:      z.array(z.string()),
  stderr:      z.array(z.string()),
  returnValue: z.unknown().optional(),
  durationMs:  z.number(),
  timedOut:    z.boolean(),
})

type Input  = z.infer<typeof InputSchema>
type Output = z.infer<typeof OutputSchema>

export const codeRunTool: NovaTool<Input, Output> = {
  name: "code.run",
  description:
    "Execute a short JavaScript snippet in a sandboxed Node vm. Useful for " +
    "verifying a computation, reshaping JSON, or sanity-checking output. " +
    "5-second timeout. NO network (fetch undefined), NO process / require / " +
    "filesystem access, NO setTimeout. The snippet receives `input` (passed " +
    "in arguments) and `helpers = { log, error }` (which append to stdout / " +
    "stderr). Return value is captured + returned to the caller. Always " +
    "asks for user approval before running.",
  inputSchema:  InputSchema,
  outputSchema: OutputSchema,
  capability:   "canRunAI",
  intent:       "write",
  requireApproval: true, // never auto-run user-supplied code
  // No model call and no charge — it was advertised as 5 to MCP clients.
  cost:         { creditsCharged: 0, maxOutputTokens: 0 },
  annotations:  { readOnlyHint: false, openWorldHint: false, cacheableHint: false, destructiveHint: false },

  async execute(input, ctx) {
    void ctx // sandbox doesn't need workspace context for v1

    // Turned off 2026-10-14 (security audit): node:vm with host builtins is
    // escapable (`Object.constructor("return process")()` reaches the
    // server's env and child_process), and an approval click is no defence
    // when the person approving can write the snippet. Same tool name and
    // contract, so swapping in an isolated runner later only changes this.
    if (!CODE_RUN_ENABLED) {
      return err(ERR.UNAVAILABLE, "code.run is turned off while it moves to an isolated sandbox.", { retryable: false })
    }

    const startedAt = Date.now()
    const stdout:  string[] = []
    const stderr:  string[] = []
    let timedOut  = false
    let returnVal: unknown  = undefined

    const pushLine = (bucket: string[], parts: unknown[]) => {
      if (bucket.length >= MAX_OUTPUT_LINES) return
      try {
        const line = parts.map(p => {
          if (typeof p === "string") return p
          if (p === null || p === undefined) return String(p)
          if (typeof p === "number" || typeof p === "boolean") return String(p)
          try { return JSON.stringify(p) } catch { return String(p) }
        }).join(" ")
        bucket.push(line.slice(0, MAX_LINE_CHARS))
      } catch { /* never throw inside the helper */ }
    }

    // Sandbox globals — explicitly whitelisted. Anything not on this
    // object is unavailable inside the snippet.
    const sandbox: Record<string, unknown> = {
      input:   input.input,
      helpers: {
        log:   (...args: unknown[]) => pushLine(stdout, args),
        error: (...args: unknown[]) => pushLine(stderr, args),
      },
      console: {
        log:   (...args: unknown[]) => pushLine(stdout, args),
        error: (...args: unknown[]) => pushLine(stderr, args),
        warn:  (...args: unknown[]) => pushLine(stderr, args),
      },
      JSON, Math, Date, Number, String, Boolean, Object, Array, Promise, Error,
      // Explicitly disable scheduling + dynamic eval primitives so the snippet
      // can't try to outwait our timeout via setTimeout.
      setTimeout:  undefined,
      setInterval: undefined,
      // No fetch, no process, no require, no globalThis.
    }

    // Wrap user code in async IIFE so they can use await + return a value.
    // The return value of the IIFE is what we capture as `returnValue`.
    const wrapped = `(async () => { ; ${input.code} \n })()`

    try {
      const ctxObj = vm.createContext(sandbox, { name: "nova-code-run" })
      const script = new vm.Script(wrapped, {
        filename:   "code-run.vm.js",
        lineOffset: 0,
      })
      const promise = script.runInContext(ctxObj, { timeout: SANDBOX_TIMEOUT_MS }) as Promise<unknown>
      returnVal = await Promise.race([
        promise,
        new Promise<never>((_, reject) =>
          setTimeout(() => {
            timedOut = true
            reject(new Error(`Snippet exceeded ${SANDBOX_TIMEOUT_MS}ms timeout`))
          }, SANDBOX_TIMEOUT_MS),
        ),
      ])
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      // Stash the error on stderr too so the agent sees it in the output
      // contract (errors that escape the snippet still surface to the model).
      pushLine(stderr, [message])
      if (timedOut) {
        return err(ERR.BUDGET_EXCEEDED, `code.run timed out after ${SANDBOX_TIMEOUT_MS}ms`, {
          retryable: false,
          details: { stdout, stderr, durationMs: Date.now() - startedAt, timedOut: true },
        })
      }
      // Distinguish between "tool itself failed" (INTERNAL) vs "user code
      // threw" — user code throws are returned as ok with stderr populated
      // so the agent can read the error and adjust its next call.
    }

    const result: Output = {
      stdout,
      stderr,
      returnValue: returnVal,
      durationMs:  Date.now() - startedAt,
      timedOut,
    }
    return ok(result)
  },
}

registerTool(codeRunTool)
