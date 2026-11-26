/**
 * Single import point for the Nova tool catalog.
 *
 * Importing this module triggers registry side-effects in every tool
 * file — that's how `listTools()` / `getToolsForContext()` know the full
 * inventory.
 *
 * Convention: keep imports grouped by domain + alphabetical within a
 * group so adds are obvious in PR diffs.
 */

// ── Read tools (12 total) ──────────────────────────────────────────────
import "./read/project"
import "./read/idea"
import "./read/definition"
import "./read/architecture"
import "./read/features"
import "./read/phases"
import "./read/tech_design"
import "./read/prompts"
import "./read/frontend_blueprint"
import "./read/release_plans"
import "./read/event_flows"
import "./read/change_requests"
import "./read/entity_list"

// ── Research / cache tools ─────────────────────────────────────────────
import "./research/competitor_lookup"
import "./research/bcs_recompute"

// ── Sandbox / code execution (P3.2) ────────────────────────────────────
import "./sandbox/code_run"

// ── Memory tools — v1: pgvector semantic search + literal recency ────
//   read    — recency / kind / scope filter (no embedding required)
//   search  — pgvector cosine similarity over corpus + workspace/personal
//   append  — write a memory + auto-embed for future searches
import "./memory/read"
import "./memory/search"
import "./memory/append"

// ── Write tools (staged via NovaPendingChange — Plandex pattern) ──────
import "./write/founder_notes_update"
import "./write/idea_update"
import "./write/definition_update"
import "./write/feature_update"
import "./write/phase_update"
import "./write/entity_update"
import "./write/entity_create"
import "./write/change_request_apply"

// ── Meta tools (sub-agents, task spawning) ────────────────────────────
import "./meta/agent_spawn"
import "./meta/navigate"

// ── Generation tools — wraps src/lib/mcp/generators.ts ───────────────
import "./generate/architecture_regenerate"
import "./generate/features_regenerate"
import "./generate/phases_regenerate"
import "./generate/tech_design_regenerate"
import "./generate/prompts_regenerate"

// ── Idea-validation tools (Stage H — 2026-05-17) ─────────────────────
// Operate on the validation Idea / IdeaSection models (workspace-scoped,
// NOT project-scoped — they predate Project promotion). All three declare
// `requiresProject: false` so they remain available when the user chats
// on an idea-report page without an active Project.
import "./idea-section/read"
import "./idea-section/targeted_edit"
import "./idea-section/regenerate"

// ── Account / workspace tools (B1 — 2026-04-30) ──────────────────────
// These tools declare `requiresProject: false` so they're available in
// CASUAL chat (no active project). The registry's `getToolsForContext`
// excludes project-scoped tools when ctx.projectId is missing; THIS is
// what's left for users chatting on /app/dashboard, /app/team, etc.
import "./account/list_workspaces"
import "./account/create_workspace"
import "./account/switch_workspace"
import "./account/list_projects"

// ── Workspace tools (P1) ───────────────────────────────────────────────
// import "./workspace/share_toggle"
// ...

export { listTools, getTool, toolCount, getToolsForContext, registerTool } from "./registry"
export type { NovaTool, ToolContext, ToolResult, Capability } from "./types"
