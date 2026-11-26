/**
 * NovaTool registry — single source of truth for what tools exist and which
 * are available in a given session context.
 *
 * Design notes:
 *   - In-process Map; rebuilt on every Node.js cold start. Tools are
 *     registered at import time via side-effectful `registerTool(...)` calls
 *     in each tool module. Import the index (src/lib/nova/tools/index.ts)
 *     once from the agent loop to pull all tools in.
 *   - Duplicate-name registration throws at BOOT time (not runtime) so
 *     typos are caught on first import.
 *   - Context-aware filtering is pure (ctx in → tools out) so it's safe to
 *     call on every loop step without caching concerns.
 */

import type { NovaTool, ToolContext, Capability, AnyNovaTool } from "./types"

// ─── Storage ────────────────────────────────────────────────────────────

const TOOLS = new Map<string, AnyNovaTool>()

// ─── Mutators ───────────────────────────────────────────────────────────

/**
 * Register a tool. Call once per tool at module scope. Throws on duplicate
 * so collisions surface during app boot, not at model-invocation time.
 */
export function registerTool<I, O>(tool: NovaTool<I, O>): NovaTool<I, O> {
  if (TOOLS.has(tool.name)) {
    throw new Error(
      `[nova/tools] Duplicate tool registration: "${tool.name}". ` +
      `Rename one, or delete the stale import.`,
    )
  }
  TOOLS.set(tool.name, tool as AnyNovaTool)
  return tool
}

// ─── Accessors ──────────────────────────────────────────────────────────

export function getTool(name: string): AnyNovaTool | undefined {
  return TOOLS.get(name)
}

export function listTools(): AnyNovaTool[] {
  return Array.from(TOOLS.values())
}

export function toolCount(): number {
  return TOOLS.size
}

/**
 * Mode → capabilities matrix. Drives `getToolsForContext`.
 *
 * Rationale:
 *   - `read-only`: safe for viewer role + "inspect my plan" sessions.
 *     Excludes AI generation because regeneration is state-changing.
 *   - `editor`:   default for most authenticated sessions. Includes AI gen.
 *   - `owner`:    adds destructive + workspace-scope ops.
 *
 * Callers can further narrow via per-user tool preferences (not
 * implemented yet — will live on Workspace.novaSettings).
 */
const MODE_CAPABILITIES: Record<
  ToolContext["permissionMode"],
  readonly Capability[]
> = {
  "read-only": ["canRead"],
  "editor":    ["canRead", "canWrite", "canRunAI", "canExport"],
  "owner":     ["canRead", "canWrite", "canRunAI", "canExport", "canDelete", "canManageWorkspace"],
}

/**
 * Return the subset of tools available to this context. Used by the agent
 * loop to build the tool list passed to the model.
 *
 * Filter criteria (ALL must be true):
 *   1. Tool's `capability` is in the session's permission mode.
 *   2. Tool's `capability` is in the user's `ctx.capabilities` (role-based).
 *   3. Scope: when `ctx.projectId` is missing (casual chat — A2 / 2026-04-30),
 *      project-scoped tools are excluded. A tool opts in to casual mode by
 *      declaring `requiresProject: false`; undefined defaults to true so
 *      existing tools stay project-only by default.
 */
export function getToolsForContext(ctx: ToolContext): AnyNovaTool[] {
  const modeCaps = MODE_CAPABILITIES[ctx.permissionMode]
  const hasProject = !!ctx.projectId
  return listTools().filter(t => {
    if (!modeCaps.includes(t.capability)) return false
    if (!ctx.capabilities.includes(t.capability)) return false
    // Project scope filter — exclude project-required tools in casual mode.
    if (!hasProject && t.requiresProject !== false) return false
    return true
  })
}

/**
 * Dev-only: clear the registry. Used by tests and hot-reload boundaries.
 * Never call in production — registration is one-shot at boot.
 */
export function _resetRegistryForTests(): void {
  TOOLS.clear()
}
