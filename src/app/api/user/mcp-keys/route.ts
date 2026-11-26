/**
 * /api/user/mcp-keys — the signed-in member's keys for AI agents (/api/mcp).
 *
 *   GET   → { keys: [{ id, name, preview, workspaceId, createdAt, lastUsedAt, usageCount }] }
 *   POST  { name } → { key: <row>, raw: "pms_ce_…" }   (raw is shown once)
 *
 * A key acts as this member in the workspace that is active when it is made.
 */

import { NextRequest, NextResponse } from "next/server"
import { getUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { rateLimit } from "@/lib/security"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { generateMcpKey } from "@/lib/mcp/keys"

const MAX_ACTIVE_KEYS = 10

const select = {
  id: true, name: true, keyPreview: true, workspaceId: true, createdAt: true, lastUsedAt: true, usageCount: true,
  workspace: { select: { name: true } },
} as const

type Row = { id: string; name: string; keyPreview: string; workspaceId: string; createdAt: Date; lastUsedAt: Date | null; usageCount: number; workspace: { name: string } | null }

function dto(k: Row) {
  return {
    id: k.id, name: k.name, preview: k.keyPreview, workspaceId: k.workspaceId, workspaceName: k.workspace?.name ?? null,
    createdAt: k.createdAt.toISOString(), lastUsedAt: k.lastUsedAt?.toISOString() ?? null, usageCount: k.usageCount,
  }
}

export async function GET() {
  const user = await getUser().catch(() => null)
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const keys = await db.apiKey.findMany({
    where: { userId: user.userId, revokedAt: null },
    orderBy: { createdAt: "desc" },
    select,
  })
  return NextResponse.json({ keys: keys.map(dto) })
}

export async function POST(req: NextRequest) {
  const user = await getUser().catch(() => null)
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const rl = await rateLimit(`mcp-keys:create:${user.userId}`, { limit: 10, windowMs: 60 * 60_000 })
  if (!rl.allowed) return NextResponse.json({ error: "Too many keys made in the last hour. Try again later." }, { status: 429 })

  let name = ""
  try {
    const body = await req.json() as { name?: unknown }
    name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : ""
  } catch { /* handled below */ }
  if (!name) return NextResponse.json({ error: "Give the key a name, such as the agent that will use it." }, { status: 400 })

  const workspaceId = await getActiveWorkspaceId()
  if (!workspaceId) return NextResponse.json({ error: "No workspace selected." }, { status: 400 })

  const active = await db.apiKey.count({ where: { userId: user.userId, revokedAt: null } })
  if (active >= MAX_ACTIVE_KEYS) {
    return NextResponse.json({ error: `You have ${MAX_ACTIVE_KEYS} keys. Revoke one you no longer use first.` }, { status: 400 })
  }

  const { raw, hash, preview } = generateMcpKey()
  const key = await db.apiKey.create({
    data: { userId: user.userId, workspaceId, name, keyHash: hash, keyPreview: preview },
    select,
  })
  return NextResponse.json({ key: dto(key), raw }, { status: 201 })
}
