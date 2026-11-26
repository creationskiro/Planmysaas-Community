"use client"

/**
 * useActiveContext — derives the current "navigation context" from the URL.
 *
 * The contextual mono-sidebar pattern (Vercel-style) dispatches WHICH sidebar
 * to render based on where the user is in the app. This hook is the single
 * source of truth that the dispatcher reads.
 *
 * Contexts:
 *   - "project"   → user is inside a specific project workspace
 *                   (`/app/projects/[id]/...`)
 *   - "idea"      → user is inside an idea validation report
 *                   (`/app/ideas/[id]/...`)
 *   - "growth"    → user is in the growth engine (`/app/growth/...`)
 *   - "sabha"     → user is in the sabha operating team engine (`/app/sabha/...`)
 *   - "settings"  → user is in account / workspace settings (`/app/settings/...`)
 *   - "app"       → everywhere else inside `/app/*` (dashboard, projects list,
 *                   team, billing, support — the "main app" context)
 *   - "marketing" → user is on a public/marketing page (defensive fallback;
 *                   the contextual sidebar shouldn't render here at all,
 *                   but returning a value keeps callers' types narrow)
 *
 * Match order matters: more specific paths win. `/app/projects` (the list
 * page) returns "app" because it has no `[id]` segment; `/app/projects/abc`
 * returns "project" because it does.
 *
 * Server-render safe: usePathname() returns "" during SSR which falls
 * through to "app" — that's the most-common context, minimizing layout
 * thrash on hydration.
 */

import { usePathname } from "next/navigation"

export type ActiveContext = "project" | "idea" | "growth" | "sabha" | "settings" | "app" | "marketing"

export function useActiveContext(): ActiveContext {
  const pathname = usePathname() ?? ""
  return resolveContext(pathname)
}

/**
 * Pure function for the same logic — exported separately so server
 * components, tests, and middleware can call it without React state.
 */
export function resolveContext(pathname: string): ActiveContext {
  // Inside a specific project — `/app/projects/<cuid>/...`
  // Match against /app/projects/<something>/* but NOT /app/projects/new
  // (the list-style "create" page belongs to "app" context).
  const projectMatch = pathname.match(/^\/app\/projects\/([^/]+)/)
  if (projectMatch) {
    const id = projectMatch[1]
    // "new" is a sub-route on the projects list, not a real project id
    if (id !== "new") return "project"
  }
  // Inside a specific idea validation report — `/app/ideas/<cuid>/...` but NOT
  // the list (`/app/ideas`) or `/app/ideas/new`. Gives the idea its own
  // contextual sidebar (sections + "Back to App") just like a project.
  const ideaMatch = pathname.match(/^\/app\/ideas\/([^/]+)/)
  if (ideaMatch) {
    const id = ideaMatch[1]
    if (id !== "new") return "idea"
  }
  if (pathname.startsWith("/app/settings")) return "settings"
  if (pathname.startsWith("/app"))          return "app"
  return "marketing"
}
