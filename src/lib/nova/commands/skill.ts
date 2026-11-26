/**
 * /skill <name> [arg1=value] [arg2="value with spaces"]  — run a saved skill (spec §11, P2.1).
 *
 * Resolves the skill's prompt template + recommended toolset, then returns
 * a CommandResult whose `data.runAfter` field holds the materialised
 * prompt. The chat panel sees `data.runAfter` and feeds it back through
 * the v2 chat loop as if the user had typed the long form.
 *
 * Without an argument, lists all visible skills.
 * Without a project context the command is a no-op (skills are workspace-scoped).
 */

import { listSkillsForWorkspace, resolveSkill } from "@/lib/nova/skills/repo"
import { registerCommand } from "./registry"
import type { CommandResult } from "./types"

registerCommand({
  name:        "skill",
  description: "Run a saved skill (or list available skills with no arg).",
  scope:       "platform",
  requiresProject: true,

  async execute({ ctx, args }) {
    if (!ctx.workspaceId) {
      return { ok: false, error: "/skill needs a workspace context." }
    }

    const trimmed = (args ?? "").trim()

    // No arg → list available skills.
    if (!trimmed) {
      const skills = await listSkillsForWorkspace(ctx.workspaceId)
      if (skills.length === 0) {
        return { ok: true, text: "No skills available yet. Visit Skills page to add one." }
      }
      const grouped: Record<string, typeof skills> = {}
      for (const s of skills) {
        (grouped[s.category] ??= []).push(s)
      }
      const lines: string[] = ["## Available skills", ""]
      for (const [cat, list] of Object.entries(grouped)) {
        lines.push(`**${cat}**`)
        for (const s of list) {
          lines.push(`- \`/skill ${s.name}\` — ${s.displayName}`)
        }
        lines.push("")
      }
      lines.push("_Run with `/skill <name>` or use the Skills page for arg pickers._")
      return { ok: true, text: lines.join("\n"), data: { skills: skills.map(s => ({ name: s.name, category: s.category })) } }
    }

    // Parse: first token is name, rest is arg=value pairs.
    const [name, ...rest] = trimmed.split(/\s+/)
    const argMap = parseArgs(rest.join(" "))

    const result = await resolveSkill(ctx.workspaceId, name, argMap)
    if (!result.ok) {
      return { ok: false, error: result.reason }
    }

    const text = [
      `## Running skill: ${result.skill.displayName}`,
      "",
      "Sending the skill's prompt into Nova chat…",
    ].join("\n")

    const ret: CommandResult = {
      ok: true,
      text,
      data: {
        runAfter:         result.skill.finalPrompt,
        skillName:        result.skill.name,
        recommendedTools: result.skill.recommendedTools,
      },
    }
    return ret
  },
})

/**
 * Parse a string like `key1=value1 key2="multi word" key3=last` into a map.
 * Quotes are optional; values without quotes terminate at the next whitespace.
 */
function parseArgs(s: string): Record<string, string> {
  const out: Record<string, string> = {}
  if (!s.trim()) return out

  // Pattern: key=value where value is either "quoted" or unquoted-token.
  const re = /(\w+)=(?:"([^"]*)"|(\S+))/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s)) !== null) {
    const k = m[1]
    const v = m[2] ?? m[3] ?? ""
    out[k] = v
  }
  return out
}
