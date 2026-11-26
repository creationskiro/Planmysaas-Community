/**
 * Nova v2 feature flag (spec §27 dual-run pattern).
 *
 * Three resolution layers (first-match wins):
 *   1. process.env.NOVA_V2_ENABLED === "true"  → ON for everyone in this env
 *      Use for local dev + staff dogfood. Set in .env.local.
 *   2. DB-backed feature flag `nova_v2_enabled` via existing isFlag().
 *      Underscores, not dots: the admin API validates keys against
 *      /^[a-z][a-z0-9_]*$/, so a dotted key could never be created from
 *      the admin UI — the flag was unreachable by the only route a
 *      non-engineer has to it. Every other flag already uses this shape.
 *      Supports rollout %, plan gating, workspace targeting.
 *   3. Default OFF.
 *
 * The panel / chat surface checks this flag on mount and routes:
 *   ON  → POST /api/nova/chat (Vercel AI SDK streaming, 22 tools, pending changes)
 *   OFF → POST /api/ai/command (existing intent-router — unchanged behavior)
 *
 * Slash commands (/doctor, /status, /cost) bypass this flag entirely —
 * they always go to /api/nova/commands (additive, no conflict).
 */

import { isFlag, type FlagContext } from "@/lib/feature-flags"

/**
 * Read env var at REQUEST time, not module-load time. Next.js dev with
 * Turbopack module caching can otherwise hold stale values when
 * .env.local is edited mid-session. Cheap (single property access).
 */
function envOverrideEnabled(): boolean {
  return process.env.NOVA_V2_ENABLED === "true"
}

/**
 * Single boolean for "should this user use Nova v2 chat?"
 *
 * Caller is responsible for providing context (userId + workspaceId
 * minimum). Returns true if env override is set OR DB flag matches the
 * user's context. Cached for 15s by the underlying isFlag().
 */
export async function isNovaV2Enabled(ctx: FlagContext): Promise<boolean> {
  if (envOverrideEnabled()) return true
  try {
    return await isFlag("nova_v2_enabled", ctx)
  } catch {
    // Fail closed — keep existing /api/ai/command behavior on flag system errors.
    return false
  }
}

/**
 * Reason code for diagnostics — useful in /doctor output and the dashboard
 * footer status pill.
 */
export async function novaV2EnablementReason(ctx: FlagContext): Promise<{
  enabled: boolean
  reason:  "env_override" | "db_flag" | "off"
}> {
  if (envOverrideEnabled()) return { enabled: true, reason: "env_override" }
  try {
    const dbOn = await isFlag("nova_v2_enabled", ctx)
    return { enabled: dbOn, reason: dbOn ? "db_flag" : "off" }
  } catch {
    return { enabled: false, reason: "off" }
  }
}
