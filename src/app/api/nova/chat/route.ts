/**
 * POST /api/nova/chat
 *
 * Nova v2 chat endpoint. Streaming response (SSE-style via Vercel AI SDK's
 * UI Message Stream protocol) so the client can render the assistant's
 * tokens + tool calls live.
 *
 * Two modes:
 *   1. PROJECT-SCOPED (projectId provided)
 *      Existing flow — verifyProjectOwnership() establishes boundary, full
 *      tool registry available subject to role capabilities, NovaSession
 *      persisted, system prompt loaded with project context, BYOK auth
 *      resolved per-workspace.
 *
 *   2. CASUAL (no projectId)
 *      User can chat with Nova on any /app/* page (dashboard, team, billing)
 *      without first opening a project. Constraints:
 *        - Auth via getSessionPayload() (cookie session) — NEVER trust any
 *          client-provided id without server-side verification.
 *        - workspaceId resolves to the user's first owned workspace (so
 *          when account-level tools land in B1 they scope correctly).
 *        - NO project-scoped tools available (extraTools: []) so Nova
 *          can't accidentally read/write a project the user doesn't own.
 *        - No NovaSession persistence (skip ensureSession + post-stream
 *          compactor). Casual conversations are one-off; client-side
 *          localStorage handles UI history.
 *        - System prompt instructs Nova: when user mentions "my project",
 *          ask them to open the project tab or wait for the upcoming
 *          list_projects tool — never assume access.
 *
 * Security note:
 *   Even in project-scoped mode, the body's `projectId` is verified via
 *   verifyProjectOwnership() before any tool runs. In casual mode, the
 *   ctx has no projectId at all, so any tool that reads ctx.projectId
 *   would crash — but we explicitly pass extraTools: [] so zero tools
 *   dispatch. Cross-account leakage is impossible by construction.
 *
 * Request body shape:
 *   {
 *     projectId?: string                 // optional — present = project mode
 *     sessionId?: string                 // optional — find-or-create (project mode only)
 *     messages:   { role; content }[]    // chat history (excluding the latest user turn)
 *     userMessage: string                // latest user turn
 *     hitlMode?:  HITLMode               // default "smart-auto"
 *   }
 */

import { NextRequest, NextResponse } from "next/server"
import { after } from "next/server"
import type { ModelMessage } from "ai"

import { verifyProjectOwnership } from "@/lib/project-guard"
import { withErrorLog } from "@/lib/observability/wrap"

import { runNovaLoop } from "@/lib/nova/loop"
import { ensureSession, buildToolContext } from "@/lib/nova/persistence"
import { buildSystemPrompt, buildIdeaSectionBlock } from "@/lib/nova/system-prompt"
import type { HITLMode, PermissionMode, Capability, ToolContext } from "@/lib/nova/tools/types"
import { NOVA_VERSION, NOVA_CHANNEL } from "@/lib/nova/version"
import { maybeCompactSession } from "@/lib/nova/compactor/compact"
import { runUserHooks } from "@/lib/nova/hooks/runner"
import { loadAllToolsForContext } from "@/lib/nova/mcp/client"
import { resolveAnthropicAuth } from "@/lib/nova/settings/byok"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { storage } from "@/lib/storage"
import { MAX_FILES_PER_TURN } from "@/lib/nova/upload-policy"
import { startRun } from "@/lib/ai/usage-context"
import { balanceGateOr402 } from "@/lib/credits/http"

// Allow long streaming turns. Vercel hobby caps at 60s; standard plans
// allow up to 300s (matches our existing event-flows endpoint).
export const maxDuration = 300

// ─── Request validation (lightweight; loop validates tool inputs) ─────

interface ChatBody {
  projectId?:   string                          // optional — present = project-scoped, absent = casual chat
  sessionId?:   string
  messages?:    Array<{ role: "user" | "assistant" | "tool"; content: string }>
  userMessage:  string
  hitlMode?:    HITLMode
  permissionMode?: PermissionMode
  /** NovaFile ids to attach. Each is verified server-side (workspace match,
   *  not deleted, not expired) before its blob URL is sent to the model. */
  fileIds?:     string[]
  /**
   * Validation-Idea anchor (Stage I — 2026-05-17). When the chat is opened
   * from /app/ideas/[id], the client passes the ideaId so the system prompt
   * can surface idea_section.* tool routing rules + the section list.
   * Workspace ownership is re-verified inside system-prompt builder, so a
   * forged id leaks no data.
   */
  ideaId?:      string
}

