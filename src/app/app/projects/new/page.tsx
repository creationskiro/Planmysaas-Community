import { redirect } from "next/navigation"
import { Metadata } from "next"

// 2026-05-16 — direct project creation removed. Every Project on PlanMySaaS
// now flows from a validated Idea (see docs/idea-validation/10-UNIFIED-ENTRY-FLOW.md §6).
// Old URLs hitting /app/projects/new — including legacy ?skip=1 and
// ?from=validation params — land on the Idea Directory with a soft banner
// explaining the new flow. The pre-rewrite UI is backed up at
// _local-archive/projects-new-pre-removal-2026-05-16/.
export const metadata: Metadata = {
  title: "New Project | Plan My SaaS",
  // Belt-and-suspenders: don't index the redirect target in case a crawler
  // landed here via an old marketing page link.
  robots: { index: false, follow: false },
}

export default function NewProjectRedirectPage() {
  redirect("/app/ideas?next=create")
}
