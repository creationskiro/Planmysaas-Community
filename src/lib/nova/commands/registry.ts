/**
 * Slash command registry — same pattern as tool registry. Side-effect
 * registration; barrel import triggers all command registrations.
 */

import type { NovaCommand } from "./types"

const COMMANDS = new Map<string, NovaCommand>()

export function registerCommand(cmd: NovaCommand): NovaCommand {
  if (COMMANDS.has(cmd.name)) {
    throw new Error(`[nova/commands] Duplicate command: ${cmd.name}`)
  }
  COMMANDS.set(cmd.name, cmd)
  return cmd
}

export function getCommand(name: string): NovaCommand | undefined {
  return COMMANDS.get(name)
}

export function listCommands(): NovaCommand[] {
  return Array.from(COMMANDS.values())
}
