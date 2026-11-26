import { redirect } from "next/navigation"

/**
 * Bare /app/projects/[id] had no page — every project surface lives under a
 * sub-route (/overview, /research, /checklist, …). Links that pointed at the
 * bare route (the "Build this idea" promote redirect, the "Promoted to
 * project" link) 404'd. This index redirects to the canonical project home
 * (/overview), preserving any query string (e.g. ?from=validation).
 */
export default async function ProjectIndexPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  const sp = await searchParams

  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === "string") qs.set(k, v)
    else if (Array.isArray(v) && v[0]) qs.set(k, v[0])
  }
  const q = qs.toString()

  redirect(`/app/projects/${id}/overview${q ? `?${q}` : ""}`)
}
