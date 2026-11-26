/**
 * GET  /api/nova/settings?projectId=…   — return resolved settings + raw layers
 * PUT  /api/nova/settings                — write to one specific layer
 *
 * Query params (GET):
 *   projectId — optional; when present the project layer is included
 *
 * Body (PUT):
 *   { scope: "user" | "workspace" | "project",
 *     projectId?:   string,   // required when scope = "project"
 *     workspaceId?: string,   // optional; defaults to user's first workspace
 *     settings:     NovaSettings | null }   // null = clear the layer
 *
 * Auth:
 *   - GET                   — cookie session; uses caller's first workspace
 *                              when no projectId
 *   - PUT scope=user        — owner of the targeted user (always self)
 *   - PUT scope=workspace   — caller must be workspace OWNER
 *   - PUT scope=project     — caller must have canWrite on the project
 *                              (verifyProjectOwnership + role flag)
 */

import { NextRequest, NextResponse } from "next/server"
import { withErrorLog } from "@/lib/observability/wrap"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

import {
  getUserPrefs, getWorkspaceSettings, getProjectSettings,
  writeUserPrefs, writeWorkspaceSettings, writeProjectSettings,
  resolveForContext,
} from "@/lib/nova/settings/repo"
import type { NovaSettings } from "@/lib/nova/settings/types"

// ─── Field-level allowlist per layer ──────────────────────────────────
//
// Some fields only make sense at certain layers. mcpServers is a
// workspace-wide policy; the user layer setting it would be a security
// hole (any user could register external tools). Filter on write so
// payloads can't smuggle inappropriate fields.

const USER_LAYER_FIELDS = new Set<keyof NovaSettings>([
  "defaultModel", "hitlMode", "hitlPolicy", "language", "autoOpenPanel",
])

const WORKSPACE_LAYER_FIELDS = new Set<keyof NovaSettings>([
  "defaultModel", "hitlMode", "hitlPolicy",
  "dailyCreditCap", "monthlyCreditCap",
  "mcpServers", "allowedModels",
])

const PROJECT_LAYER_FIELDS = new Set<keyof NovaSettings>([
  "defaultModel", "hitlMode", "hitlPolicy",
])

function filterFields(input: NovaSettings, allowed: Set<keyof NovaSettings>): NovaSettings {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(input) as Array<keyof NovaSettings>) {
    if (allowed.has(k)) out[k] = input[k]
  }
  return out as NovaSettings
}

// ─── GET ──────────────────────────────────────────────────────────────

