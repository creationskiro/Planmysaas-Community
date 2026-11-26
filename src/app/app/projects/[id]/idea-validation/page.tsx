/**
 * /app/projects/[id]/idea-validation — permanent redirect
 * ───────────────────────────────────────────────────────────────────────────
 * 2026-05-30 — the canonical validation route is now `/validation`. This
 * stub keeps old bookmarks, email links, and stale browser tabs working
 * by redirecting to the new URL. The render logic + ProjectValidationView
 * + LegacyValidationDashboard fallback all moved to `validation/page.tsx`.
 *
 * The companion components (`validation-view.tsx`, `legacy-client.tsx`,
 * `BCSHeroCard.tsx`) stay in this directory — the new page imports them
 * from here to avoid a bulk file move.
 */

import { redirect } from "next/navigation"
import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Validation · Plan My SaaS",
  robots: { index: false, follow: false },
}

export default async function LegacyIdeaValidationRedirect({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  redirect(`/app/projects/${id}/validation`)
}
