/**
 * POST /api/nova/commands  — slash command dispatcher
 *
 * Distinct from /api/nova/chat — slash commands are USER-invoked,
 * synchronous, and bypass the agent loop entirely. They return a
 * CommandResult that the UI renders inline.
 *
 * Request:
 *   { name: string, args?: string, projectId?: string, sessionId?: string }
 *
 * Response:
 *   200 { ok: true, text, data? }
 *   200 { ok: false, error }
 *   400 invalid body
 *   401 not signed in
 *   403 not allowed in this scope
 *   404 unknown command
 */

import { NextRequest, NextResponse } from "next/server"
import { withErrorLog } from "@/lib/observability/wrap"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { getSessionPayload } from "@/lib/jwt"

import { getCommand } from "@/lib/nova/commands"
import "@/lib/nova/commands"  // side-effect: register all commands
import { buildToolContext } from "@/lib/nova/persistence"
import type { Capability, PermissionMode } from "@/lib/nova/tools/types"
import { currentMeter, startRun } from "@/lib/ai/usage-context"
import { billRunQuietly } from "@/lib/credits/ledger"
import { balanceGateOr402 } from "@/lib/credits/http"

interface PostBody {
  name:       string
  args?:      string
  projectId?: string
  sessionId?: string
}

function parseBody(raw: unknown): { ok: true; body: PostBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Body must be JSON object" }
  const r = raw as Record<string, unknown>
  if (typeof r.name !== "string" || !r.name.match(/^[a-z][a-z0-9_-]{0,40}$/i)) {
    return { ok: false, error: "name must be a valid command identifier" }
  }
  return {
    ok: true,
    body: {
      name:      r.name,
      args:      typeof r.args === "string" ? r.args.slice(0, 1000) : undefined,
      projectId: typeof r.projectId === "string" ? r.projectId : undefined,
      sessionId: typeof r.sessionId === "string" ? r.sessionId : undefined,
    },
  }
}

export const POST = withErrorLog(async (req: NextRequest) => {
  const raw = await req.json().catch(() => null)
  const parsed = parseBody(raw)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const body = parsed.body

  // Auth — even no-project commands need a signed-in user.
  const payload = await getSessionPayload().catch(() => null)
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // Look up the command before any DB work.
  const cmd = getCommand(body.name)
  if (!cmd) {
    return NextResponse.json({ error: `Unknown command: /${body.name}` }, { status: 404 })
  }

  // Resolve workspaceId + capabilities. If projectId is given, route through
  // verifyProjectOwnership so capabilities reflect the user's role on that
  // specific project.
  let workspaceId = ""
  let capabilities: Capability[] = ["canRead"]
  let permissionMode: PermissionMode = "read-only"

  if (body.projectId) {
    const guard = await verifyProjectOwnership(Promise.resolve({ id: body.projectId }))
    if (guard instanceof NextResponse) return guard
    workspaceId = guard.project.workspaceId

    const caps: Capability[] = ["canRead"]
    if (guard.canWrite)  caps.push("canWrite")
    if (guard.canRunAI)  caps.push("canRunAI")
    if (guard.canDelete) caps.push("canDelete")
    if (guard.canExport) caps.push("canExport")
    capabilities = caps
    permissionMode =
      caps.includes("canDelete") ? "owner" :
      caps.includes("canWrite")  ? "editor" :
                                   "read-only"
  } else if (cmd.requiresProject) {
    return NextResponse.json(
      { error: `/${body.name} requires a projectId in the request body` },
      { status: 400 },
    )
  } else {
    // No project context — find any workspace the user owns/belongs to so
    // the command has SOME scope. /doctor without a project still works.
    const { db } = await import("@/lib/db")
    const ws = await db.workspace.findFirst({
      where: { OR: [{ ownerId: payload.sub }, { members: { some: { userId: payload.sub } } }] },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    })
    workspaceId = ws?.id ?? ""
  }

  // /status, /cost and /doctor read the session they're given. The id comes
  // from the browser, so only the caller's own session is passed on.
  let sessionId: string | undefined
  if (body.sessionId) {
    const { db } = await import("@/lib/db")
    const own = await db.novaSession.findFirst({
      where:  { id: body.sessionId, userId: payload.sub, ...(body.projectId ? { projectId: body.projectId } : {}) },
      select: { id: true },
    }).catch(() => null)
    sessionId = own?.id
  }

  const ctx = buildToolContext({
    userId:         payload.sub,
    workspaceId,
    projectId:      body.projectId,
    sessionId,
    permissionMode,
    capabilities,
  })

  // /compact calls a model; the other commands only read. Metered credits:
  // no balance, no model call (a no-op on fixed credits).
  if (cmd.name === "compact") {
    const outOfCredits = await balanceGateOr402(workspaceId)
    if (outOfCredits) return outOfCredits
  }
  // One metered run per command, billed at usage when it called a model.
  const bill = { workspaceId, action: `nova.${cmd.name}`, userId: payload.sub, projectId: body.projectId ?? null }
  startRun({ ...bill, workspaceId: workspaceId || null })

  try {
    const result = await cmd.execute({ ctx, args: body.args ?? "" })
    if (workspaceId && currentMeter()?.costUsd) await billRunQuietly(bill)
    return NextResponse.json(result, { status: 200, headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Command execution failed"
    return NextResponse.json({ ok: false, error: msg }, { status: 500 })
  }
})
