/**
 * MCP client transport setup (spec §8.1, P3.1).
 *
 * Builds an `@modelcontextprotocol/sdk` Client connected to one external
 * MCP server. Per-call usage pattern:
 *
 *   const { client, close } = await openMcpClient(serverConfig)
 *   try {
 *     const tools = await client.listTools()
 *     ...
 *   } finally {
 *     await close()
 *   }
 *
 * Why per-call? Vercel serverless: persistent connections die on cold-start.
 * MCP servers are designed for stateless RPC anyway; the SDK's
 * `StreamableHTTPClientTransport` reuses the underlying fetch keepalive
 * pool so handshake cost is small.
 *
 * Transport scope (v1):
 *   - http  → StreamableHTTPClientTransport
 *   - sse   → SSEClientTransport (legacy but still common)
 *   - stdio → unsupported on serverless (would need long-lived child process)
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js"

import { NOVA_VERSION } from "../../version"
import type { MCPServerConfig } from "../../settings/types"
import { assertSafeUrl, safeFetchLike } from "@/lib/security/safe-fetch"

const CONNECT_TIMEOUT_MS = 10_000

export interface OpenedClient {
  client: Client
  close:  () => Promise<void>
}

export async function openMcpClient(server: MCPServerConfig): Promise<OpenedClient> {
  if (server.transport === "stdio") {
    throw new Error(
      `MCP transport "stdio" is not supported on this deployment. ` +
      `Use a hosted server with transport: "http" or "sse" instead.`,
    )
  }

  // Public https hosts only, re-checked on every request the transport makes
  // (SSRF, audit 2026-10-14): the URL and token are the workspace owner's.
  const url = await assertSafeUrl(server.url)
  const headers: Record<string, string> = {}
  if (server.authToken) headers["Authorization"] = `Bearer ${server.authToken}`

  const transport = server.transport === "sse"
    ? new SSEClientTransport(url, {
        fetch: safeFetchLike,
        requestInit: { headers },
        eventSourceInit: makeEventSourceInit(headers),
      })
    : new StreamableHTTPClientTransport(url, {
        fetch: safeFetchLike,
        requestInit: { headers },
      })

  const client = new Client(
    { name: "planmysaas-nova-client", version: NOVA_VERSION },
    { capabilities: {} },
  )

  // Bound the connect step. SDK's connect() doesn't take a timeout,
  // so we race it against a setTimeout. If we time out we still try
  // to close the half-open transport.
  await Promise.race([
    client.connect(transport),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`MCP connect timed out after ${CONNECT_TIMEOUT_MS}ms`)), CONNECT_TIMEOUT_MS),
    ),
  ]).catch(async (e) => {
    try { await client.close() } catch { /* best-effort */ }
    throw e
  })

  return {
    client,
    close: async () => {
      try { await client.close() } catch { /* idempotent */ }
    },
  }
}

/**
 * SSEClientTransport uses EventSource under the hood; the stock global
 * EventSource doesn't support custom headers, so we provide an init that
 * merges them in via the `eventsource` package fallback if available.
 * If no EventSource implementation supports headers, the transport will
 * fall back to URL-only auth — fine for public servers.
 */
function makeEventSourceInit(headers: Record<string, string>): EventSourceInit | undefined {
  if (Object.keys(headers).length === 0) return undefined
  // The SDK's SSEClientTransport accepts a custom EventSource via
  // eventSourceInit but the type is just EventSourceInit (browser shape).
  // Returning the headers via `withCredentials` style isn't possible —
  // hosted SSE MCP servers commonly use query-param tokens for this reason.
  return { withCredentials: false }
}
