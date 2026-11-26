/**
 * executeWithRecovery — wraps NovaTool.execute() with the recipe-driven
 * retry / annotate / give-up loop (spec §10, P2.2).
 *
 * The adapter calls this in place of `novaTool.execute()` so EVERY tool
 * call (regardless of provenance) gets uniform recovery behaviour.
 *
 * Behaviour:
 *   - Success    → return as-is.
 *   - Suspended  → return as-is (recovery doesn't interfere with HITL).
 *   - Error      → consult pickRecipe():
 *                    - retry / retry-cheaper → wait + re-run, up to recipe.maxAttempts
 *                    - annotate              → mutate error.message with hint, return
 *                    - give-up               → return as-is
 *                    - no recipe matched     → return as-is
 *   - Always emits nova.tool.errored on first failure with recipe id (or "none")
 *     and nova.tool.recovered when a retry produces a non-error result.
 */

import { emitEvent } from "../events"
import type { NovaTool, ToolContext, ToolResult, ToolError } from "../tools/types"
import { isError, isSuspended } from "../tools/envelope"
import { pickRecipe, type Recipe } from "./recipes"

const HARD_MAX_ATTEMPTS = 3 // safety net even if recipe says higher

export async function executeWithRecovery<I, O>(
  tool: NovaTool<I, O>,
  input: I,
  ctx: ToolContext,
): Promise<ToolResult<O>> {
  let attempt = 0
  let lastResult: ToolResult<O> | undefined

  while (attempt <= HARD_MAX_ATTEMPTS) {
    const result = await tool.execute(input, ctx)
    lastResult = result

    // Success or suspended → done.
    if (result.ok === true) {
      if (attempt > 0) {
        void emitNovaToolRecovered(ctx, tool.name, attempt)
      }
      return result
    }
    if (isSuspended(result)) return result

    // Error path. Consult the recipe table.
    if (!isError(result)) return result // narrow guard, shouldn't happen
    const recipe = pickRecipe(result.error, attempt)

    // First-failure event always fires (so observability sees ALL errors).
    if (attempt === 0) {
      void emitNovaToolErrored(ctx, tool.name, result.error, recipe)
    }

    if (!recipe) return result

    if (recipe.action.kind === "give-up") return result

    if (recipe.action.kind === "annotate") {
      // No retry — surface the original error with the hint glued on so
      // the model sees actionable guidance in its next turn.
      const annotated: ToolResult<O> = {
        ok:    false,
        error: { ...result.error, message: `${result.error.message}\n\n[recovery] ${recipe.action.hint}` },
      }
      return annotated
    }

    // retry / retry-cheaper: wait + loop. We don't actually swap models
    // here (the loop resolves model from tier upstream); the cheaper-model
    // hint is captured in the event payload for observability.
    if (recipe.action.kind === "retry" || recipe.action.kind === "retry-cheaper") {
      const delay = clampDelay(recipe.action.delayMs)
      if (delay > 0) await new Promise(r => setTimeout(r, delay))
      attempt += 1
      continue
    }

    // Unknown action kind — surface original error.
    return result
  }

  // Hit the hard ceiling.
  return lastResult ?? errFallback("retry ceiling exceeded")
}

// ─── Helpers ──────────────────────────────────────────────────────────

function clampDelay(ms: number): number {
  // Cap to 60s so we never block the agent loop for too long.
  if (!Number.isFinite(ms) || ms < 0) return 0
  return Math.min(ms, 60_000)
}

function errFallback(message: string): ToolResult<never> {
  return { ok: false, error: { code: "INTERNAL", message, retryable: false } }
}

async function emitNovaToolErrored(
  ctx:      ToolContext,
  toolName: string,
  error:    ToolError,
  recipe:   Recipe | null,
): Promise<void> {
  if (!ctx.projectId) return
  void emitEvent({
    projectId: ctx.projectId,
    sessionId: ctx.sessionId,
    taskId:    ctx.taskId,
    type:      "nova.tool.errored",
    severity:  recipe?.action.kind === "give-up" ? "error" : "warning",
    payload: {
      toolName,
      code:        error.code,
      message:     error.message,
      retryable:   error.retryable ?? null,
      recipe:      recipe ? { id: recipe.id, action: recipe.action.kind } : null,
    },
  })
}

async function emitNovaToolRecovered(
  ctx:      ToolContext,
  toolName: string,
  attempts: number,
): Promise<void> {
  if (!ctx.projectId) return
  void emitEvent({
    projectId: ctx.projectId,
    sessionId: ctx.sessionId,
    taskId:    ctx.taskId,
    type:      "nova.tool.recovered",
    severity:  "info",
    payload:   { toolName, attempts },
  })
}
