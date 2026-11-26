/**
 * Nova Agent OS — canonical tool types.
 *
 * Every tool in the registry conforms to `NovaTool`. The shape is deliberately
 * close to the MCP TS SDK + Vercel AI SDK v6 conventions so the adapter layer
 * is thin. See spec §2 (Tool Registry), §4 (Permissions), §25 (Cost) at
 * /Plan/v3-agent-os-spec.md.
 *
 * Non-negotiables (from src/lib/nova/README.md):
 *   - tools NEVER throw — always return ToolResult envelope
 *   - inputs validated via Zod (Standard Schema)
 *   - all model calls go through src/lib/ai/router.ts (not raw clients)
 *   - all credit charges go through src/lib/credits/ledger.ts
 */

import type { z } from "zod"

// ─── Permission model ──────────────────────────────────────────────────

/**
 * Tool capability — maps to the role-flag set already surfaced by
 * verifyProjectOwnership() in src/lib/project-guard.ts. `canRead` is added
 * here because the existing role system implicitly grants read to every
 * member; making it explicit lets the registry filter cleanly.
 */
export type Capability =
  | "canRead"
  | "canWrite"
  | "canRunAI"
  | "canDelete"
  | "canExport"
  | "canManageWorkspace"

/**
 * Per-call decision (Cline pattern via spec §4.2). Three states matter:
 *   - "allow"  — execute silently
 *   - "ask"    — pause loop, surface approval card, model receives
 *                finishReason: "suspended" (§8)
 *   - "deny"   — set didRejectTool flag, return structured error to model
 */
export type Decision = "allow" | "ask" | "deny"

/**
 * Tool intent — for the read/write tuple decision (§4.1). Lets a single
 * logical capability split read=allow vs write=ask without splitting the
 * tool into two. Most tools are pure-read OR pure-write, but some
 * (memory.append wrapping a search-then-write internally) carry both.
 */
export type ToolIntent = "read" | "write"

/**
 * Per-tool user preference. Either a single Decision OR a tuple keyed by
 * intent. Persisted on Workspace.novaSettings.toolPreferences (and the
 * project / user / session layers via the standard 5-layer hierarchy)
 * so users can set "always allow" / "always ask" / "deny" per tool.
 * Resolved at enforce() time via resolveForContext() in settings/repo.ts.
 */
export type ToolPolicyDecision = Decision | { read: Decision; write: Decision }

/**
 * Session permission mode (§4.3). Cannot be elevated mid-session — force
 * a new session if the user wants more power. `read-only` exposes only
 * tools whose `capability === "canRead"`.
 */
export type PermissionMode = "read-only" | "editor" | "owner"

/**
 * Human-in-the-loop intervention mode (§22). Orthogonal to permission_mode:
 * permission says what Nova CAN do; HITL says how often it ASKS.
 */
export type HITLMode =
  | "full-auto"      // never pause except on errors
  | "gate-only"      // pause only at major stage boundaries
  | "checkpoint"     // pause before every regenerate or destructive write
  | "step-by-step"   // pause before every tool call (Cline-style)
  | "co-pilot"       // Nova proposes 2-3 options, user picks
  | "custom"         // per-stage policy
  | "smart-auto"     // starts full-auto, downgrades to checkpoint on signals

// ─── Tool execution context ────────────────────────────────────────────

/**
 * Runtime context passed to every tool's execute(). Caller (the agent loop
 * in src/lib/nova/loop.ts) is responsible for verifying ownership BEFORE
 * constructing this — tools trust the context.
 *
 * `suspend` is only set inside tool execution when the loop wants to allow
 * mid-execution suspension (§8.3). For read tools and v0 we leave it
 * undefined; tools that need clarification fail fast with a VALIDATION error.
 */
export interface ToolContext {
  // Identity (always present)
  userId:      string
  workspaceId: string
  projectId?:  string                 // optional — workspace-scoped tools (none yet) skip
  sessionId?:  string                 // null for direct API calls (no chat session yet)

  // Permission state
  permissionMode: PermissionMode
  hitlMode:       HITLMode
  /** Capabilities the current user has on this project (from role system). */
  capabilities:   readonly Capability[]

  // Optional links to higher-level constructs
  taskId?:       string
  parentTurnId?: string

  // Resume support (§8.2). When the loop resumes a suspended tool, it
  // populates this with the validated user-supplied data matching
  // `resumeSchema` declared by the tool. For initial read tools: unused.
  resumeData?: unknown

  /**
   * Suspension hook (§8.3). The agent loop optionally injects this. When a
   * tool needs more info from the user mid-execution, it can call:
   *
   *   if (!ctx.suspend) return err(ERR.INTERNAL, "suspend not available")
   *   return ctx.suspend({ reason: "Which city?", resumeSchema: cityZ })
   *
   * Non-throwing return (returns ToolResult-shaped suspended marker).
   */
  suspend?: (opts: {
    reason: string
    resumeSchema?: z.ZodSchema
  }) => Promise<SuspendedResult>
}

// ─── Tool result envelope ──────────────────────────────────────────────

/**
 * Standard `{ ok, data?, error? }` envelope. Tools NEVER throw — they
 * return this. Cline pattern + MCP standard. Lets the model retry
 * intelligently on structured error codes and lets the loop branch
 * cleanly without try/catch noise.
 */
export type ToolResult<T = unknown> =
  | { ok: true;  data: T;  warnings?: string[] }
  | { ok: false; error: ToolError }
  | SuspendedResult

