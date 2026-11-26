/**
 * Vercel AI SDK adapter — converts NovaTool definitions into the shape
 * `streamText`/`generateText` expect.
 *
 * Two responsibilities:
 *
 *   1. NAME MAPPING. Spec uses `domain.action` (e.g. "project.read") for
 *      readability. OpenAI + Anthropic require tool names matching
 *      `^[a-zA-Z0-9_-]+$` — dots aren't allowed. We map `.` → `_` at the
 *      AI SDK boundary and provide reverse lookup for the model's tool
 *      call name → registry key.
 *
 *   2. ERROR BRIDGING. Our tools return `{ ok, data?, error?, suspended? }`
 *      envelopes. The AI SDK uses thrown errors. Throwing here would
 *      lose our structured error codes (Cline pattern). Instead we return
 *      a tagged object `{ _error: {...} }` or `{ _suspended: {...} }`
 *      so the model sees the structure and can retry intelligently.
 *      The agent loop watches for these tags to drive its own state.
 */

import { dynamicTool, type Tool as AISDKTool, zodSchema } from "ai"
import type { NovaTool, ToolContext, AnyNovaTool } from "./types"
import { isError, isSuspended } from "./envelope"
import { listTools } from "./registry"
import { executeWithRecovery } from "../recovery/runner"

// ─── Name mapping ──────────────────────────────────────────────────────

/** "project.read" → "project_read" (AI SDK / OpenAI / Anthropic tool name format). */
export function safeName(novaName: string): string {
  return novaName.replace(/\./g, "_")
}

/**
 * Reverse: "project_read" (from a model's tool_call) → "project.read"
 * (registry key). O(n) but the registry is ~30-50 tools max.
 *
 * Returns the original NovaTool name if found, else undefined (caller
 * should treat as MODEL_OUTPUT_INVALID).
 */
export function fromSafeName(safe: string): string | undefined {
  for (const t of listTools()) {
    if (safeName(t.name) === safe) return t.name
  }
  return undefined
}

// ─── Tagged-object error markers ──────────────────────────────────────

/**
 * Distinguishable tag the loop watches for. Tools never produce these
 * organically (they construct via err()/suspended()) so a tagged value
 * unambiguously means "the adapter caught an error/suspension."
 */
export interface AdapterErrorMarker {
  _error: {
    code:     string
    message:  string
    details?: unknown
  }
}

export interface AdapterSuspendedMarker {
  _suspended: {
    reason: string
  }
}

export function isAdapterError(value: unknown): value is AdapterErrorMarker {
  return typeof value === "object" && value !== null && "_error" in value
}

export function isAdapterSuspended(value: unknown): value is AdapterSuspendedMarker {
  return typeof value === "object" && value !== null && "_suspended" in value
}

// ─── The adapter ──────────────────────────────────────────────────────

/**
 * Wrap a single NovaTool as an AI SDK `Tool`. The returned object is
 * what gets handed to `streamText({ tools: { ... } })`.
 *
 * Implementation notes:
 *   - Zod schemas plug directly into `inputSchema` because FlexibleSchema
 *     accepts Zod (no jsonSchema() wrapping needed).
 *   - We don't surface `needsApproval` here because our enforcer already
 *     filtered out "ask" tools at the registry level for the first cut.
 *     When suspension lands (later commit), this adapter gains a hook.
 */
export function toAISDKTool<I, O>(
  novaTool: NovaTool<I, O>,
  ctx: ToolContext,
): AISDKTool {
  // Use dynamicTool() to dodge `tool()`'s generic-overload resolution
  // issues (Zod v4 schemas vs. SDK's Zod v3 internals). The wrapper still
  // validates input via zodSchema(); we just lose static `<I, O>` typing
  // at the AI SDK boundary — recovered inside execute() via a cast.
  return dynamicTool({
    description: novaTool.description,
    inputSchema: zodSchema(novaTool.inputSchema),
    execute: async (input: unknown) => {
      // P2.2 — every tool call goes through the recovery wrapper so
      // recipes (rate-limit backoff, validation hints, etc.) apply
      // uniformly without each tool re-implementing retry logic.
      const result = await executeWithRecovery(novaTool, input as I, ctx)
      if (isSuspended(result)) {
        const marker: AdapterSuspendedMarker = {
          _suspended: { reason: result.reason },
        }
        return marker
      }
      if (isError(result)) {
        const marker: AdapterErrorMarker = {
          _error: {
            code: result.error.code,
            message: result.error.message,
            ...(result.error.details !== undefined ? { details: result.error.details } : {}),
          },
        }
        return marker
      }
      return result.data
    },
  })
}

/**
 * Bulk-convert a list of NovaTools into the dictionary shape AI SDK wants.
 * Keyed by safe name (dots → underscores) so the model can call them.
 */
export function toolsForAISDK(
  tools: AnyNovaTool[],
  ctx: ToolContext,
): Record<string, AISDKTool> {
  const out: Record<string, AISDKTool> = {}
  const names = tools.map(t => t.name)

  for (const t of tools) {
    const built = toAISDKTool(t, ctx) as AISDKTool & { providerOptions?: unknown }

    // Forty-one tool definitions are the single largest thing in a Nova
    // request — their names and descriptions alone are ~3.8k tokens, and the
    // full schemas several times that — and they are identical on every turn.
    // A cache breakpoint on the LAST tool covers every definition before it,
    // so the whole block is written once per session and read back cheaply
    // after that. Registration order is stable, which is what makes the prefix
    // stable enough to hit.
    if (t.name === names[names.length - 1]) {
      built.providerOptions = { anthropic: { cacheControl: { type: "ephemeral" } } }
    }
    out[safeName(t.name)] = built
  }
  return out
}