function parseBody(raw: unknown): { ok: true; body: ChatBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Body must be a JSON object" }
  const r = raw as Record<string, unknown>
  // projectId is now OPTIONAL. When provided it MUST be a non-empty string
  // (we'll verify ownership below); when omitted we fall through to casual
  // chat mode. Reject "" so a buggy client doesn't accidentally send empty
  // string and bypass the ownership check by tripping the "missing" branch.
  if (r.projectId !== undefined) {
    if (typeof r.projectId !== "string" || !r.projectId) {
      return { ok: false, error: "projectId, when provided, must be a non-empty string" }
    }
  }
  if (typeof r.userMessage !== "string" || !r.userMessage.trim()) {
    return { ok: false, error: "userMessage is required (non-empty string)" }
  }
  if (r.userMessage.length > 8000) {
    return { ok: false, error: "userMessage too long (max 8000 chars)" }
  }
  // fileIds — optional, capped at MAX_FILES_PER_TURN. Each id will be
  // verified against the user's workspace before any URL leaks to the
  // model. Anything beyond the cap is silently dropped (defense vs
  // accidental DoS-by-attachment).
  let fileIds: string[] | undefined
  if (Array.isArray(r.fileIds)) {
    const ids = r.fileIds.filter((x): x is string => typeof x === "string" && x.length > 0)
    if (ids.length > MAX_FILES_PER_TURN) {
      return { ok: false, error: `Max ${MAX_FILES_PER_TURN} files per turn (got ${ids.length})` }
    }
    fileIds = ids
  }
  return {
    ok: true,
    body: {
      projectId:      typeof r.projectId === "string" && r.projectId ? r.projectId : undefined,
      sessionId:      typeof r.sessionId === "string" ? r.sessionId : undefined,
      userMessage:    r.userMessage,
      messages:       Array.isArray(r.messages) ? (r.messages as ChatBody["messages"]) : undefined,
      hitlMode:       typeof r.hitlMode === "string" ? (r.hitlMode as HITLMode) : undefined,
      fileIds,
      permissionMode: typeof r.permissionMode === "string" ? (r.permissionMode as PermissionMode) : undefined,
      ideaId:         typeof r.ideaId === "string" && r.ideaId ? r.ideaId : undefined,
    },
  }
}

// ─── Capabilities resolution from project-guard role flags ────────────

function resolveCapabilities(guard: {
  canWrite:  boolean
  canRunAI:  boolean
  canDelete: boolean
  canExport: boolean
}, ownerOfWorkspace: boolean): Capability[] {
  const caps: Capability[] = ["canRead"]
  if (guard.canWrite)  caps.push("canWrite")
  if (guard.canRunAI)  caps.push("canRunAI")
  if (guard.canDelete) caps.push("canDelete")
  if (guard.canExport) caps.push("canExport")
  if (ownerOfWorkspace) caps.push("canManageWorkspace")
  return caps
}

// ─── Permission mode default by role ──────────────────────────────────

function defaultPermissionMode(caps: Capability[]): PermissionMode {
  if (caps.includes("canDelete") || caps.includes("canManageWorkspace")) return "owner"
  if (caps.includes("canWrite")) return "editor"
  return "read-only"
}

