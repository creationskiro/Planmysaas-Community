/**
 * Public surface for the external MCP client (spec §8.1, P3.1).
 *
 * `loadAllToolsForContext()` is the canonical async entry-point that
 * merges native NovaTools (sync registry) with external MCP tools
 * (workspace-scoped cache). Callers like the chat route should `await`
 * this once per session-start and pass the result into runNovaLoop's
 * `extraTools` arg.
 *
 * Cheap path: with no MCP servers configured, this short-circuits to
 * the sync registry without any DB or network round-trip.
 */

import { getToolsForContext } from "../../tools/registry"
import type { AnyNovaTool, ToolContext } from "../../tools/types"
import { listExternalToolsForWorkspace } from "./manager"

export { invalidateMcpCache, listMcpServerStatuses } from "./manager"
export type { McpServerStatus, WorkspaceMcpStatus } from "./types"

export async function loadAllToolsForContext(ctx: ToolContext): Promise<AnyNovaTool[]> {
  const native = getToolsForContext(ctx)
  if (!ctx.workspaceId) return native

  const bundle = await listExternalToolsForWorkspace(ctx.workspaceId).catch(() => null)
  if (!bundle || bundle.tools.length === 0) return native

  // External tools are filtered by capability the same way native ones are.
  const allowedCaps = new Set(ctx.capabilities)
  const external = bundle.tools.filter(t => allowedCaps.has(t.capability))

  return [...native, ...external]
}
