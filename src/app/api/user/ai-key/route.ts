/**
 * /api/user/ai-key — the signed-in founder's own Anthropic API key.
 *
 *   GET     → { key: { last4, createdAt, lastUsedAt, lastError } | null }
 *   PUT     { key: "sk-ant-…" } → checked with Anthropic, saved encrypted
 *   PATCH   { useForRuns: boolean } → run validations on it, or not
 *   DELETE  → removed (the row is deleted)
 *
 * The key itself is never sent back. With one saved, idea validation can run
 * on it (run-v2 { ownKey: true }) for the flat own-AI step fee per section.
 */

import { NextRequest, NextResponse } from "next/server"
import { getUser } from "@/lib/auth"
import { rateLimit } from "@/lib/security"
import { getKeyStatus, KeyError, removeAnthropicKey, saveAnthropicKey, setUseForRuns } from "@/lib/ai/user-keys"

export async function GET() {
  const user = await getUser().catch(() => null)
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json({ key: await getKeyStatus(user.userId) })
}

export async function PUT(req: NextRequest) {
  const user = await getUser().catch(() => null)
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  // Each save asks Anthropic about the key; bound how fast keys can be tried.
  const rl = await rateLimit(`ai-key:${user.userId}`, { limit: 5, windowMs: 60_000 })
  if (!rl.allowed) return NextResponse.json({ error: "Too many tries. Wait a minute and try again." }, { status: 429 })

  let raw = ""
  try {
    const body = await req.json() as { key?: unknown }
    raw = typeof body.key === "string" ? body.key : ""
  } catch { /* handled below */ }
  if (!raw.trim()) return NextResponse.json({ error: "Paste your Anthropic API key." }, { status: 400 })

  try {
    return NextResponse.json({ key: await saveAnthropicKey(user.userId, raw) })
  } catch (e) {
    if (e instanceof KeyError) {
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.code === "unreachable" ? 502 : 400 })
    }
    throw e
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getUser().catch(() => null)
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await req.json().catch(() => ({})) as { useForRuns?: unknown }
  if (typeof body.useForRuns !== "boolean") return NextResponse.json({ error: "useForRuns must be true or false." }, { status: 400 })
  const key = await setUseForRuns(user.userId, body.useForRuns)
  if (!key) return NextResponse.json({ error: "No key saved." }, { status: 404 })
  return NextResponse.json({ key })
}

export async function DELETE() {
  const user = await getUser().catch(() => null)
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  await removeAnthropicKey(user.userId)
  return NextResponse.json({ key: null })
}