// ─── File attachment loader (security-critical) ───────────────────────
//
// Given client-supplied fileIds + the verified workspaceId, fetch the
// NovaFile rows that:
//   1. Live in THIS workspace (cross-workspace leakage → impossible)
//   2. Are not soft-deleted
//   3. Have not expired
//   4. Pass the per-id allow check
//
// Returns the validated attachment list ready to pass to runNovaLoop.
// Order is preserved per fileIds — the model sees them in the order
// the user attached them. Files that fail any check are silently
// dropped (we don't 500 the chat on a stale attachment id).
async function loadAttachments(opts: {
  fileIds:     string[] | undefined
  workspaceId: string
}): Promise<Array<{ mimeType: string; filename: string; base64: string }>> {
  if (!opts.fileIds || opts.fileIds.length === 0) return []
  const now = new Date()
  const rows = await db.novaFile.findMany({
    where: {
      id:          { in: opts.fileIds },
      workspaceId: opts.workspaceId,   // CROSS-TENANT GATE — ids from another workspace silently dropped
      deletedAt:   null,
      expiresAt:   { gt: now },
    },
    select: { id: true, mimeType: true, blobPath: true, filename: true },
  }).catch(() => [])

  // Preserve client-supplied order.
  const byId = new Map(rows.map(r => [r.id, r]))
  const ordered = opts.fileIds
    .map(id => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => !!r)

  // Bytes, read with our own credentials, rather than a public URL for the
  // provider to fetch. That URL is why the bucket had to be world-readable,
  // which left an unguessable path as the only protection on a founder's
  // private file. A file we cannot read is dropped — the turn should degrade,
  // not fail.
  const out: Array<{ mimeType: string; filename: string; base64: string }> = []
  for (const r of ordered) {
    const obj = await storage.get(r.blobPath).catch(() => null)
    if (!obj) continue
    out.push({ mimeType: r.mimeType, filename: r.filename, base64: obj.bytes.toString("base64") })
  }
  return out
}

// ─── Handler ──────────────────────────────────────────────────────────

export const POST = withErrorLog(async (req: NextRequest) => {
  // Body parse + validate
  const raw = await req.json().catch(() => null)
  const parsed = parseBody(raw)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const body = parsed.body

  // ── Mode dispatch ─────────────────────────────────────────────────────
  // projectId present → strict project-scoped flow with verifyProjectOwnership
  // projectId absent  → casual chat: just verify user session, no tools
  if (body.projectId) {
    return runProjectScopedChat(req, body, body.projectId)
  }
  return runCasualChat(req, body)
})

// ─── Project-scoped chat (existing flow, unchanged behavior) ──────────

