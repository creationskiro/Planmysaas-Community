/**
 * Nova settings repo — DB read/write for the three persisted layers
 * (user / workspace / project). Pure data layer; no auth — callers
 * (route handlers) verify ownership BEFORE invoking these.
 */

import { db } from "@/lib/db"
import { Prisma } from "@/generated/prisma/client"
import type { NovaSettings, ResolvedSettings } from "./types"
import { resolveNovaSettings } from "./resolver"

// ─── Read ─────────────────────────────────────────────────────────────

export async function getUserPrefs(userId: string): Promise<NovaSettings | null> {
  const u = await db.user.findUnique({
    where:  { id: userId },
    select: { novaPreferences: true },
  }).catch(() => null)
  return (u?.novaPreferences as NovaSettings | null) ?? null
}

export async function getWorkspaceSettings(workspaceId: string): Promise<NovaSettings | null> {
  const w = await db.workspace.findUnique({
    where:  { id: workspaceId },
    select: { novaSettings: true },
  }).catch(() => null)
  return (w?.novaSettings as NovaSettings | null) ?? null
}

export async function getProjectSettings(projectId: string): Promise<NovaSettings | null> {
  const p = await db.project.findUnique({
    where:  { id: projectId },
    select: { novaSettings: true },
  }).catch(() => null)
  return (p?.novaSettings as NovaSettings | null) ?? null
}

/**
 * Convenience: pull all three layers in parallel + run the resolver.
 * Pass projectId only when the caller is in a project context.
 */
export async function resolveForContext(args: {
  userId:      string
  workspaceId: string
  projectId?:  string
}): Promise<ResolvedSettings> {
  const [user, workspace, project] = await Promise.all([
    getUserPrefs(args.userId),
    getWorkspaceSettings(args.workspaceId),
    args.projectId ? getProjectSettings(args.projectId) : Promise.resolve(null),
  ])
  return resolveNovaSettings({ user, workspace, project })
}

// ─── Write ────────────────────────────────────────────────────────────

/**
 * Replace the entire settings JSON for a layer. Caller has already
 * filtered/validated which fields are allowed at this layer (e.g.,
 * mcpServers can't be set at user layer — handled at API boundary).
 */
export async function writeUserPrefs(userId: string, value: NovaSettings | null): Promise<void> {
  await db.user.update({
    where: { id: userId },
    data:  { novaPreferences: (value as Prisma.InputJsonValue) ?? Prisma.JsonNull },
  })
}

export async function writeWorkspaceSettings(workspaceId: string, value: NovaSettings | null): Promise<void> {
  await db.workspace.update({
    where: { id: workspaceId },
    data:  { novaSettings: (value as Prisma.InputJsonValue) ?? Prisma.JsonNull },
  })
}

export async function writeProjectSettings(projectId: string, value: NovaSettings | null): Promise<void> {
  await db.project.update({
    where: { id: projectId },
    data:  { novaSettings: (value as Prisma.InputJsonValue) ?? Prisma.JsonNull },
  })
}
