// ────────────────────────────────────────────────────────────────────────────
// The one thing a tool can ask the browser to do.
//
// A tool runs on the server. Some of what a founder asks for happens in their
// browser — opening a page, refreshing a list after an edit, jumping to the
// review queue. Until now there was no way to say so: the chat streamed plain
// text, tool results never left the server, and a tool that wanted a page
// opened could only hope the model would mention it.
//
// It did worse than hope. The first production session went:
//
//     founder:  open project settings
//     Nova:     Settings page khul gaya
//     (nothing opens)
//     founder:  nahi khula hai
//     Nova:     Settings page ab khul gaya
//     (nothing opens)
//
// The tool had returned a perfectly good href to a server that dropped it.
//
// So a tool that needs the browser to do something returns a `clientAction`
// alongside its normal data. The panel reads it off the streamed tool result
// and performs it. The set is small and closed on purpose: every entry is
// something the UI knows how to do and the user can see happen. Anything a
// tool cannot express here, it must not claim to have done.
// ────────────────────────────────────────────────────────────────────────────

export type ClientAction =
  /** Move to a page inside the app. */
  | { kind: "navigate"; href: string; label: string }
  /** Re-fetch the current screen — an edit landed and the page is now stale. */
  | { kind: "refresh"; reason: string }
  /** Send the founder to the pending-changes queue, where proposals wait. */
  | { kind: "review"; href: string; count: number }

/** Tool outputs carry this under a reserved key the panel looks for. */
export const CLIENT_ACTION_KEY = "clientAction" as const

export interface WithClientAction {
  clientAction?: ClientAction
}

/** Narrow an arbitrary streamed tool output to an action the panel can run.
 *  Tool output crosses a network boundary and is shaped by a model's arguments,
 *  so nothing about it is assumed — every field is checked before use. */
export function readClientAction(output: unknown): ClientAction | null {
  if (!output || typeof output !== "object") return null
  const raw = (output as Record<string, unknown>)[CLIENT_ACTION_KEY]
  if (!raw || typeof raw !== "object") return null
  const a = raw as Record<string, unknown>

  if (a.kind === "navigate" && typeof a.href === "string" && a.href.startsWith("/")) {
    return { kind: "navigate", href: a.href, label: typeof a.label === "string" ? a.label : "page" }
  }
  if (a.kind === "refresh") {
    return { kind: "refresh", reason: typeof a.reason === "string" ? a.reason : "" }
  }
  if (a.kind === "review" && typeof a.href === "string" && a.href.startsWith("/")) {
    return { kind: "review", href: a.href, count: typeof a.count === "number" ? a.count : 0 }
  }
  return null
}

/** What the founder sees while a tool runs. Tool names are internal
 *  ("entity.list", "idea_section.targeted_edit") and mean nothing to them. */
export function toolActivityLabel(toolName: string): string {
  const n = toolName.replace(/_/g, ".")
  if (n.startsWith("navigate")) return "Finding that page"
  if (n.startsWith("entity.list")) return "Looking at what's here"
  if (n.startsWith("entity.create")) return "Writing that down"
  if (n.startsWith("entity.update")) return "Preparing an edit"
  if (n.startsWith("change.request.apply")) return "Working out what this changes"
  if (n.includes("regenerate")) return "Regenerating"
  if (n.startsWith("memory")) return "Checking what I know"
  if (n.startsWith("competitor") || n.startsWith("bcs")) return "Researching"
  if (n.startsWith("account")) return "Checking your account"
  if (n.endsWith(".read")) return `Reading your ${n.split(".")[0].replace(/\./g, " ")}`
  if (n.endsWith(".update")) return "Preparing an edit"
  return "Working"
}
