/**
 * MCP client connection manager (spec §8.1, P3.1).
 *
 * Workspace-scoped cache of external MCP server tool catalogs. Re-fetches
 * when stale or on first use. Surfaces lifecycle state to /doctor.
 *
 * Design:
 *   - Cache keyed by workspaceId. TTL = 10 min — long enough to absorb
 *     bursty chat traffic, short enough to pick up server-side changes.
 *   - Discovery is per-server in parallel. One server failing doesn't
 *     poison the cache for the others.
 *   - Connections are NOT held — each tool call opens a fresh transport
 *     (see register.ts). The cache holds only the discovered tool LIST.
 */

import { getWorkspaceSettings } from "../../settings/repo"
import { discoverServerTools } from "./register"
import type {
  ExternalToolsBundle, McpClientState, McpServerStatus, WorkspaceMcpStatus,
} from "./types"
import type { AnyNovaTool } from "../../tools/types"

const CACHE_TTL_MS = 10 * 60 * 1000  // 10 minutes
const CACHE = new Map<string, ExternalToolsBundle>()

/**
 * Returns external MCP tools for a workspace. Uses cache when fresh;
 * refreshes (in parallel across servers) when stale or absent.
 *
 * Errors per server are absorbed into the bundle's `servers` status — a
 * caller can still get tools from healthy servers even if one fails.
 */
export async function listExternalToolsForWorkspace(
  workspaceId: string,
): Promise<ExternalToolsBundle> {
  const cached = CACHE.get(workspaceId)
  if (cached && Date.now() - cached.refreshedAt < CACHE_TTL_MS) {
    return cached
  }

  const bundle = await discoverAll(workspaceId)
  CACHE.set(workspaceId, bundle)
  return bundle
}

/**
 * Discover-all helper — fans out to every configured server in parallel.
 */
async function discoverAll(workspaceId: string): Promise<ExternalToolsBundle> {
  const settings = await getWorkspaceSettings(workspaceId).catch(() => null)
  const servers  = settings?.mcpServers ?? []

  if (servers.length === 0) {
    return { workspaceId, tools: [], servers: [], refreshedAt: Date.now() }
  }

  const results = await Promise.all(servers.map(async (cfg): Promise<{
    status: McpServerStatus
    tools:  AnyNovaTool[]
  }> => {
    const res = await discoverServerTools(workspaceId, cfg)
    if (res.ok) {
      return {
        status: {
          name:        cfg.name,
          transport:   cfg.transport,
          url:         cfg.url,
          state:       "ready",
          toolNames:   res.toolNames,
          refreshedAt: Date.now(),
        },
        tools: res.tools,
      }
    }
    return {
      status: {
        name:        cfg.name,
        transport:   cfg.transport,
        url:         cfg.url,
        state:       res.reason.toLowerCase().includes("timed out") ? "degraded" : "failed" as McpClientState,
        toolNames:   [],
        lastError:   res.reason,
      },
      tools: [],
    }
  }))

  return {
    workspaceId,
    tools:       results.flatMap(r => r.tools),
    servers:     results.map(r => r.status),
    refreshedAt: Date.now(),
  }
}

/**
 * Force a cache flush — call after the user edits the mcpServers setting
 * so the next chat turn picks up the change immediately.
 */
export function invalidateMcpCache(workspaceId: string): void {
  CACHE.delete(workspaceId)
}

/**
 * Lifecycle snapshot for /doctor. Cheap — uses the cache; doesn't connect.
 * If nothing's cached we kick a discovery so /doctor's view is accurate.
 */
export async function listMcpServerStatuses(workspaceId: string): Promise<WorkspaceMcpStatus> {
  const bundle = await listExternalToolsForWorkspace(workspaceId)
  return {
    workspaceId,
    servers:   bundle.servers,
    toolCount: bundle.tools.length,
  }
}
