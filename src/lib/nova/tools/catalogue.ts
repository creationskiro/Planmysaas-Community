// ────────────────────────────────────────────────────────────────────────────
// Everything Nova can reach, stated in one place.
//
// Triage cut the tool definitions carried per turn from 41 to what the message
// needed, which was the right call for cost and the wrong call for capability:
// a tool that is not carried is a tool Nova does not know exists. Asked to open
// a project by name, it answered that it had no access to the project list.
// That was true, and it was the triage's doing.
//
// Access and loading are different things. I have access to a whole codebase
// and do not read all of it on every question; I know what is there and fetch
// what the task needs. Nova should work the same way, and the numbers say it
// can afford to: the full definitions are 3,826 tokens, but a one-line index of
// all 41 is 453.
//
// So the index names what Nova is NOT holding this turn, and nothing else — a
// loaded tool already carries its full schema, and repeating its description
// here costs the same tokens twice. Nova always knows its full range and never
// has to say "I cannot" about something it can do. If the capability it needs
// is not loaded, it offers, and the next turn's triage — which now sees the
// intent in the message — carries the tool.
//
// The index is generated from the registry rather than written by hand, so a
// new tool cannot be added without Nova learning about it.
// ────────────────────────────────────────────────────────────────────────────

import type { AnyNovaTool } from "./types"
import { groupOf, type ToolGroup } from "./select"

/** What each group is for, in the founder's terms rather than the code's. */
const GROUP_LABEL: Record<ToolGroup, string> = {
  core:     "Always available",
  read:     "Reading the project",
  backlog:  "Backlog — feedback, bugs, improvements, change requests",
  edit:     "Editing the plan",
  generate: "Regenerating a stage (uses AI tokens)",
  memory:   "Remembering things about you",
  research: "Research and competitors",
  account:  "Workspaces and account",
  sandbox:  "Running a calculation",
}

/** A short label for a capability Nova is not currently holding. Kept tight:
 *  this is a menu entry, not documentation — the full schema arrives with the
 *  tool if it is called for. */
function oneLine(description: string | undefined): string {
  const text = (description ?? "").replace(/\s+/g, " ").trim()
  if (!text) return ""
  const stop = text.search(/\.\s|\. $|\.$/)
  const first = stop > 0 ? text.slice(0, stop + 1) : text
  return first.length > 64 ? first.slice(0, 61).trimEnd() + "…" : first
}

/**
 * Tell Nova about the capabilities it is NOT holding this turn.
 *
 * Only those. A loaded tool already carries its full schema in the request, so
 * repeating its description here is the same tokens twice — the first version
 * of this index did exactly that and gave back most of what the triage had
 * saved.
 *
 * The result is the useful half: Nova sees everything it could do, pays only
 * for the part it cannot currently reach, and never has to tell someone it
 * lacks access to something this application can do.
 */
export function buildCapabilityIndex(args: {
  all: AnyNovaTool[]
  loaded: AnyNovaTool[]
}): string {
  const loadedNames = new Set(args.loaded.map(t => t.name))
  const absent = args.all.filter(t => !loadedNames.has(t.name))
  if (absent.length === 0) return ""

  const byGroup = new Map<ToolGroup, AnyNovaTool[]>()
  for (const t of absent) {
    const g = groupOf(t.name)
    byGroup.set(g, [...(byGroup.get(g) ?? []), t])
  }

  const order: ToolGroup[] = ["core", "read", "backlog", "edit", "generate", "research", "memory", "account", "sandbox"]
  const lines: string[] = [
    "## Also available to you",
    "",
    "You can do these too — they are simply not loaded on this turn. If one is",
    "what the user needs, say plainly that you can do it and offer; it will be",
    "in hand when they confirm. Never tell anyone you lack access to something",
    "on this list, and never claim to have already done it.",
    "",
  ]
  for (const group of order) {
    const tools = byGroup.get(group)
    if (!tools?.length) continue
    lines.push(`${GROUP_LABEL[group]}: ${tools.map(t => t.name).join(", ")}`)
  }
  lines.push("")
  for (const group of order) {
    for (const t of byGroup.get(group) ?? []) {
      const d = oneLine(t.description)
      if (d) lines.push(`- ${t.name} — ${d}`)
    }
  }
  return lines.join("\n").trim()
}
