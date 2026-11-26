/**
 * Slash command primitives (spec §12, §34.7).
 *
 * Slash commands are USER-invoked and run synchronously WITHOUT going
 * through the agent loop. They produce structured results that the chat
 * UI renders inline as a special card type.
 *
 * Distinction from tools (which the model invokes during a loop):
 *   - Slash: instant, deterministic, free, never charges credits.
 *   - Tool:  agent loop, possibly multiple steps, may charge credits.
 */

import type { ToolContext } from "../tools/types"

export interface CommandContext {
  /** Same identity / scope shape as ToolContext (for consistency). */
  ctx: ToolContext
  /** Raw arg string after the command name (e.g. "/model haiku" → "haiku"). */
  args: string
}

/**
 * The result envelope. Every command returns this so the UI can render
 * uniformly. `text` is the human-readable summary; `data` is structured
 * for richer UI layouts later (charts, tables, etc.).
 */
export type CommandResult =
  | {
      ok: true
      /** Markdown-friendly summary to render in the chat bubble. */
      text: string
      /** Optional structured payload for richer card UI. */
      data?: Record<string, unknown>
    }
  | {
      ok: false
      error: string
    }

export interface NovaCommand {
  /** Without the leading slash (e.g. "doctor", not "/doctor"). */
  name: string
  /** Shown in /help and the autocomplete dropdown. */
  description: string
  /** Where this command can run. */
  scope: "chat" | "platform"
  /** Whether this command needs a project in context. */
  requiresProject?: boolean
  /** The actual implementation. */
  execute: (input: CommandContext) => Promise<CommandResult>
}
