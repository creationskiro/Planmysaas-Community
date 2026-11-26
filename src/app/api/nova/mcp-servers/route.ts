/**
 * GET /api/nova/mcp-servers   → workspace's external MCP servers + lifecycle
 * PUT /api/nova/mcp-servers   → owner-only: replace the full mcpServers list
 *
 * Thin wrapper over NovaSettings.mcpServers + the existing client cache —
 * lets the marketplace UI read + write without composing settings JSON
 * by hand. Cache invalidation runs on every successful PUT.
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { withErrorLog } from "@/lib/observability/wrap"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"

import {
  getWorkspaceSettings, writeWorkspaceSettings,
} from "@/lib/nova/settings/repo"
import { invalidateMcpCache, listMcpServerStatuses } from "@/lib/nova/mcp/client"

const ServerSchema = z.object({
  name:      z.string().min(1).max(40),
  transport: z.enum(["http", "sse", "stdio"]),
  url:       z.string().min(1).max(500),
  authToken: z.string().max(500).optional(),
}).strict()

const PutSchema = z.object({
  servers: z.array(ServerSchema).max(10),
}).strict()

async function ownerWorkspaceId(userId: string): Promise<string | null> {
  const ws = await db.workspace.findFirst({
    where:   { ownerId: userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select:  { id: true },
  })
  return ws?.id ?? null
}

async function memberWorkspaceId(userId: string): Promise<string | null> {
  const ws = await db.workspace.findFirst({
    where:   { OR: [{ ownerId: userId }, { members: { some: { userId } } }], deletedAt: null },
    orderBy: { createdAt: "asc" },
    select:  { id: true },
  })
  return ws?.id ?? null
}

export const GET = withErrorLog(async () => {
  const payload = await getSessionPayload().catch(() => null)
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const wsId = await memberWorkspaceId(payload.sub)
  if (!wsId) return NextResponse.json({ error: "No workspace" }, { status: 404 })

  const settings = await getWorkspaceSettings(wsId)
  const servers  = settings?.mcpServers ?? []
  const status   = await listMcpServerStatuses(wsId).catch(() => ({ workspaceId: wsId, servers: [], toolCount: 0 }))

  // Merge config + live status by name. status.servers carries `state` /
  // `lastError` / `toolNames` which the config doesn't.
  const byName = new Map(status.servers.map(s => [s.name, s]))
  const merged = servers.map(cfg => {
    const live = byName.get(cfg.name)
    return {
      name:        cfg.name,
      transport:   cfg.transport,
      url:         cfg.url,
      hasAuthToken: !!cfg.authToken,
      state:       live?.state       ?? "connecting",
      toolNames:   live?.toolNames   ?? [],
      lastError:   live?.lastError   ?? null,
      refreshedAt: live?.refreshedAt ?? null,
    }
  })

  return NextResponse.json(
    {
      workspaceId: wsId,
      servers:     merged,
      toolCount:   status.toolCount,
      isOwner:     await ownerWorkspaceId(payload.sub) === wsId,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  )
})

export const PUT = withErrorLog(async (req: NextRequest) => {
  const payload = await getSessionPayload().catch(() => null)
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const wsId = await ownerWorkspaceId(payload.sub)
  if (!wsId) return NextResponse.json({ error: "Only the workspace owner can edit MCP servers." }, { status: 403 })

  let raw: unknown
  try { raw = await req.json() } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }
  const parsed = PutSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", details: parsed.error.format() }, { status: 400 })
  }

  // Reject unique-name collisions early (Zod won't catch this).
  const names = new Set<string>()
  for (const s of parsed.data.servers) {
    if (names.has(s.name)) return NextResponse.json({ error: `Duplicate server name: "${s.name}"` }, { status: 400 })
    names.add(s.name)
  }

  // Stdio transport not supported on serverless. Block at the API so the
  // client UI doesn't have to (defense in depth).
  for (const s of parsed.data.servers) {
    if (s.transport === "stdio") {
      return NextResponse.json({
        error: `Server "${s.name}" uses stdio transport — not supported on this deployment. Use a hosted server with transport: "http" or "sse" instead.`,
      }, { status: 400 })
    }
  }

  const existing = (await getWorkspaceSettings(wsId)) ?? {}
  await writeWorkspaceSettings(wsId, {
    ...existing,
    mcpServers: parsed.data.servers,
  })
  invalidateMcpCache(wsId)

  return NextResponse.json({ ok: true, count: parsed.data.servers.length }, { status: 200 })
})
