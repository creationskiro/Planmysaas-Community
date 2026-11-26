// ────────────────────────────────────────────────────────────────────────────
// Workspace default-name derivation.
//
// Historical bug (userflow audit 2026-04-19, P0-5): both email and Google
// signup created a workspace with the hardcoded placeholder
// `${name ?? "My"} Workspace` — so every skipper ended up with
// "Alex Workspace" (email-path) or "My Workspace" (no-name Google) in their
// sidebar + invoices + team invite emails. The onboarding sync route made
// it worse by OVERWRITING the signup name with "My Workspace" whenever
// Step 2 was blank, even if Step 1 had captured the user's real name.
//
// This helper picks a better default using whatever signal is available:
//   - persona="Solo Founder" / "Consultant"  → "${FirstName}'s Studio"
//   - persona="Startup Team"                 → "${FirstName}'s Team"
//   - persona="Agency Owner"                 → "${FirstName}'s Agency"
//   - persona="Product Manager" / "AI Builder" / "Developer" / "Other" /
//     no persona                             → "${FirstName}'s Workspace"
//   - no name either                         → "My Workspace"
//
// Keep the output short — it shows up in the sidebar chip (~26 chars max)
// and on tax invoices.
// ────────────────────────────────────────────────────────────────────────────

export function deriveDefaultWorkspaceName(opts: {
  name?: string | null
  email?: string | null
  persona?: string | null
  workspaceType?: string | null
}): string {
  // 2026-06-02: prefer name → email local-part → "My Workspace".
  // Onboarding was removed and signup never re-prompts for a workspace
  // name, so the default we pick here is what the user sees on their
  // sidebar / invoices forever (unless they rename it in Settings).
  // Email-local-part is a much better fallback than "My Workspace" —
  // for "alex.chen@acme.com" we land at "Alex's Workspace" which is
  // recognisable + personal without sounding like a stranger.
  const first = firstName(opts.name) ?? firstNameFromEmail(opts.email)
  if (!first) return "My Workspace"

  const wsType = opts.workspaceType?.trim().toLowerCase()
  if (wsType === "personal / solo") return `${first}'s Studio`
  if (wsType === "agency")          return `${first}'s Agency`
  if (wsType === "startup team")    return `${first}'s Team`
  if (wsType === "corporate team")  return `${first}'s Team`

  const persona = opts.persona?.trim().toLowerCase()
  if (persona === "solo founder")   return `${first}'s Studio`
  if (persona === "consultant")     return `${first}'s Studio`
  if (persona === "agency owner")   return `${first}'s Agency`
  if (persona === "co-founder")     return `${first}'s Team`

  return `${first}'s Workspace`
}

function firstName(raw?: string | null): string | null {
  if (!raw) return null
  const first = raw.trim().split(/\s+/)[0]
  if (!first) return null
  // Capitalise once — many OAuth profiles return lowercase first names.
  return first.charAt(0).toUpperCase() + first.slice(1)
}

/**
 * Email fallback for when User.name is missing (e.g. Google signup that
 * surrendered an empty profile, or an email signup where the user left
 * the name field blank).
 *
 * Strategy:
 *   - Take the local-part before the @
 *   - Split on common separators (. _ -) and take the first chunk
 *   - "alex.chen@acme.com"  → "Alex"
 *   - "alex_chen@acme.com"  → "Alex"
 *   - "achen@acme.com"      → "Achen"
 *   - Reject pure-numeric / generic locals so we never surface
 *     "Admin's Workspace" or "12345's Workspace"
 */
function firstNameFromEmail(email?: string | null): string | null {
  if (!email) return null
  const local = email.split("@")[0]?.trim()
  if (!local) return null
  const chunk = local.split(/[._-]/)[0]
  if (!chunk || chunk.length < 2) return null
  // Skip role-style locals that don't represent a person.
  const generic = new Set(["admin", "info", "hello", "hi", "contact", "support", "team", "office", "noreply", "no-reply"])
  if (generic.has(chunk.toLowerCase())) return null
  // Pure numeric or mostly-numeric (e.g. "user12345") locals are noise.
  if (!/[a-z]/i.test(chunk)) return null
  return chunk.charAt(0).toUpperCase() + chunk.slice(1).toLowerCase()
}
