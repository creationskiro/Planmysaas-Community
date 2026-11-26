/**
 * Nova settings hierarchy types (spec §13 + §13.3 + §22 + §25).
 *
 * Five-layer resolution (later overrides earlier):
 *   1. SYSTEM_DEFAULTS (constants in resolver.ts)
 *   2. User.novaPreferences           → personal preferences
 *   3. Workspace.novaSettings         → workspace-wide policy
 *   4. Project.novaSettings           → per-project overrides
 *   5. Session-level (in-memory only) → explicit /model, /permissions commands
 *
 * The shape is intentionally permissive — every field optional so a layer
 * only needs to specify what it overrides.
 */

import type { HITLMode } from "../tools/types"

export type ModelTier = "haiku" | "sonnet" | "opus"

/** Stage names that can carry per-stage HITL policy (§13.3). */
export type StageName =
  | "research"
  | "architecture"
  | "features"
  | "phases"
  | "tech_design"
  | "prompts"

/** MCP server config (spec §8.1) — stored on workspace settings. */
export interface MCPServerConfig {
  name:       string                    // human-readable
  transport:  "stdio" | "http" | "sse"
  url:        string                    // command for stdio, URL for http/sse
  authToken?: string                    // optional Bearer token (workspace-scoped)
}

export interface NovaSettings {
  // ── Model + HITL (apply at any layer) ────────────────────────────────
  /** Default tier for fresh sessions when no /model command issued. */
  defaultModel?: ModelTier

  /** Default HITL intervention mode (§22). */
  hitlMode?: HITLMode

  /** Per-stage HITL override (§13.3). Falls back to hitlMode when stage absent. */
  hitlPolicy?: Partial<Record<StageName, HITLMode>>

  // ── Cost caps (§25) ─────────────────────────────────────────────────
  /** Per-workspace daily credit cap. Workspace layer only. */
  dailyCreditCap?:   number
  /** Per-workspace monthly credit cap. Workspace layer only. */
  monthlyCreditCap?: number

  // ── Workspace-only ──────────────────────────────────────────────────
  /** External MCP servers this workspace has registered (§8.1 client side). */
  mcpServers?:    MCPServerConfig[]
  /** Whitelist of model identifiers permitted in this workspace. */
  allowedModels?: string[]

  // ── User-only ───────────────────────────────────────────────────────
  /** Preferred language for Nova's prose responses. */
  language?: "en" | "hi" | "hinglish"
  /** Whether Nova panel auto-opens on dashboard load (per-user). */
  autoOpenPanel?: boolean

  // ── Per-tool policy overrides (any layer; later layer wins) ──────────
  /**
   * Map of tool name → policy decision. When the enforce() check runs for
   * `tool.name`, it looks here first (resolved layer-merge order: project
   * > session > workspace > user > system). Unknown tools fall back to
   * the tool's own `defaultPolicy` annotation.
   *
   * Two value shapes are supported:
   *   - Single Decision    — applies to any intent (read AND write)
   *   - Tuple { read, write } — split decision per intent for tools that
   *     do both (e.g. memory.append wraps a read-then-write internally)
   *
   * Example:
   *   {
   *     "memory.append": "allow",
   *     "code.run":      "ask",
   *     "feature.update": { read: "allow", write: "ask" },
   *   }
   */
  toolPreferences?: Record<string, ToolPolicyDecisionLike>
}

/**
 * Mirror of ToolPolicyDecision for settings serialisation. We can't
 * directly import ToolPolicyDecision here because it lives in the tools
 * module and cycles wouldn't typecheck cleanly — keep it structurally
 * identical so JSON.parse round-trips back to the canonical type at the
 * enforce() call site.
 */
export type ToolPolicyDecisionLike =
  | "allow" | "ask" | "deny"
  | { read: "allow" | "ask" | "deny"; write: "allow" | "ask" | "deny" }

/** Layer that produced a particular field, surfaced for /doctor + UI. */
export type SettingsLayer = "system" | "user" | "workspace" | "project" | "session"

/**
 * Resolved settings + provenance. The `_layers` map keys are the same
 * keys as `NovaSettings`; values describe which layer provided that
 * field's final value. Lets the settings UI show "this defaultModel
 * comes from your workspace policy" etc.
 */
export interface ResolvedSettings extends NovaSettings {
  _layers: Partial<Record<keyof NovaSettings, SettingsLayer>>
}