export interface ToolError {
  /** Stable code for retry/policy logic. See ERR table in envelope.ts. */
  code:      string
  /** Human-readable message — also fed back to the model. */
  message:   string
  /** Hint to the model: should it retry with corrected input? */
  retryable?: boolean
  /** Optional structured details (e.g. validation field paths). */
  details?:  unknown
}

/**
 * Suspended result — distinct branch of ToolResult so the loop can detect
 * it without parsing errors. The loop persists the `resumeSchema` to
 * NovaAgentRun.resumeSchema (§8.2) and emits finishReason: "suspended".
 */
export interface SuspendedResult {
  ok:           false
  suspended:    true
  reason:       string
  resumeSchema?: z.ZodSchema
}

// ─── Tool cost (§25) ───────────────────────────────────────────────────

export interface ToolCost {
  /** Hard cap on input tokens. Loop refuses to call if would exceed. */
  maxInputTokens?:  number
  /** Hard cap on output tokens. Maps to model API max_tokens parameter. */
  maxOutputTokens?: number
  /**
   * Credits to charge on successful execution. 0 for read tools. The
   * actual debit goes through src/lib/credits/ledger.ts via the loop's
   * onTurnEnd hook — this field is the lookup, not the writer.
   */
  creditsCharged?:  number
  /**
   * Multiplier applied when this tool runs at a non-default tier (§25.3).
   * Haiku=0.3, Sonnet=1.0, Opus=3.0. The hook reads this; the field is
   * declarative.
   */
  modelMultiplier?: number
}

// ─── MCP-style tool annotations (§28.1) ────────────────────────────────

/**
 * Optional hints about the tool's behavior — consumed by the permission
 * enforcer + UI. Mirrors the MCP TS SDK `ToolAnnotations` so when we
 * publish tools over MCP (§8.1) the metadata is already there.
 */
export interface ToolAnnotations {
  /** Tool only reads — auto-allow even in stricter HITL modes. */
  readOnlyHint?:    boolean
  /** Tool deletes/overwrites — forces requireApproval regardless. */
  destructiveHint?: boolean
  /** Tool calls external network (web.search, web.fetch, MCP server). */
  openWorldHint?:   boolean
  /** Tool's results are cacheable for the session. */
  cacheableHint?:   boolean
}

// ─── The NovaTool interface ────────────────────────────────────────────

/**
 * THE tool spec. Generic over input + output types so the registry stays
 * type-safe end-to-end. See examples in src/lib/nova/tools/read/.
 *
 * Naming convention: `<domain>.<action>` (e.g., "project.read",
 * "feature.update"). Dots become underscores in the AI SDK adapter
 * because OpenAI/Anthropic tool names disallow dots.
 */
export interface NovaTool<TInput = unknown, TOutput = unknown> {
  // ── Identity ─────────────────────────────────────────────────────────
  /** Canonical name: "domain.action" (e.g. "project.read"). */
  name: string
  /** Description shown verbatim to the model. Be specific + actionable. */
  description: string

  // ── Schema (Standard Schema / Zod) ───────────────────────────────────
  /** Validates the model's input. Failure → VALIDATION error, retryable. */
  inputSchema:  z.ZodSchema<TInput>
  /** Optional. When set, return is validated before being sent to model. */
  outputSchema?: z.ZodSchema<TOutput>

  // ── Permission gating ────────────────────────────────────────────────
  /** Required role capability (e.g. "canRead", "canWrite"). */
  capability: Capability
  /** Tuple resolution intent — "read" for safe, "write" for impactful. */
  intent: ToolIntent

  // ── Scope ─────────────────────────────────────────────────────────────
  /**
   * Whether this tool needs `ctx.projectId` to do its work.
   *   - `true` (default): tool reads/writes a specific project; the
   *     registry filters it OUT of casual chat (no projectId) so the
   *     model doesn't try to call it without a target.
   *   - `false`: account/workspace-scoped tool (`list_workspaces`,
   *     `create_workspace`, `list_projects` cross-workspace listing) —
   *     stays available even without a project context.
   *
   * Filter treats undefined as `true` (safe by default — existing tools
   * all need a project; we don't have to retrofit each declaration).
   */
  requiresProject?: boolean

  // ── Approval / HITL ──────────────────────────────────────────────────
  /**
   * Force the loop to pause for user approval before executing — even in
   * `full-auto` HITL mode. Use for `*.delete`, share-token regeneration,
   * any irreversible action. Maps to Vercel AI SDK `toolApproval`.
   */
  requireApproval?: boolean

  // ── Cost & metadata ──────────────────────────────────────────────────
  cost?:        ToolCost
  annotations?: ToolAnnotations

  // ── Execute ──────────────────────────────────────────────────────────
  /**
   * Tool implementation. Must NOT throw — return ToolResult envelope.
   * Validate inputs at the boundary (the registry does Zod parse before
   * calling, but execute can defensive-check too).
   */
  execute: (input: TInput, ctx: ToolContext) => Promise<ToolResult<TOutput>>
}

/**
 * Tool definitions in the registry are stored as `NovaTool<unknown, unknown>`
 * (the registry is type-erased). When you add a tool, declare the typed
 * version locally (with full `<TInput, TOutput>` generics) and register it
 * via `registerTool(tool)` — the cast is one-way.
 */
export type AnyNovaTool = NovaTool<unknown, unknown>
