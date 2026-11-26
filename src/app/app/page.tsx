import { redirect } from "next/navigation"

// /app default landing.
//
// Was: /app/dashboard. Switched 2026-05-16 to /app/ideas — the Idea Directory
// is the canonical entry surface for every workflow (validate fresh, plan a v2,
// re-open a past idea). Dashboard stays reachable at /app/dashboard for users
// who prefer the multi-card overview; a "Dashboard overview" link inside the
// Ideas page header surfaces it.
// Spec: docs/idea-validation/10-UNIFIED-ENTRY-FLOW.md §2
export default function AppIndexPage() {
  redirect("/app/ideas")
}