export const GET = withErrorLog(async (req: NextRequest) => {
  const payload = await getSessionPayload().catch(() => null)
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const url       = new URL(req.url)
  const projectId = url.searchParams.get("projectId") ?? undefined

  // Resolve workspace from project (when projectId present) or pick the
  // user's first workspace.
  let workspaceId: string | null = null
  if (projectId) {
    const guard = await verifyProjectOwnership(Promise.resolve({ id: projectId }))
    if (guard instanceof NextResponse) return guard
    workspaceId = guard.project.workspaceId
  } else {
    const ws = await db.workspace.findFirst({
      where:  { OR: [{ ownerId: payload.sub }, { members: { some: { userId: payload.sub } } }], deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    })
    workspaceId = ws?.id ?? null
  }

  if (!workspaceId) return NextResponse.json({ error: "No workspace found" }, { status: 404 })

  // Pull the three persisted layers + resolve.
  const [user, workspace, project, resolved, ws] = await Promise.all([
    getUserPrefs(payload.sub),
    getWorkspaceSettings(workspaceId),
    projectId ? getProjectSettings(projectId) : Promise.resolve(null),
    resolveForContext({ userId: payload.sub, workspaceId, projectId }),
    db.workspace.findUnique({ where: { id: workspaceId }, select: { ownerId: true } }),
  ])

  return NextResponse.json(
    {
      resolved,
      layers: { user, workspace, project },
      context: { userId: payload.sub, workspaceId, projectId: projectId ?? null },
      isWorkspaceOwner: ws?.ownerId === payload.sub,
      workspaceId,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  )
})

// ─── PUT ──────────────────────────────────────────────────────────────

interface PutBody {
  scope:        "user" | "workspace" | "project"
  projectId?:   string
  workspaceId?: string
  settings:     NovaSettings | null
}

function parseBody(raw: unknown): { ok: true; body: PutBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Body must be JSON object" }
  const r = raw as Record<string, unknown>
  if (r.scope !== "user" && r.scope !== "workspace" && r.scope !== "project") {
    return { ok: false, error: "scope must be 'user' | 'workspace' | 'project'" }
  }
  if (r.scope === "project" && typeof r.projectId !== "string") {
    return { ok: false, error: "projectId required when scope='project'" }
  }
  if (r.settings !== null && (typeof r.settings !== "object" || Array.isArray(r.settings))) {
    return { ok: false, error: "settings must be JSON object or null (to clear)" }
  }
  return {
    ok: true,
    body: {
      scope:       r.scope,
      projectId:   typeof r.projectId   === "string" ? r.projectId   : undefined,
      workspaceId: typeof r.workspaceId === "string" ? r.workspaceId : undefined,
      settings:    r.settings as NovaSettings | null,
    },
  }
}

export const PUT = withErrorLog(async (req: NextRequest) => {
  const payload = await getSessionPayload().catch(() => null)
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const raw    = await req.json().catch(() => null)
  const parsed = parseBody(raw)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const body = parsed.body

  if (body.scope === "user") {
    // Always self — the JWT already names the user.
    const filtered = body.settings ? filterFields(body.settings, USER_LAYER_FIELDS) : null
    await writeUserPrefs(payload.sub, filtered)
    return NextResponse.json({ scope: "user", written: filtered }, { status: 200 })
  }

  if (body.scope === "workspace") {
    // Resolve workspace + verify caller is the OWNER (not just a member).
    let wsId = body.workspaceId
    if (!wsId) {
      const ws = await db.workspace.findFirst({
        where:  { ownerId: payload.sub, deletedAt: null },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      })
      if (!ws) return NextResponse.json({ error: "No owned workspace found" }, { status: 404 })
      wsId = ws.id
    } else {
      const ws = await db.workspace.findFirst({
        where:  { id: wsId, deletedAt: null },
        select: { ownerId: true },
      })
      if (!ws)                       return NextResponse.json({ error: "Workspace not found" }, { status: 404 })
      if (ws.ownerId !== payload.sub) return NextResponse.json({ error: "Only the workspace owner can change workspace settings" }, { status: 403 })
    }

    const filtered = body.settings ? filterFields(body.settings, WORKSPACE_LAYER_FIELDS) : null
    await writeWorkspaceSettings(wsId, filtered)
    // P3.1 — flush the external MCP tool cache so the next chat turn
    // picks up any mcpServers edits without waiting on the 10-min TTL.
    try {
      const { invalidateMcpCache } = await import("@/lib/nova/mcp/client")
      invalidateMcpCache(wsId)
    } catch { /* best-effort */ }
    return NextResponse.json({ scope: "workspace", workspaceId: wsId, written: filtered }, { status: 200 })
  }

  // scope === "project"
  const guard = await verifyProjectOwnership(Promise.resolve({ id: body.projectId! }))
  if (guard instanceof NextResponse) return guard
  if (!guard.canWrite) {
    return NextResponse.json({ error: "Your role does not permit settings changes on this project" }, { status: 403 })
  }

  const filtered = body.settings ? filterFields(body.settings, PROJECT_LAYER_FIELDS) : null
  await writeProjectSettings(body.projectId!, filtered)
  return NextResponse.json({ scope: "project", projectId: body.projectId, written: filtered }, { status: 200 })
})
