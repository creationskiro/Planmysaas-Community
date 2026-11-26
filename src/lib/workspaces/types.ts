// ────────────────────────────────────────────────────────────────────────────
// Canonical workspace-type registry.
//
// Used by: onboarding Step 2, sidebar "New Workspace" modal, workspace
// settings page, and /api/workspaces/[id] PATCH. Keeping a single source of
// truth prevents drift — previously onboarding stored {solo|team} while
// settings stored {solo|startup|agency|corporate}, creating a silent UI
// mismatch.
//
// The `mode` value is what lives in DB (`Workspace.mode`). The `label` is
// what's rendered in every picker. The `icon` key resolves to a Lucide
// component in the caller (we don't import Lucide here to keep this file
// server/client agnostic).
// ────────────────────────────────────────────────────────────────────────────

export const WORKSPACE_TYPES = [
  { mode: "solo",      label: "Personal / Solo", icon: "UserCircle",  hint: "Just you — quick solo planning" },
  { mode: "startup",   label: "Startup Team",    icon: "Bolt",        hint: "Co-founders building a new product" },
  { mode: "agency",    label: "Agency",          icon: "Building2",   hint: "Plan projects for multiple clients" },
  { mode: "corporate", label: "Corporate Team",  icon: "Landmark",    hint: "Internal product planning at scale" },
] as const

export type WorkspaceMode = (typeof WORKSPACE_TYPES)[number]["mode"]

const ALL_MODES = WORKSPACE_TYPES.map(t => t.mode) as WorkspaceMode[]

/** Guard — only accept canonical modes; fall back to "solo" on garbage. */
export function asWorkspaceMode(raw: string | null | undefined): WorkspaceMode {
  if (!raw) return "solo"
  const v = raw.toLowerCase().trim()
  return (ALL_MODES as string[]).includes(v) ? (v as WorkspaceMode) : "solo"
}

/** Accepts the label displayed in onboarding/sidebar pickers OR the mode
 *  value stored in DB. Returns the canonical mode. Handles legacy "team"
 *  value from the old 2-mode binary — maps it to "startup". */
export function workspaceTypeToMode(input: string | null | undefined): WorkspaceMode {
  if (!input) return "solo"
  const v = input.trim()
  // Legacy binary values
  if (v.toLowerCase() === "team") return "startup"
  // Match by label
  const byLabel = WORKSPACE_TYPES.find(t => t.label.toLowerCase() === v.toLowerCase())
  if (byLabel) return byLabel.mode
  // Match by mode
  return asWorkspaceMode(v)
}
