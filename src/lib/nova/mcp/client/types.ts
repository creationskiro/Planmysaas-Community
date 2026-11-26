/**
 * MCP client (consume external MCP servers) — type contracts.
 * Spec §8.1, P3.1.
 */

import type { MCPServerConfig } from "../../settings/types"
import type { AnyNovaTool } from "../../tools/types"

/** Lifecycle state for a single external MCP server. */
export type McpClientState = "connecting" | "ready" | "degraded" | "failed"

export interface McpServerStatus {
  /** Workspace-supplied display name. */
  name:        string
  transport:   MCPServerConfig["transport"]
  url:         string
  state:       McpClientState
  /** Tools discovered from this server (registered as `mcp.<name>.<tool>`). */
  toolNames:   string[]
  /** Time of last successful tools/list (epoch ms). */
  refreshedAt?: number
  /** Last error message if state is degraded/failed. */
  lastError?:   string
}

/**
 * Snapshot of all external MCP servers for a workspace. Returned by
 * `listMcpServerStatuses(workspaceId)` and surfaced in /doctor.
 */
export interface WorkspaceMcpStatus {
  workspaceId: string
  servers:     McpServerStatus[]
  /** Aggregate count of registered external tools across all servers. */
  toolCount:   number
}

/**
 * Internal cache shape — what listExternalToolsForWorkspace() resolves to.
 */
export interface ExternalToolsBundle {
  workspaceId: string
  tools:       AnyNovaTool[]
  servers:     McpServerStatus[]
  /** Cache TTL — re-fetch when older than this (epoch ms). */
  refreshedAt: number
}
