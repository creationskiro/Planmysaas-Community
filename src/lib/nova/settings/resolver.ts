/**
 * Nova settings 5-layer resolver (spec §13).
 *
 * Pure function: takes NovaSettings from each layer, merges them in
 * priority order (later wins), and returns a ResolvedSettings with
 * provenance metadata so the UI / /doctor can show "this came from X."
 *
 * Why field-level merge (not whole-object replace):
 *   - User sets only `defaultModel: "opus"` — they don't want their
 *     workspace's `dailyCreditCap` overwritten by undefined.
 *   - Project sets only `hitlMode: "step-by-step"` — workspace's
 *     `mcpServers` array stays intact.
 *
 * Arrays + objects in nested fields (mcpServers, hitlPolicy) are
 * REPLACED whole, not merged. Predictable: project saying mcpServers=[]
 * means "no MCP servers for this project," not "merge with workspace's."
 */

import type {
  NovaSettings,
  ResolvedSettings,
  SettingsLayer,
  ModelTier,
} from "./types"
import type { HITLMode } from "../tools/types"

// ─── System defaults ──────────────────────────────────────────────────

const SYSTEM_DEFAULTS: NovaSettings = {
  defaultModel:    "sonnet",                    // §1.5 — Sonnet for standard turns
  hitlMode:        "smart-auto" as HITLMode,    // §22.2 — auto-downgrade on signals
  hitlPolicy:      {},                           // empty = use hitlMode for all stages
  dailyCreditCap:   undefined,                   // workspace-set (or null = no cap)
  monthlyCreditCap: undefined,
  mcpServers:       [],
  allowedModels:    ["haiku", "sonnet", "opus"], // all tiers allowed by default
  language:         "en",
  autoOpenPanel:    false,
}

// ─── Resolver ─────────────────────────────────────────────────────────

export interface ResolveInput {
  user?:      Partial<NovaSettings> | null
  workspace?: Partial<NovaSettings> | null
  project?:   Partial<NovaSettings> | null
  session?:   Partial<NovaSettings> | null
}

/**
 * Five-layer merge. Each layer's defined fields override prior layers;
 * undefined fields fall through.
 *
 * Provenance map: tracks which layer set each top-level key. Useful for
 * the settings UI ("inherited from workspace" labels).
 */
export function resolveNovaSettings(input: ResolveInput): ResolvedSettings {
  const layers: Array<{ name: SettingsLayer; data: Partial<NovaSettings> }> = [
    { name: "system",    data: SYSTEM_DEFAULTS },
    { name: "user",      data: input.user      ?? {} },
    { name: "workspace", data: input.workspace ?? {} },
    { name: "project",   data: input.project   ?? {} },
    { name: "session",   data: input.session   ?? {} },
  ]

  const merged: NovaSettings = {}
  const provenance: Partial<Record<keyof NovaSettings, SettingsLayer>> = {}

  for (const { name, data } of layers) {
    for (const k of Object.keys(data) as Array<keyof NovaSettings>) {
      const v = data[k]
      if (v === undefined) continue
      // Whole-replace semantics for arrays + objects so callers can
      // predictably override instead of getting accidental merges.
      ;(merged as Record<string, unknown>)[k] = v
      provenance[k] = name
    }
  }

  return { ...merged, _layers: provenance }
}

// ─── Convenience getters ──────────────────────────────────────────────

/**
 * Resolve the active HITL mode for a specific stage. Per-stage policy
 * (§13.3) overrides the global hitlMode for that stage only.
 */
export function effectiveHITLMode(
  resolved: ResolvedSettings,
  stage:    "research" | "architecture" | "features" | "phases" | "tech_design" | "prompts" | undefined,
): HITLMode {
  if (stage && resolved.hitlPolicy?.[stage]) return resolved.hitlPolicy[stage]!
  return resolved.hitlMode ?? "smart-auto"
}

/**
 * Resolve the model identifier to use for a session, with the workspace
 * `allowedModels` whitelist applied. If the user's default isn't in the
 * whitelist, fall back to the first allowed tier (or Sonnet as last resort).
 */
export function effectiveModelTier(resolved: ResolvedSettings): ModelTier {
  const allowed = resolved.allowedModels ?? ["haiku", "sonnet", "opus"]
  const desired = resolved.defaultModel ?? "sonnet"
  if ((allowed as ModelTier[]).includes(desired)) return desired
  return ((allowed[0] as ModelTier) ?? "sonnet")
}
