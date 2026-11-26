/**
 * User-defined hooks (spec §3.2, P2.4) — type contracts.
 *
 * Each workspace can define short JS snippets that fire on canonical
 * Nova lifecycle events. The snippets run in a Node `vm` sandbox with
 * a tiny helpers surface (log + notifySlack) and a 5-second timeout.
 *
 * Hook code receives a single object argument shaped like:
 *   { event, payload, helpers, ctx }
 * and may return any value (ignored). Errors are caught + logged.
 */

/** Canonical event names users can hook. Add new ones as wire-points land. */
export type HookEvent =
  | "onTurnEnd"        // after a chat turn finishes (success or fail)
  | "onSentinelFlag"   // each Sentinel flag (severity in payload)
  | "onCriticDecision" // PROCEED / REFINE / PIVOT after auto-critic
  | "onTaskComplete"   // background NovaTask finishes
  | "onPendingChange"  // a NovaPendingChange row is created

export const HOOK_EVENTS: HookEvent[] = [
  "onTurnEnd",
  "onSentinelFlag",
  "onCriticDecision",
  "onTaskComplete",
  "onPendingChange",
]

export interface UserHook {
  id:        string
  name:      string
  event:     HookEvent
  code:      string             // raw JS; runs inside vm sandbox
  enabled:   boolean
  createdAt: string             // ISO
  updatedAt?: string
}

export interface HookContext {
  workspaceId: string
  projectId?:  string
  sessionId?:  string
  userId?:     string
}

export interface HookHelpers {
  /** Append a line to the hook-run audit log (NovaEvent severity:info). */
  log: (...args: unknown[]) => void
  /** Send a message to a Slack incoming-webhook URL (server-side fetch). */
  notifySlack: (webhookUrl: string, message: string) => Promise<void>
}

export interface HookInvocation {
  event:   HookEvent
  payload: Record<string, unknown>
  ctx:     HookContext
  helpers: HookHelpers
}
