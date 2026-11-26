/**
 * /api/mcp — MCP server (Streamable HTTP) for AI agents.
 *
 * Sign in with a key from Settings → Agents (MCP), sent as `X-API-Key` or
 * `Authorization: Bearer <key>`. Tools: src/lib/mcp/server.ts.
 *
 *   {
 *     "mcpServers": {
 *       "planmysaas": {
 *         "type": "http",
 *         "url": "https://your-install.example.com/api/mcp",
 *         "headers": { "X-API-Key": "pms_ce_..." }
 *       }
 *     }
 *   }
 */

import { NextRequest, NextResponse } from "next/server"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"

import { authenticateMcpKey } from "@/lib/mcp/keys"
import { buildMcpServer } from "@/lib/mcp/server"
import { rateLimit, getClientIP } from "@/lib/security"

export const runtime = "nodejs"
// A validation step can run prefetches (forums, trademark lookups).
export const maxDuration = 120

function clientNameFrom(req: NextRequest): string | null {
  const ua = req.headers.get("user-agent") ?? ""
  const m = ua.match(/^([A-Za-z][\w .-]{1,40})\//)
  return m ? m[1].trim() : null
}

async function handle(req: NextRequest): Promise<Response> {
  const ip = getClientIP(req)
  const rl = await rateLimit(`mcp:${ip}`, { limit: 240, windowMs: 60_000 })
  if (!rl.allowed) return NextResponse.json({ error: "Too many requests. Slow down." }, { status: 429 })

  const auth = await authenticateMcpKey(req)
  if (!auth) {
    return NextResponse.json(
      { error: "Missing or invalid key. Create one in Settings → Agents (MCP) and send it as X-API-Key." },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="planmysaas"' } },
    )
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: each request stands alone
    enableJsonResponse: true,
  })
  const server = buildMcpServer(auth, clientNameFrom(req))
  await server.connect(transport)
  return transport.handleRequest(req)
}

export const POST = handle
export const GET = handle
export const DELETE = handle