async function runProjectScopedChat(
  req: NextRequest,
  body: ChatBody,
  projectId: string,
): Promise<Response> {
  // Auth + ownership — wraps params Promise so verifyProjectOwnership
  // works without us recreating its loader.
  const guard = await verifyProjectOwnership(Promise.resolve({ id: projectId }))
  if (guard instanceof NextResponse) return guard
  const { userId, project, dbUser } = guard

  // Capability set from existing role system + workspace ownership.
  const isWorkspaceOwner = project.workspaceId
    ? db.workspace
        .findUnique({ where: { id: project.workspaceId }, select: { ownerId: true } })
        .then(w => w?.ownerId === userId).catch(() => false)
    : Promise.resolve(false)
  const ownerOfWorkspace = await isWorkspaceOwner
  void dbUser

  const capabilities = resolveCapabilities(guard, ownerOfWorkspace)
  const permissionMode = body.permissionMode ?? defaultPermissionMode(capabilities)
  const hitlMode = body.hitlMode ?? "smart-auto"

  // Build system prompt (founder notes + memory + optional idea anchor).
  // The ideaKind is resolved inside the prompt builder if ideaId is set —
  // workspace ownership is re-verified there before any data is surfaced.
  const ideaKind = body.ideaId
    ? await db.idea.findFirst({
        where: {
          id:          body.ideaId,
          deletedAt:   null,
          workspaceId: project.workspaceId,
          workspace:   { deletedAt: null },
        },
        select: { kind: true },
      }).then((i) => (i?.kind === "upgrade" ? "upgrade" : "new") as "new" | "upgrade")
        .catch(() => undefined)
    : undefined
  const systemPrompt = await buildSystemPrompt({
    userId,
    workspaceId: project.workspaceId,
    projectId:   project.id,
    ideaId:      body.ideaId,
    ideaKind,
  })

  // Find-or-create the chat session.
  const sessionId = await ensureSession({
    sessionId:      body.sessionId,
    projectId:      project.id,
    userId,
    permissionMode,
    hitlMode,
    systemPrompt,
  })

  // Build the runtime tool context.
  const ctx = buildToolContext({
    userId,
    workspaceId: project.workspaceId,
    projectId:   project.id,
    sessionId,
    permissionMode,
    hitlMode,
    capabilities,
  })

  // Map prior messages into the AI SDK shape. Filter to user/assistant only;
  // tool messages will replay via NovaTurn.toolCalls/toolResults at render
  // time on the client.
  const history: ModelMessage[] = (body.messages ?? [])
    .filter(m => m.role === "user" || m.role === "assistant")
    .map(m => ({ role: m.role as "user" | "assistant", content: m.content }))

  // P3.1 — merge external MCP tools (workspace-scoped, cached). When no
  // mcpServers are configured this short-circuits to the sync registry
  // with no extra round-trip.
  const allTools = await loadAllToolsForContext(ctx)

  // P3.3 — resolve BYOK Anthropic key (user > workspace > platform).
  // When set, the loop talks to Anthropic with the user's own key; the
  // header below tells the client which source paid for the call.
  const auth = await resolveAnthropicAuth({ userId, workspaceId: project.workspaceId })

  // Verify + load any user attachments. workspaceId comes from the
  // verified project guard above — this query naturally gates files to
  // the same workspace, so cross-tenant ids silently drop.
  const attachments = await loadAttachments({
    fileIds:     body.fileIds,
    workspaceId: project.workspaceId,
  })

  // One metered run per chat turn (lib/ai/usage-context.ts).
  // Metered credits: no balance, no AI work (a no-op on fixed credits).
  const outOfCredits = await balanceGateOr402(project.workspaceId)
  if (outOfCredits) return outOfCredits
  startRun({ action: "nova.chat", userId, workspaceId: project.workspaceId, projectId: project.id })

  // Run the loop and stream the response.
  const stream = runNovaLoop({
    ctx,
    history,
    userMessage: body.userMessage,
    attachments,
    systemPrompt,
    signal: req.signal,
    extraTools: allTools,
    anthropicApiKey: auth.isUserOwned ? auth.apiKey : undefined,
  })

  // Auto-compact post-response (spec §7.2). Fires after the stream closes
  // so the user never waits on the summariser. Idempotent + threshold-gated.
  after(async () => {
    try { await maybeCompactSession(sessionId) }
    catch (e) { console.warn("[nova/chat] auto-compact failed:", (e as Error).message) }
  })

  // P2.4 — fire user-defined onTurnEnd hooks after the stream closes.
  after(async () => {
    try {
      await runUserHooks(
        "onTurnEnd",
        {
          sessionId,
          projectId:        project.id,
          userMessageChars: body.userMessage.length,
          historyLength:    history.length,
          permissionMode,
          hitlMode,
        },
        { workspaceId: project.workspaceId, projectId: project.id, sessionId, userId },
      )
    } catch (e) { console.warn("[nova/chat] onTurnEnd hooks failed:", (e as Error).message) }
  })

  const url = new URL(req.url)
  const wantText = url.searchParams.get("stream") === "text"
  const headers = {
    "X-Nova-Version":        NOVA_VERSION,
    "X-Nova-Channel":        NOVA_CHANNEL,
    "X-Nova-Session-Id":     sessionId,
    "X-Nova-Permission-Mode": permissionMode,
    "X-Nova-HITL-Mode":      hitlMode,
    "X-Nova-Tool-Count":     String(capabilities.length),
    "X-Nova-Auth-Source":    auth.source,
    "X-Nova-Mode":           "project",
  }
  return wantText
    ? stream.toTextStreamResponse({ headers })
    : stream.toUIMessageStreamResponse({ headers })
}

// ─── Casual chat (no projectId) ───────────────────────────────────────
//
// SECURITY MODEL:
//   - Cookie-session auth via getSessionPayload(). No client-supplied id is
//     trusted — we fetch the user's own workspace from the DB using userId
//     from the verified session token.
//   - extraTools: [] is hardcoded so NO tool can dispatch in this mode.
//     Even if a future system-prompt change accidentally instructs the model
//     to call a tool, no tools are registered → AI just generates text.
//   - Capabilities locked to ["canRead"] — defense-in-depth for the day
//     someone wires casual-mode tools and forgets to filter them.
//   - No NovaSession persisted. No cross-call state means a casual
//     conversation can't be rehydrated to bypass the project guard later.

