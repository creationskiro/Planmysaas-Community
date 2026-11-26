/**
 * MCP access keys: how an AI agent (Claude Code, Cursor, Claude Desktop, any
 * MCP client) signs in to this install as one member.
 *
 * A member creates a key in Settings → Agents (MCP). Only its SHA-256 is
 * stored (ApiKey.keyHash); the raw key is shown once. A key acts as the member
 * who made it, in the workspace it was made in, and stops working the moment
 * it is revoked or the member's account is suspended.
 */

import crypto from "node:crypto"
import { db } from "@/lib/db"

const KEY_PREFIX = "pms_ce_"
const KEY_BODY_HEX = 40

export function generateMcpKey(): { raw: string; hash: string; preview: string } {
  const raw = `${KEY_PREFIX}${crypto.randomBytes(KEY_BODY_HEX / 2).toString("hex")}`
  return { raw, hash: hashKey(raw), preview: `${raw.slice(0, KEY_PREFIX.length + 4)}…${raw.slice(-4)}` }
}

export function hashKey(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex")
}

function isKeyFormat(v: string): boolean {
  return v.startsWith(KEY_PREFIX) && /^[0-9a-f]+$/.test(v.slice(KEY_PREFIX.length)) && v.length === KEY_PREFIX.length + KEY_BODY_HEX
}

/** The raw key from `X-API-Key` or `Authorization: Bearer …`, if any. */
export function keyFromRequest(req: Request): string | null {
  const header = req.headers.get("x-api-key")?.trim()
  if (header) return header
  const auth = req.headers.get("authorization")?.trim()
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim()
  return null
}

export interface McpAuth {
  keyId: string
  userId: string
  workspaceId: string
  email: string
  name: string | null
  tokenVersion: number
}

/** Resolve a request's key to its member, or null when it is missing, wrong,
 *  revoked, or belongs to a suspended account or a workspace they left. */
export async function authenticateMcpKey(req: Request): Promise<McpAuth | null> {
  const raw = keyFromRequest(req)
  if (!raw || !isKeyFormat(raw)) return null
  const key = await db.apiKey.findUnique({
    where: { keyHash: hashKey(raw) },
    select: {
      id: true, workspaceId: true, revokedAt: true,
      user: { select: { id: true, email: true, name: true, tokenVersion: true, isSuspended: true, emailVerified: true } },
      workspace: { select: { deletedAt: true, ownerId: true, members: { select: { userId: true } } } },
    },
  })
  if (!key || key.revokedAt || !key.user || key.user.isSuspended || !key.user.emailVerified) return null
  const ws = key.workspace
  if (!ws || ws.deletedAt) return null
  const isMember = ws.ownerId === key.user.id || ws.members.some(m => m.userId === key.user.id)
  if (!isMember) return null

  // Usage signals; never block the call on them.
  db.apiKey.update({
    where: { id: key.id },
    data: { lastUsedAt: new Date(), usageCount: { increment: 1 }, lastUsedUA: req.headers.get("user-agent")?.slice(0, 200) ?? null },
  }).catch(() => {})

  return {
    keyId: key.id,
    userId: key.user.id,
    workspaceId: key.workspaceId,
    email: key.user.email,
    name: key.user.name,
    tokenVersion: key.user.tokenVersion ?? 0,
  }
}
