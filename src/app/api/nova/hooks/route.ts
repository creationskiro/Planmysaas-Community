/**
 * GET  /api/nova/hooks   — list workspace hooks (caller's first workspace)
 * POST /api/nova/hooks   — create a new hook (workspace OWNER only)
 *
 * Per spec §3.2 user-defined hooks are workspace-owner-only because the
 * code runs server-side in a vm sandbox — non-owners with workspace access
 * shouldn't be able to register code that fires on every member's chat.
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { withErrorLog } from "@/lib/observability/wrap"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"

import { createHook, loadHooksForWorkspace } from "@/lib/nova/hooks/repo"
import { HOOK_EVENTS, type HookEvent } from "@/lib/nova/hooks/types"

const PostSchema = z.object({
  name:    z.string().min(1).max(80),
  event:   z.enum(HOOK_EVENTS as [HookEvent, ...HookEvent[]]),
  code:    z.string().min(1).max(8_000),
  enabled: z.boolean().optional(),
}).strict()

async function resolveWorkspace(userId: string, requireOwner: boolean): Promise<
  | { ok: true; workspaceId: string }
  | { ok: false; status: number; error: string }
> {
  const ws = await db.workspace.findFirst({
    where:   { ownerId: userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select:  { id: true },
  })
  if (!ws) {
    if (requireOwner) return { ok: false, status: 403, error: "Only workspace owners can manage hooks." }
    // Fall back to membership for read paths.
    const member = await db.workspace.findFirst({
      where:   { members: { some: { userId } }, deletedAt: null },
      orderBy: { createdAt: "asc" },
      select:  { id: true },
    })
    if (!member) return { ok: false, status: 404, error: "No workspace found." }
    return { ok: true, workspaceId: member.id }
  }
  return { ok: true, workspaceId: ws.id }
}

export const GET = withErrorLog(async () => {
  const payload = await getSessionPayload().catch(() => null)
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const ws = await resolveWorkspace(payload.sub, /* requireOwner */ false)
  if (!ws.ok) return NextResponse.json({ error: ws.error }, { status: ws.status })

  const hooks = await loadHooksForWorkspace(ws.workspaceId)
  return NextResponse.json(
    { hooks, workspaceId: ws.workspaceId, supportedEvents: HOOK_EVENTS },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  )
})

export const POST = withErrorLog(async (req: NextRequest) => {
  const payload = await getSessionPayload().catch(() => null)
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const ws = await resolveWorkspace(payload.sub, /* requireOwner */ true)
  if (!ws.ok) return NextResponse.json({ error: ws.error }, { status: ws.status })

  let raw: unknown
  try { raw = await req.json() } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }) }
  const parsed = PostSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", details: parsed.error.format() }, { status: 400 })
  }

  try {
    const hook = await createHook(ws.workspaceId, parsed.data)
    return NextResponse.json({ hook }, { status: 201 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "create failed" }, { status: 400 })
  }
})
