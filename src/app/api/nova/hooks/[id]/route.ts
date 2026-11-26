/**
 * PUT    /api/nova/hooks/[id]   — update fields on an existing hook
 * DELETE /api/nova/hooks/[id]   — remove a hook
 *
 * Owner-only, scoped to the caller's first owned workspace. Same security
 * rationale as POST /api/nova/hooks (sandboxed code, but still server-side).
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { withErrorLog } from "@/lib/observability/wrap"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"

import { deleteHook, updateHook } from "@/lib/nova/hooks/repo"
import { HOOK_EVENTS, type HookEvent } from "@/lib/nova/hooks/types"

const PutSchema = z.object({
  name:    z.string().min(1).max(80).optional(),
  event:   z.enum(HOOK_EVENTS as [HookEvent, ...HookEvent[]]).optional(),
  code:    z.string().min(1).max(8_000).optional(),
  enabled: z.boolean().optional(),
}).strict()

async function ownerWorkspaceId(userId: string): Promise<string | null> {
  const ws = await db.workspace.findFirst({
    where:   { ownerId: userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select:  { id: true },
  })
  return ws?.id ?? null
}

export const PUT = withErrorLog(async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const payload = await getSessionPayload().catch(() => null)
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const workspaceId = await ownerWorkspaceId(payload.sub)
  if (!workspaceId) return NextResponse.json({ error: "Only workspace owners can manage hooks." }, { status: 403 })

  const { id } = await params
  let raw: unknown
  try { raw = await req.json() } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }) }
  const parsed = PutSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", details: parsed.error.format() }, { status: 400 })
  }

  try {
    const hook = await updateHook(workspaceId, id, parsed.data)
    if (!hook) return NextResponse.json({ error: "Hook not found." }, { status: 404 })
    return NextResponse.json({ hook }, { status: 200 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "update failed" }, { status: 400 })
  }
})

export const DELETE = withErrorLog(async (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const payload = await getSessionPayload().catch(() => null)
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const workspaceId = await ownerWorkspaceId(payload.sub)
  if (!workspaceId) return NextResponse.json({ error: "Only workspace owners can manage hooks." }, { status: 403 })

  const { id } = await params
  const ok = await deleteHook(workspaceId, id)
  if (!ok) return NextResponse.json({ error: "Hook not found." }, { status: 404 })
  return NextResponse.json({ ok: true }, { status: 200 })
})
