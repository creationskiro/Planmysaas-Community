/**
 * Workspace.novaHooks repo — load / list / upsert / delete UserHook rows.
 *
 * Hooks are stored as a JSON array on Workspace.novaHooks. We treat that
 * column as the source of truth (no separate table) so listing all hooks
 * for a workspace is one read.
 */

import { db } from "@/lib/db"
import type { Prisma } from "@/generated/prisma/client"

import type { HookEvent, UserHook } from "./types"
import { HOOK_EVENTS } from "./types"

// ─── Read ─────────────────────────────────────────────────────────────

export async function loadHooksForWorkspace(workspaceId: string): Promise<UserHook[]> {
  const ws = await db.workspace.findUnique({
    where:  { id: workspaceId },
    select: { novaHooks: true },
  }).catch(() => null)
  return parseHooks(ws?.novaHooks)
}

/** Hooks for a specific event, in registration order, enabled-only. */
export async function loadEnabledHooksForEvent(
  workspaceId: string,
  event:       HookEvent,
): Promise<UserHook[]> {
  const all = await loadHooksForWorkspace(workspaceId)
  return all.filter(h => h.enabled && h.event === event)
}

// ─── Write ────────────────────────────────────────────────────────────

export interface CreateHookInput {
  name:    string
  event:   HookEvent
  code:    string
  enabled?: boolean
}

export interface UpdateHookInput {
  name?:    string
  event?:   HookEvent
  code?:    string
  enabled?: boolean
}

const HOOK_NAME_MAX_LEN = 80
const HOOK_CODE_MAX_LEN = 8_000

export async function createHook(workspaceId: string, input: CreateHookInput): Promise<UserHook> {
  validate(input)
  const all = await loadHooksForWorkspace(workspaceId)
  const now = new Date().toISOString()
  const hook: UserHook = {
    id:        cuidLike(),
    name:      input.name.trim().slice(0, HOOK_NAME_MAX_LEN),
    event:     input.event,
    code:      input.code,
    enabled:   input.enabled ?? true,
    createdAt: now,
    updatedAt: now,
  }
  await persistAll(workspaceId, [...all, hook])
  return hook
}

export async function updateHook(workspaceId: string, hookId: string, patch: UpdateHookInput): Promise<UserHook | null> {
  const all = await loadHooksForWorkspace(workspaceId)
  const idx = all.findIndex(h => h.id === hookId)
  if (idx === -1) return null
  const merged: UserHook = {
    ...all[idx],
    ...(patch.name    !== undefined ? { name: patch.name.trim().slice(0, HOOK_NAME_MAX_LEN) } : {}),
    ...(patch.event   !== undefined ? { event: patch.event } : {}),
    ...(patch.code    !== undefined ? { code: patch.code } : {}),
    ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    updatedAt: new Date().toISOString(),
  }
  validate(merged)
  const next = [...all]
  next[idx] = merged
  await persistAll(workspaceId, next)
  return merged
}

export async function deleteHook(workspaceId: string, hookId: string): Promise<boolean> {
  const all  = await loadHooksForWorkspace(workspaceId)
  const next = all.filter(h => h.id !== hookId)
  if (next.length === all.length) return false
  await persistAll(workspaceId, next)
  return true
}

// ─── Internals ────────────────────────────────────────────────────────

function parseHooks(raw: unknown): UserHook[] {
  if (!Array.isArray(raw)) return []
  const out: UserHook[] = []
  for (const r of raw) {
    if (!r || typeof r !== "object") continue
    const o = r as Record<string, unknown>
    if (typeof o.id !== "string"   || !o.id) continue
    if (typeof o.name !== "string" || !o.name) continue
    if (typeof o.event !== "string" || !HOOK_EVENTS.includes(o.event as HookEvent)) continue
    if (typeof o.code !== "string") continue
    out.push({
      id:        o.id,
      name:      o.name,
      event:     o.event as HookEvent,
      code:      o.code,
      enabled:   o.enabled !== false,
      createdAt: typeof o.createdAt === "string" ? o.createdAt : new Date(0).toISOString(),
      ...(typeof o.updatedAt === "string" ? { updatedAt: o.updatedAt } : {}),
    })
  }
  return out
}

async function persistAll(workspaceId: string, hooks: UserHook[]): Promise<void> {
  await db.workspace.update({
    where: { id: workspaceId },
    data:  { novaHooks: hooks as unknown as Prisma.InputJsonValue },
  })
}

function validate(input: { name: string; event: HookEvent; code: string }): void {
  if (!input.name?.trim()) throw new Error("Hook name is required.")
  if (!HOOK_EVENTS.includes(input.event)) throw new Error(`Unknown event: ${input.event}`)
  if (typeof input.code !== "string") throw new Error("Hook code must be a string.")
  if (input.code.length > HOOK_CODE_MAX_LEN) {
    throw new Error(`Hook code exceeds ${HOOK_CODE_MAX_LEN} characters.`)
  }
}

/** Cheap collision-resistant id (~80 bits of entropy). */
function cuidLike(): string {
  const t = Date.now().toString(36)
  const r = Math.random().toString(36).slice(2, 10)
  const r2 = Math.random().toString(36).slice(2, 6)
  return `uhk_${t}_${r}${r2}`
}
