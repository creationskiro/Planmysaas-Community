/**
 * GET /api/nova/feature-status
 *
 * Tiny status endpoint the AiCommandPanel hits on mount to learn whether
 * to use the v2 (`/api/nova/chat`) or v1 (`/api/ai/command`) backend.
 *
 * Response shape (always 200, even when not signed in — defaults to OFF):
 *   {
 *     v2Enabled: boolean,
 *     reason:    "env_override" | "db_flag" | "off",
 *     version:   "3.4.0",
 *     channel:   "dev"
 *   }
 *
 * No-store so flag flips propagate immediately. The downstream isFlag()
 * still has its own 15s cache on the DB read.
 */

import { NextRequest, NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { withErrorLog } from "@/lib/observability/wrap"

import { novaV2EnablementReason } from "@/lib/nova/feature-flag"
import { NOVA_VERSION, NOVA_CHANNEL, NOVA_TOOL_CATALOG_VERSION } from "@/lib/nova/version"
import { listTools } from "@/lib/nova/tools/registry"
import "@/lib/nova/tools"  // side-effect: register all tools so listTools() returns the full set

export const GET = withErrorLog(async (req: NextRequest) => {
  const payload = await getSessionPayload().catch(() => null)
  if (!payload) {
    // Expose env override on the unauth path too so testers can verify
    // the route sees the env flag without needing browser cookies.
    // (process.env access is server-side; not a leak.)
    return NextResponse.json(
      {
        v2Enabled: false, reason: "off",
        version: NOVA_VERSION, channel: NOVA_CHANNEL,
        toolCount: 0, catalogVersion: NOVA_TOOL_CATALOG_VERSION,
        envOverride: {
          NOVA_V2_ENABLED: process.env.NOVA_V2_ENABLED ?? null,
          wouldEnable:     process.env.NOVA_V2_ENABLED === "true",
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Nova-Version": NOVA_VERSION } },
    )
  }

  // Resolve workspace + plan (light query — no project required).
  const ws = await db.workspace.findFirst({
    where: { OR: [
      { ownerId: payload.sub },
      { members: { some: { userId: payload.sub } } },
    ], deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, owner: { select: { plan: true } } }, // plan is the account's
  }).catch(() => null)

  const status = await novaV2EnablementReason({
    userId:      payload.sub,
    workspaceId: ws?.id   ?? "",
    plan:        ws?.owner.plan ?? "free",
  })

  // Optional project scope — when caller passes ?projectId=… the response
  // includes pending-change count for that project. Used by the
  // dashboard footer when the user is on a project page.
  const url       = new URL(req.url)
  const projectId = url.searchParams.get("projectId")
  let pendingCount = 0
  let projectName: string | null = null
  if (projectId && ws) {
    const proj = await db.project.findFirst({
      where: { id: projectId, workspaceId: ws.id, workspace: { deletedAt: null } },
      select: { id: true, name: true },
    }).catch(() => null)
    if (proj) {
      projectName = proj.name
      pendingCount = await db.novaPendingChange.count({
        where: { projectId: proj.id, appliedAt: null, rejectedAt: null },
      }).catch(() => 0)
    }
  }

  return NextResponse.json(
    {
      // Panel reads `v2Enabled`. Keep `enabled` too for backwards compat
      // with anything else that consumed this endpoint.
      v2Enabled:      status.enabled,
      enabled:        status.enabled,
      reason:         status.reason,
      // Caller's first-workspace plan. Settings layout uses this to gate
      // Pro/Team-only sub-pages (Nova Hooks, etc.) without a second roundtrip.
      plan:           ws?.owner.plan ?? "free",
      version:        NOVA_VERSION,
      channel:        NOVA_CHANNEL,
      catalogVersion: NOVA_TOOL_CATALOG_VERSION,
      toolCount:      listTools().length,
      project:        projectId ? { id: projectId, name: projectName, pendingCount } : null,
    },
    { status: 200, headers: {
      "Cache-Control":  "no-store",
      "X-Nova-Version": NOVA_VERSION,
      "X-Nova-Channel": NOVA_CHANNEL,
    } },
  )
})
