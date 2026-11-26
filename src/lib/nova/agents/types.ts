/**
 * Sub-agent contract types (spec §6, §33).
 *
 * Sub-agents are NOT separate processes — they're tool-triggered subroutines
 * that spawn a child NovaSession with a constrained tool set (spec §34.2).
 *
 * Roster (initial 5 — only Critic implemented in #10.x):
 *   - Architect       — designs / critiques module breakdown   (Opus)
 *   - Researcher      — market scan + competitor analysis      (Sonnet)
 *   - Critic          — reviews other agents' output           (Opus, read-only)
 *   - QA              — generates acceptance criteria + edge   (Sonnet)
 *   - Coder Prompt-Smith — crafts per-feature build prompts    (Opus)
 */

export type AgentRole = "architect" | "researcher" | "critic" | "qa" | "prompt_smith"

/**
 * The structured packet a parent passes to a child sub-agent (§33.2).
 * Child trusts this — caller verified ownership/permissions upstream.
 */
export interface HandoffPacket {
  agentRole: AgentRole
  /** 1-2 sentence objective describing what the child should produce. */
  objective: string
  /** Identity / scope (mirrors ToolContext fields). */
  context: {
    userId:      string
    workspaceId: string
    projectId?:  string
    /** Parent session id — child links here so the UI can show the tree. */
    parentSessionId?: string
  }
  /** Optional inline material to seed the child's first turn. */
  inputData?: Record<string, unknown>
  /** Hard caps so a runaway child can't burn the parent's budget. */
  budget?: {
    maxTokens?:    number   // default 16000
    maxStepCount?: number   // default 4
    deadlineMs?:   number   // wall-clock cap; soft (best-effort)
  }
}

/**
 * Structured result the child returns to the parent (§33.2).
 */
export interface HandoffResult {
  status:    "complete" | "failed" | "partial" | "needs_clarification"
  /** Free-text final output from the child. */
  output:    string
  /** Optional structured payload — Critic returns CriticDecision (§21). */
  data?:     Record<string, unknown>
  cost: {
    tokensIn:  number
    tokensOut: number
  }
  durationMs: number
  warnings:   string[]
  /** Set when status === "needs_clarification". */
  followupNeeded?: string
  /** The child session id (for UI deep-linking). */
  childSessionId: string
}

// ─── Critic-specific decision (§21) ───────────────────────────────────

export type CriticAction = "PROCEED" | "REFINE" | "PIVOT"

export interface CriticDecision {
  action:        CriticAction
  rationale:     string                    // 1-2 sentences for UI
  refinementHint?: string                  // for REFINE: what to change
  pivotDirection?: string                  // for PIVOT: alternative approach
  qualityScore:  number                    // 0-100
  issues:        Array<{
    severity:    "high" | "medium" | "low"
    description: string
  }>
}
