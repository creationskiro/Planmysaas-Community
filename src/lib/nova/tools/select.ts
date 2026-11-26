// ────────────────────────────────────────────────────────────────────────────
// Deciding which tools a turn actually needs, before the turn runs.
//
// Every Nova request carried all 41 tool definitions. Measured on a real
// project that is 3,846 tokens of names and descriptions alone, several times
// that once the JSON schemas are included — roughly 70% of the ~14,000 input
// tokens a question as small as "a project kya hai" was costing. The context
// blocks everyone suspected were the smaller half of the problem.
//
// Sending a model the entire toolbox for every question is the same mistake as
// sending it the entire codebase: it is not how anyone works. You look at what
// was asked, then reach for the few things that could answer it.
//
// So this triages the message first. It is rules, not a model call — a router
// that costs an LLM call to decide whether to make an LLM call has not saved
// anything.
//
// What it gates is LOADING, never access. Nova is told about every capability
// it has in the system prompt (see catalogue.ts, 453 tokens for all 41), so it
// always knows its full range; this only decides which definitions are worth
// carrying on this turn. When it needs one it is not holding, it offers, and
// the next turn's triage sees the intent and carries it.
//
// The everyday surface — reading, the backlog, editing — is always loaded, so
// most turns never hit that seam at all. Only the situational and expensive
// groups wait for a signal.
// ────────────────────────────────────────────────────────────────────────────

import type { AnyNovaTool } from "./types"

export type ToolGroup =
  | "core" | "read" | "backlog" | "edit" | "generate"
  | "memory" | "research" | "account" | "sandbox"

/** Which group a tool belongs to, by name. Anything unmatched falls to "read",
 *  which is the safe default: available, and cheap to carry. */
export function groupOf(name: string): ToolGroup {
  // account.list_projects is core, not account admin: it is the map of what
  // exists, and without it "babu project kholo" cannot resolve a name to a
  // project at all. The first triage put it behind a workspace/billing signal
  // and Nova answered that it had no access to the project list — which was
  // true, and entirely this function's doing.
  if (
    name === "navigate" || name === "project.read" ||
    name === "entity.list" || name === "account.list_projects"
  ) return "core"
  if (name.startsWith("account.")) return "account"
  if (name.startsWith("memory.")) return "memory"
  if (name === "code.run") return "sandbox"
  if (name === "competitor.lookup" || name === "bcs.recompute") return "research"
  if (name.includes(".regenerate") || name === "agent.spawn") return "generate"
  if (name === "entity.create" || name === "entity.update" || name === "change_request.apply") return "backlog"
  if (name.endsWith(".update") || name === "idea_section.targeted_edit") return "edit"
  return "read"
}

/** Signals that a group is worth its tokens on this turn. Written as whole
 *  words so "research" in "researching competitors" matches but "re-search"
 *  inside an unrelated word does not drag the group in. */
const SIGNALS: Record<Exclude<ToolGroup, "core" | "read">, RegExp> = {
  backlog: /\b(bug|bugs|issue|feedback|improve|improvement|backlog|request|change request|log (it|this|that)|note (it|this|that)|track)\b/i,
  edit:    /\b(change|update|edit|rename|rewrite|fix|correct|adjust|revise|set|replace|reword|tighten)\b/i,
  generate:/\b(generate|regenerate|rebuild|re-?run|redo|create the|build the|produce|draft the|autopilot)\b/i,
  memory:  /\b(remember|forget|noted|preference|always|never|from now on|keep in mind)\b/i,
  research:/\b(competitor|competitors|market|research|benchmark|compare to|who else)\b/i,
  account: /\b(workspace|workspaces|switch|billing|plan|subscription|seats|team member|another project|other project)\b/i,
  sandbox: /\b(run this|execute|calculate|compute|script|code block)\b/i,
}

export interface Selection {
  tools: AnyNovaTool[]
  groups: ToolGroup[]
  /** For logging: what was dropped, so a bad triage is visible rather than a
   *  mystery about why Nova "forgot" it could do something. */
  droppedCount: number
}

/**
 * Pick the tools for one turn.
 *
 * The everyday surface is unconditional. The situational and expensive groups
 * — regeneration, research, memory, account admin, the sandbox — wait for a
 * signal in the message.
 */
export function selectTools(args: {
  available: AnyNovaTool[]
  userMessage: string
  /** Groups to force in regardless of the message — used when a turn is
   *  already mid-task and the model asked for something last step. */
  force?: ToolGroup[]
}): Selection {
  const msg = args.userMessage ?? ""
  // Everything a founder does on a normal day, always in hand.
  const wanted = new Set<ToolGroup>(["core", "read", "backlog", "edit", ...(args.force ?? [])])

  for (const [group, signal] of Object.entries(SIGNALS) as [Exclude<ToolGroup, "core" | "read">, RegExp][]) {
    if (signal.test(msg)) wanted.add(group)
  }

  const tools = args.available.filter(t => wanted.has(groupOf(t.name)))
  return {
    tools,
    groups: [...wanted],
    droppedCount: args.available.length - tools.length,
  }
}
