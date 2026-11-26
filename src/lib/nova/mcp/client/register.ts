/**
 * Convert an external MCP server's tool list into NovaTool entries
 * that plug into our existing tool registry path (spec §8.1, P3.1).
 *
 * Naming: `mcp.<serverName>.<toolName>` so they're visually distinct
 * from native tools and conflicts impossible.
 *
 * Permission mapping (§8.1):
 *   - readOnlyHint:    true  → capability: "canRead",  intent: "read"
 *   - destructiveHint: true  → capability: "canWrite", intent: "write", requireApproval
 *   - default                → capability: "canWrite", intent: "write"
 *
 * Input schema: external MCP tools advertise JSON Schema. We wrap it in
 * a permissive Zod schema that accepts the raw object — validation
 * happens upstream at the MCP server. (Strict client-side validation
 * would require importing a JSON-Schema → Zod converter; deferred.)
 */

import { z } from "zod"

import { openMcpClient } from "./connect"
import type { MCPServerConfig } from "../../settings/types"
import type { AnyNovaTool, Capability, ToolIntent } from "../../tools/types"
import { ok, err, ERR } from "../../tools/envelope"
import { emitEvent } from "../../events"

/** Discovered external MCP tool descriptor (subset of the MCP spec shape). */
interface DiscoveredTool {
  name:        string
  description?: string
  inputSchema?: Record<string, unknown>
  annotations?: {
    readOnlyHint?:    boolean
    destructiveHint?: boolean
    openWorldHint?:   boolean
    idempotentHint?:  boolean
    title?:           string
  }
  _meta?: Record<string, unknown>
}

/** Result of fetching tools from one server. */
export interface DiscoveryResult {
  ok:        true
  tools:     AnyNovaTool[]
  toolNames: string[]
}
export interface DiscoveryFailure {
  ok:        false
  reason:    string
}

const NAMESPACE_PREFIX = "mcp."

export async function discoverServerTools(
  workspaceId: string,
  server:      MCPServerConfig,
): Promise<DiscoveryResult | DiscoveryFailure> {
  let opened
  try {
    opened = await openMcpClient(server)
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Failed to connect" }
  }

  try {
    const list = await opened.client.listTools()
    const tools: AnyNovaTool[] = []
    const names: string[] = []

    for (const t of (list?.tools ?? []) as DiscoveredTool[]) {
      if (!t.name) continue
      const novaTool = adaptTool(workspaceId, server, t)
      tools.push(novaTool)
      names.push(novaTool.name)
    }
    return { ok: true, tools, toolNames: names }
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "tools/list failed" }
  } finally {
    await opened.close()
  }
}

// ─── Adaptation ───────────────────────────────────────────────────────

function adaptTool(
  workspaceId: string,
  server:      MCPServerConfig,
  ext:         DiscoveredTool,
): AnyNovaTool {
  const safeName = sanitizeName(server.name)
  const fullName = `${NAMESPACE_PREFIX}${safeName}.${ext.name}`

  const isReadOnly    = ext.annotations?.readOnlyHint    === true
  const isDestructive = ext.annotations?.destructiveHint === true

  const capability: Capability = isReadOnly ? "canRead" : "canWrite"
  const intent:     ToolIntent = isReadOnly ? "read"    : "write"

  // Permissive input schema — external MCP server is the validator.
  // We pass through the raw object so the adapter doesn't crash on
  // unknown shapes.
  const inputSchema = z.record(z.string(), z.unknown())

  const description = ext.description?.trim()
    ? `[external MCP · ${server.name}] ${ext.description}`
    : `External tool from MCP server "${server.name}".`

  const novaTool: AnyNovaTool = {
    name:        fullName,
    description,
    inputSchema:  inputSchema as unknown as AnyNovaTool["inputSchema"],
    capability,
    intent,
    requireApproval: isDestructive || undefined,
    annotations: {
      ...(ext.annotations?.readOnlyHint    !== undefined ? { readOnlyHint:    ext.annotations.readOnlyHint    } : {}),
      ...(ext.annotations?.destructiveHint !== undefined ? { destructiveHint: ext.annotations.destructiveHint } : {}),
      ...(ext.annotations?.openWorldHint   !== undefined ? { openWorldHint:   ext.annotations.openWorldHint   } : { openWorldHint: true }),
    },

    async execute(input, ctx) {
      void ctx // workspace already pinned via the closure over `server`

      let opened
      try {
        opened = await openMcpClient(server)
      } catch (e) {
        const reason = e instanceof Error ? e.message : "MCP server unreachable"
        void emitEvent({
          projectId: ctx.projectId ?? "",
          type:      "nova.mcp.degraded",
          severity:  "error",
          payload:   { server: server.name, tool: ext.name, error: reason },
        })
        return err(ERR.EXTERNAL_API, `MCP server "${server.name}" unreachable: ${reason}`, { retryable: true })
      }

      try {
        const result = await opened.client.callTool({
          name:      ext.name,
          arguments: (input ?? {}) as Record<string, unknown>,
        })

        // MCP CallToolResult: { content: [{type, text|...}], isError? }
        const r = result as { content?: Array<{ type: string; text?: string }>, isError?: boolean }

        if (r.isError) {
          const text = (r.content?.find(c => c.type === "text")?.text) ?? "External MCP tool returned an error."
          return err(ERR.EXTERNAL_API, text)
        }

        // Surface the text content blocks joined; structured content
        // would need a richer adapter (deferred).
        const texts = (r.content ?? []).filter(c => c.type === "text").map(c => c.text ?? "")
        const data  = texts.length > 0 ? texts.join("\n") : r

        return ok({ source: server.name, toolName: ext.name, data, raw: r })
      } catch (e) {
        const reason = e instanceof Error ? e.message : "MCP tool call failed"
        return err(ERR.EXTERNAL_API, reason, { retryable: true })
      } finally {
        await opened.close()
      }
    },
  }

  void workspaceId // reserved for future per-workspace credit accounting
  return novaTool
}

function sanitizeName(raw: string): string {
  // Allow a-zA-Z0-9_- only — same constraint the AI SDK adapter applies.
  return raw.toLowerCase().replace(/[^a-z0-9_-]+/g, "_").slice(0, 40) || "server"
}