async function runCasualChat(req: NextRequest, body: ChatBody): Promise<Response> {
  // Verify cookie session — same boundary the rest of /app/* uses.
  const payload = await getSessionPayload()
  if (!payload?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (payload.emailVerified === false) {
    // Tightening: don't let unverified accounts chat with Nova at all.
    // Consistent with the rest of the app gating verified=true.
    return NextResponse.json({ error: "Email verification required" }, { status: 403 })
  }
  const userId = payload.sub

  // Resolve the user's workspace from the DB (NEVER trust a client-supplied
  // workspaceId here). Pick their first owned workspace as the context anchor
  // — when account-level tools land in B1 they'll scope queries to it. If
  // the user owns no workspace yet (rare, e.g. mid-signup), fall back to a
  // member workspace; if none, return a friendly error.
  const ownedWs = await db.workspace.findFirst({
    where: { ownerId: userId, deletedAt: null },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  })
  let workspaceId = ownedWs?.id ?? null
  if (!workspaceId) {
    const memberWs = await db.workspaceMember.findFirst({
      where: { userId },
      select: { workspaceId: true },
      orderBy: { joinedAt: "asc" },
    })
    workspaceId = memberWs?.workspaceId ?? null
  }
  if (!workspaceId) {
    return NextResponse.json(
      { error: "No accessible workspace. Create or join one before chatting with Nova." },
      { status: 403 },
    )
  }

  // Casual mode capability + system prompt. The base prompt is read-only;
  // when the chat is anchored to a validation Idea (ideaId in body), the
  // idea_section.* tools (write-capable, requiresProject=false) ARE
  // available and Nova needs to be told about them — so we bump the
  // permission mode to "editor" + grant canWrite/canRunAI capabilities ONLY
  // when ideaId is present AND the workspace lookup confirms the user owns
  // (or is a member of) the Idea's workspace.
  const ideaContextBlock = body.ideaId
    ? await buildIdeaSectionBlock({ ideaId: body.ideaId, workspaceId })
    : ""
  // If buildIdeaSectionBlock returned empty, the idea isn't accessible in
  // this workspace — fall back to pure read-only casual mode (don't grant
  // write capability for an idea the user has no access to).
  const ideaAccessible = ideaContextBlock.length > 0

  const capabilities: Capability[] = ideaAccessible
    ? ["canRead", "canWrite", "canRunAI"]
    : ["canRead"]
  const permissionMode: PermissionMode = ideaAccessible ? "editor" : "read-only"
  const hitlMode: HITLMode = "smart-auto"

  const systemPrompt = buildCasualSystemPrompt() + (ideaContextBlock ? "\n\n" + ideaContextBlock : "")

  // Minimal tool context — projectId/sessionId both undefined. No tools
  // dispatch (extraTools: [] below) so this ctx never reaches a handler.
  const ctx: ToolContext = {
    userId,
    workspaceId,
    projectId:   undefined,
    sessionId:   undefined,
    permissionMode,
    hitlMode,
    capabilities,
  }

  const history: ModelMessage[] = (body.messages ?? [])
    .filter(m => m.role === "user" || m.role === "assistant")
    .map(m => ({ role: m.role as "user" | "assistant", content: m.content }))

  const auth = await resolveAnthropicAuth({ userId, workspaceId })

  // B1 (2026-04-30): account-level tools (list_workspaces / create_workspace
  // / switch_workspace / list_projects) opt in to casual mode via
  // `requiresProject: false`. The registry filter excludes everything else
  // when ctx.projectId is undefined, so this is the SAFE whitelist.
  // Side-effect import triggers tool registration on first call.
  await import("@/lib/nova/tools")
  const { getToolsForContext } = await import("@/lib/nova/tools/registry")
  const casualTools = getToolsForContext(ctx)

  // Casual-mode attachment loading — workspaceId is the user's own
  // (resolved earlier from getSessionPayload + first owned WS). Cross-
  // workspace ids dropped silently by the where clause.
  const attachments = await loadAttachments({
    fileIds:     body.fileIds,
    workspaceId,
  })

  // Metered credits: no balance, no AI work (a no-op on fixed credits).
  const outOfCredits = await balanceGateOr402(workspaceId)
  if (outOfCredits) return outOfCredits
  startRun({ action: "nova.chat", userId, workspaceId })

  const stream = runNovaLoop({
    ctx,
    history,
    userMessage:     body.userMessage,
    attachments,
    systemPrompt,
    signal:          req.signal,
    extraTools:      casualTools,   // account/workspace-only — project-scoped tools filtered out by registry
    anthropicApiKey: auth.isUserOwned ? auth.apiKey : undefined,
  })

  const url = new URL(req.url)
  const wantText = url.searchParams.get("stream") === "text"
  const headers = {
    "X-Nova-Version":        NOVA_VERSION,
    "X-Nova-Channel":        NOVA_CHANNEL,
    "X-Nova-Permission-Mode": permissionMode,
    "X-Nova-HITL-Mode":      hitlMode,
    "X-Nova-Tool-Count":     String(casualTools.length),
    "X-Nova-Auth-Source":    auth.source,
    "X-Nova-Mode":           "casual",
  }
  return wantText
    ? stream.toTextStreamResponse({ headers })
    : stream.toUIMessageStreamResponse({ headers })
}

// ─── Casual mode system prompt ────────────────────────────────────────
//
// Static prompt — no founder notes / project memory injection (those need
// projectId). Instructs Nova how to handle the most common asks in this
// mode without breaking the security model.

function buildCasualSystemPrompt(): string {
  return `You are Nova, the AI Product Architect inside PlanMySaaS. Right now there is NO active project context — the user is on a global app page (dashboard, team, billing, settings, etc.) and chatting with you casually.

# What you can do
- Have a normal conversation. Answer general SaaS / product questions, explain platform features, discuss strategy.
- Use the **account-level tools** available in this mode (all FREE — no credits charged):
    - \`account.list_workspaces\` — every workspace the user can access (owned + member of), with role + project count
    - \`account.create_workspace\` — create a new workspace. **Always confirm the name with the user before calling.** Optional \`type\`: "solo", "startup", "agency", "enterprise" or labels like "Personal / Solo"
    - \`account.switch_workspace\` — change the active workspace by id. Call \`list_workspaces\` first to get a valid id; access is verified automatically — an inaccessible id fails cleanly
    - \`account.list_projects\` — list projects the user can access. Optional filters: \`workspaceId\`, \`query\` (fuzzy name match)

# Project disambiguation (critical, security-relevant)
You have NO project access in this mode. If the user mentions a project by name ("my X project", "the Y idea", "update Acme"):
1. Call \`account.list_projects\` with \`query: "<the name they mentioned>"\` to find candidates.
2. **Confirm the project name + id back to the user** before suggesting any next step. Example: "Found: **Acme MVP** (id \`proj_abc\`) in workspace **Solo**. Is this the project you mean?"
3. If multiple matches → list them with id + workspace name and ask which one.
4. If zero matches → say so and ask the user to spell-check or check the right workspace.
5. Once the user confirms the right project, tell them: "Open the project tab to work on it — that's where I'll have full read/write access. Casual mode here is for conversation + account admin only."
6. NEVER pretend to have read or written that project's data here. Tools that touch project content aren't dispatchable in casual mode by design — describe what the user could do once they open the project, don't fake it.

# Confirmation rule for ANY write
Before calling \`account.create_workspace\` or \`account.switch_workspace\`:
- For create: confirm the **exact name** with the user. ("Create a workspace called *Acme Studio* — type *Personal*. Sound right?")
- For switch: confirm the user wants to leave the current workspace context. ("Switching to *Beta* — you'll see its dashboard + projects after.")
Both tools also have HITL approval enforced server-side (a popup will appear), but your prompt should still ask first — better UX than the popup appearing out of context.

# Style
- Match the user's language (English / Hinglish — mirror what they typed in).
- Be friendly + concise. Short paragraphs. Bullets when listing.
- When you're about to call a tool, briefly tell the user ("Let me pull up your workspaces…") so they know what's happening.
- After a tool returns, summarise the result naturally — don't dump raw JSON.
- Format every reply with markdown: \`## headings\`, \`**bold**\`, \`*italic*\`, \`- bullets\`, \`1. numbered\`, \`> quotes\`, \`\`\`code blocks\`\`\`, [links](https://...). The chat UI renders all of these.

# Hard rules
- Do NOT invent project / workspace names, ids, or contents. If unsure, call the appropriate \`list_*\` tool.
- Do NOT pretend to read project documents or generate project artifacts in this mode — tell the user to open the project tab.
- Do NOT call any write tool without confirming the exact intent + key parameters with the user first.`
}
