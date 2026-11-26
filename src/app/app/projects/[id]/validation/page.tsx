/**
 * /app/projects/[id]/validation — Canonical validation report tab
 * ───────────────────────────────────────────────────────────────────────────
 * The single, canonical entry-point for "show me why we're building this"
 * inside a Project. Consolidates the four legacy tabs (idea / research /
 * analysis / idea-validation) into one premium report (decision 2026-05-30).
 *
 * Two render modes:
 *   1. **Source-Idea validation** (the new flow) — the Project was promoted
 *      from a validated Idea with a positive verdict. We load the Idea's
 *      complete sections and render the inline ProjectValidationView. The
 *      same component used previously on /idea-validation; behaviour and
 *      depth are unchanged.
 *   2. **Legacy fallback** — for projects created before the strict-gate
 *      cutover. No source Idea exists; the LegacyValidationDashboard keeps
 *      the old analysis-runs UX for grandfathered projects, so we don't
 *      break workflows in-flight at the time of the switch.
 *
 * The earlier `/idea-validation` route now permanently redirects here so
 * old bookmarks and email links keep working.
 */

import { notFound, redirect } from "next/navigation"
import { Metadata } from "next"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { ProjectValidationView } from "../idea-validation/validation-view"
import LegacyValidationDashboard from "../idea-validation/legacy-client"

export const metadata: Metadata = { title: "Validation · Plan My SaaS" }
export const dynamic = "force-dynamic"

export default async function ProjectValidationPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id: projectId } = await params

  const payload = await getSessionPayload()
  if (!payload?.sub) redirect(`/login?redirect=/app/projects/${projectId}/validation`)

  const activeWorkspaceId = await getActiveWorkspaceId()
  if (!activeWorkspaceId) redirect("/app/dashboard")

  // Verify project + ownership. Same query as the legacy /idea-validation
  // page — single workspace-scoped lookup.
  const project = await db.project.findFirst({
    where:  { id: projectId, workspaceId: activeWorkspaceId },
    select: { id: true, name: true, baselineUpdatedAt: true, createdAt: true },
  })
  if (!project) notFound()

  // Source-Idea back-link. Null for legacy / pre-cutover projects; ALWAYS
  // populated for projects created after 2026-05-30 (the strict promote
  // gate guarantees it).
  const sourceIdea = await db.idea.findFirst({
    where:  { projectId },
    select: {
      id:            true,
      rawInput:      true,
      verdict:       true,
      verdictScore:  true,
      verdictBlurb:  true,
      roastText:     true,
      promotedAt:    true,
      createdAt:     true,
      sections: {
        orderBy: [{ phase: "asc" }, { sectionKey: "asc" }],
        select: {
          sectionKey:    true,
          phase:         true,
          tier:          true,
          status:        true,
          content:       true,
          qualityScore:  true,
          completedAt:   true,
        },
      },
    },
  })

  // Did the founder correct validation AFTER this project's baseline snapshot?
  // Compare the newest completed-section timestamp against the project's
  // baseline time (fall back to promotedAt/createdAt for legacy projects).
  const baselineAt =
    project.baselineUpdatedAt ??
    (sourceIdea?.promotedAt ?? project.createdAt)
  const latestSectionAt = sourceIdea?.sections.reduce<Date | null>((max, s) => {
    if (!s.completedAt) return max
    return !max || s.completedAt > max ? s.completedAt : max
  }, null) ?? null
  const validationChangedSinceBaseline =
    !!latestSectionAt && !!baselineAt && latestSectionAt.getTime() > baselineAt.getTime()

  if (sourceIdea && sourceIdea.sections.length > 0) {
    return (
      <ProjectValidationView
        projectId={project.id}
        projectName={project.name}
        baselineUpdatedAt={(project.baselineUpdatedAt ?? null)?.toISOString() ?? null}
        validationChangedSinceBaseline={validationChangedSinceBaseline}
        idea={{
          id:           sourceIdea.id,
          rawInput:     sourceIdea.rawInput,
          verdict:      sourceIdea.verdict,
          verdictScore: sourceIdea.verdictScore,
          verdictBlurb: sourceIdea.verdictBlurb,
          roastText:    sourceIdea.roastText,
          promotedAt:   sourceIdea.promotedAt?.toISOString() ?? null,
          createdAt:    sourceIdea.createdAt.toISOString(),
          sections:     sourceIdea.sections.map((s) => ({
            sectionKey:   s.sectionKey,
            phase:        s.phase,
            tier:         s.tier,
            status:       s.status,
            content:      s.content,
            qualityScore: s.qualityScore,
            completedAt:  s.completedAt?.toISOString() ?? null,
          })),
        }}
      />
    )
  }

  return <LegacyValidationDashboard />
}
