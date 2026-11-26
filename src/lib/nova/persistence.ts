/**
 * Persistence helpers for Nova turns + sessions.
 *
 * The agent loop's onStepFinish + onFinish hooks call these to:
 *   1. ensureSession()  — find-or-create the NovaSession (chat thread).
 *   2. persistUserTurn() — write the user's message before the model runs.
 *   3. persistAssistantStep() — write each model step (incl. tool calls).
 *   4. persistAssistantFinal() — final assistant message + token totals.
 *
 * Best-effort: persistence errors are LOGGED (not thrown) so a DB hiccup
 * doesn't kill the user's chat turn. The session still works in-memory;
 * the next successful write reconciles. No-op when the NovaSession table
 * isn't present yet (early dev DBs may not have run the #1.4 migration).
 */

import { db } from "@/lib/db"
import type { ToolContext, HITLMode, PermissionMode } from "./tools/types"

// ─── Session ──────────────────────────────────────────────────────────

export interface EnsureSessionArgs {
  sessionId?:     string
  projectId:      string
  userId:         string
  permissionMode: PermissionMode
  hitlMode:       HITLMode
  systemPrompt:   string
}

/**
 * Idempotent: returns the existing session if `sessionId` is the caller's own
 * session in this project, otherwise creates a new one. Stamps the `kind` as
 * "user_chat".
 */
export async function ensureSession(args: EnsureSessionArgs): Promise<string> {
  const { sessionId, projectId, userId, permissionMode, hitlMode, systemPrompt } = args

  if (sessionId) {
    const existing = await db.novaSession.findUnique({
      where:  { id: sessionId },
      select: { id: true, userId: true, projectId: true },
    }).catch(() => null)
    // The id comes from the browser. Someone else's session — or this user's
    // in another project — is never written into; a fresh one starts.
    if (existing && existing.userId === userId && existing.projectId === projectId) return existing.id
  }

  try {
    const created = await db.novaSession.create({
      data: {
        projectId,
        userId,
        kind: "user_chat",
        permissionMode,
        hitlMode,
        systemPrompt,
        status: "active",
      },
      select: { id: true },
    })
    return created.id
  } catch (e) {
    console.error("[nova/persist] ensureSession failed:", (e as Error).message)
    // Return a synthetic id so downstream calls degrade gracefully.
    // FK writes will then fail silently — observability picks them up.
    return sessionId ?? "synthetic-" + Math.random().toString(36).slice(2, 10)
  }
}

// ─── Turn persistence ─────────────────────────────────────────────────

interface TurnPayload {
  text?:        string
  toolCalls?:   unknown[]
  toolResults?: unknown[]
  thinking?:    string
}

interface PersistTurnArgs {
  sessionId: string
  role:      "user" | "assistant" | "tool"
  content:   TurnPayload
  tokensIn?:  number
  tokensOut?: number
  modelUsed?: string
  costUsd?:   number
}

/**
 * Write one NovaTurn row. Best-effort — never throws.
 */
export async function persistTurn(args: PersistTurnArgs): Promise<void> {
  try {
    await db.novaTurn.create({
      data: {
        sessionId: args.sessionId,
        role:      args.role,
        content:   args.content as object,
        ...(args.tokensIn  !== undefined ? { tokensIn:  args.tokensIn  } : {}),
        ...(args.tokensOut !== undefined ? { tokensOut: args.tokensOut } : {}),
        ...(args.modelUsed !== undefined ? { modelUsed: args.modelUsed } : {}),
        ...(args.costUsd   !== undefined ? { costUsd:   args.costUsd   } : {}),
      },
    })
  } catch (e) {
    console.error("[nova/persist] persistTurn failed:", (e as Error).message)
  }
}

// ─── Token total update ───────────────────────────────────────────────

/**
 * Bump the session's running totals after a turn. Called from onFinish.
 */
export async function bumpSessionTotals(args: {
  sessionId: string
  addTokens: number
  addCostUsd: number
}): Promise<void> {
  try {
    await db.novaSession.update({
      where: { id: args.sessionId },
      data:  {
        totalTokens:  { increment: args.addTokens },
        totalCostUsd: { increment: args.addCostUsd },
      },
    })
  } catch (e) {
    console.error("[nova/persist] bumpSessionTotals failed:", (e as Error).message)
  }
}

// ─── ToolContext builder ──────────────────────────────────────────────

/**
 * Convenience constructor for ToolContext from typical route input.
 * Routes typically have: userId (from session), workspaceId + capabilities
 * (from project-guard verifyProjectOwnership), projectId (from URL).
 */
export function buildToolContext(args: {
  userId:         string
  workspaceId:    string
  projectId?:     string
  sessionId?:     string
  permissionMode: PermissionMode
  hitlMode?:      HITLMode
  capabilities:   readonly ("canRead" | "canWrite" | "canRunAI" | "canDelete" | "canExport" | "canManageWorkspace")[]
}): ToolContext {
  return {
    userId:         args.userId,
    workspaceId:    args.workspaceId,
    projectId:      args.projectId,
    sessionId:      args.sessionId,
    permissionMode: args.permissionMode,
    hitlMode:       args.hitlMode ?? "smart-auto",
    capabilities:   args.capabilities,
  }
}
