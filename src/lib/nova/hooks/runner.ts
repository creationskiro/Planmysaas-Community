/**
 * runUserHooks — fan-out + execute every workspace hook for an event.
 *
 * Wired at canonical lifecycle points (onTurnEnd in chat route, onSentinelFlag
 * in sentinel/runner.ts, etc.) via `void runUserHooks(workspaceId, event, payload, ctx)`.
 *
 * Behaviour:
 *   - Best-effort: never throws. Each hook is independent — one failure
 *     doesn't block siblings.
 *   - Each invocation emits one nova.hook.fired or nova.hook.failed event
 *     so the activity log shows exactly which hook ran when, with timing.
 *   - Helpers.notifySlack uses Node's global fetch with a 3s timeout +
 *     basic Slack-webhook URL allowlisting.
 */

import { emitEvent } from "../events"
import { loadEnabledHooksForEvent } from "./repo"
import { executeHookInSandbox } from "./sandbox"
import type { HookContext, HookEvent, HookHelpers } from "./types"

export async function runUserHooks(
  event:       HookEvent,
  payload:     Record<string, unknown>,
  ctx:         HookContext,
): Promise<void> {
  let hooks
  try {
    hooks = await loadEnabledHooksForEvent(ctx.workspaceId, event)
  } catch (e) {
    console.warn("[nova/hooks] load failed:", (e as Error).message)
    return
  }
  if (hooks.length === 0) return

  const helpers = buildHelpers()

  // Fire all hooks in parallel — independent isolated VMs.
  await Promise.allSettled(
    hooks.map(async (h) => {
      const result = await executeHookInSandbox(h.code, { event, payload, ctx, helpers })

      if (ctx.projectId) {
        void emitEvent({
          projectId: ctx.projectId,
          sessionId: ctx.sessionId,
          type:      result.ok ? "nova.hook.fired" : "nova.hook.failed",
          severity:  result.ok ? "info" : "warning",
          payload: {
            hookId:     h.id,
            hookName:   h.name,
            event,
            durationMs: result.durationMs,
            logs:       result.logs.slice(0, 5),       // cap to keep payload small
            ...(result.error ? { error: result.error } : {}),
          },
        })
      }
    }),
  )
}

// ─── Helpers exposed to user code ─────────────────────────────────────

function buildHelpers(): HookHelpers {
  const SLACK_HOST_RE = /^https:\/\/hooks\.slack\.com\/services\//

  return {
    log: (...args: unknown[]) => {
      // Captured by sandbox.executeHookInSandbox into the ExecuteHookResult.
      // This implementation is the fallback the sandbox replaces; safe no-op.
      void args
    },
    notifySlack: async (webhookUrl: string, message: string) => {
      if (typeof webhookUrl !== "string" || !SLACK_HOST_RE.test(webhookUrl)) {
        throw new Error("notifySlack: only hooks.slack.com webhooks allowed")
      }
      if (typeof message !== "string" || !message.trim()) {
        throw new Error("notifySlack: message is required")
      }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 3_000)
      try {
        const res = await fetch(webhookUrl, {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ text: message.slice(0, 2_000) }),
          signal:  controller.signal,
        })
        if (!res.ok) throw new Error(`Slack returned HTTP ${res.status}`)
      } finally {
        clearTimeout(timer)
      }
    },
  }
}
