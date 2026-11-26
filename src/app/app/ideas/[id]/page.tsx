/**
 * /app/ideas/[id] — Idea report viewer (V2 magazine layout, default).
 * ───────────────────────────────────────────────────────────────────────────
 * Cutover 2026-06-21 — the 3,503-line legacy report-client + its inline
 * SectionContentRenderer have been replaced by the V2 stack:
 *
 *   <ReportClientV2 />        — smart wrapper (state + SSE + handlers)
 *     ↳ <ReportShellV2 />     — magazine layout (Verdict hero + 2-col grid)
 *       ↳ <SectionCardV2 />   — per-section premium card
 *         ↳ ~24 bespoke views — TamSamSomV2, RoastV2, UpgradeVerdictV2, …
 *
 * Server-side: auth + workspace gate + initial idea snapshot + section
 * content hydration. Client-side: ReportClientV2 owns interactivity.
 *
 * Per the per-surface-backup rule in CLAUDE.md, the legacy files are
 * preserved verbatim under
 *   src/_local-archive/idea-validation-v2-cutover-2026-06-21/
 * (auto-excluded from Coolify build via the `_local` convention).
 * They can be restored with a single COPY if a regression appears.
 */

import { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import type { AnyVerdict, IdeaStatus, IntakeAnswers } from "@/lib/idea-validation/types"
import { getTierSectionKeys } from "@/lib/idea-validation/sections/registry"
import { derivePauseState, type ReportPauseBlob } from "@/lib/idea-validation/pause-state"
import { ReportClientV2 } from "@/components/idea-validation/v2/report-client-v2"
import type { SectionSummary } from "@/components/idea-validation/v2/report-shell-v2"
import { UNLIMITED_CREDITS } from "@/lib/credits/ledger"

export const metadata: Metadata = { title: "Validation report · PlanMySaaS" }
export const dynamic = "force-dynamic"

export default async function IdeaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ v?: string }>
}) {
  const { id } = await params
  const { v: requestedVersionId } = await searchParams
  const payload = await getSessionPayload()
  if (!payload?.sub) redirect(`/login?redirect_url=/app/ideas/${id}`)
  const userId = payload.sub

  const idea = await db.idea.findFirst({
    where: {
      id,
      deletedAt: null,
      workspace: {
        deletedAt: null,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
        ],
      },
    },
    select: {
      id: true,
      kind: true,
      rawInput: true,
      intakeAnswers: true,
      status: true,
      verdict: true,
      verdictScore: true,
      verdictBlurb: true,
      roastText: true,
      fullReport: true,
      quickReport: true,
      promotedAt: true,
      projectId: true,
      currentReportVersionId: true,
      supersededByIdeaId: true,
      supersedesIdea:    { select: { id: true } },
      createdAt: true,
      workspace: { select: { owner: { select: { credits: true } } } }, // balance is the account's
      sections: {
        orderBy: [{ phase: "asc" }, { sectionKey: "asc" }],
        select: {
          sectionKey:   true,
          phase:        true,
          tier:         true,
          status:       true,
          stale:        true,
          qualityScore: true,
          startedAt:    true,
          completedAt:  true,
          errorMsg:     true,
          // V2 needs section content for the bespoke views. Pre-fetching
          // here saves ~24 follow-up round-trips on report load. Sections
          // whose content blob is large + tracked separately are loaded
          // lazily by the client wrapper on first paint anyway, so this
          // is the warmest-path optimization, not a hard requirement.
          content:      true,
        },
      },
    },
  })

  if (!idea) notFound()

  const kind = (idea.kind === "upgrade" ? "upgrade" : "new") as "new" | "upgrade"
  const expectedKeys = getTierSectionKeys(kind === "upgrade" ? "upgrade-quick" : "full")

  // Paused signal — two causes, same UI treatment:
  //   · ranOutOfCredits — orchestrator paused itself mid-run on a credit
  //     exhaustion (user can top up + resume).
  //   · userPausedAt    — user clicked the Pause button (POST /pause).
  // Either way, status is "intake_complete" with some sections
  // complete-but-not-all → Resume CTA in the UI.
  //
  // `ranOutOfCredits` records what happened during a past run; it is NOT a
  // fact about the present, and nothing clears it when the user tops up. So
  // it is re-checked against the live balance — see lib/idea-validation/
  // pause-state.ts for why (a paying customer was left permanently blocked).
  const reportBlob = (kind === "upgrade" ? idea.quickReport : idea.fullReport) as
    | ReportPauseBlob
    | null
  const { paused } = derivePauseState(reportBlob, UNLIMITED_CREDITS)

  // Coerce DB section rows to the lightweight summary shape.
  const sectionSummaries: SectionSummary[] = idea.sections.map((s) => ({
    sectionKey:   s.sectionKey,
    phase:        s.phase,
    tier:         s.tier,
    status:       normaliseStatus(s.status),
    // Only a completed section can be meaningfully "stale" (inputs changed
    // after it ran). Guard so a pending/failed row never shows the badge.
    stale:        s.stale === true && normaliseStatus(s.status) === "complete",
    qualityScore: s.qualityScore,
    startedAt:    s.startedAt?.toISOString() ?? null,
    completedAt:  s.completedAt?.toISOString() ?? null,
    errorMsg:     s.errorMsg,
  }))

  // Pre-fetched content map for sections that completed at SSR time.
  const contentByKey: Record<string, unknown> = {}
  for (const s of idea.sections) {
    if (s.status === "complete" && s.content) {
      contentByKey[s.sectionKey] = s.content
    }
  }

  // ── Report versions (project-style versioning) ─────────────────────────
  // Lightweight list for the version switcher. Newest last so v1 sorts first.
  const reportVersions = await db.ideaReportVersion.findMany({
    where: { ideaId: id },
    orderBy: { createdAt: "asc" },
    select: { id: true, versionTag: true, label: true, reason: true, createdAt: true },
  }).catch(() => [])

  // If the founder asked to view a PAST version (?v=<id>), swap the content
  // map + section statuses for that version's snapshot manifest. The report
  // then renders read-only from those exact snapshots. Invalid/unknown ids or
  // the current version fall through to the live view.
  let viewingVersion: { id: string; label: string; versionTag: string } | null = null
  const isPastVersion =
    !!requestedVersionId &&
    requestedVersionId !== idea.currentReportVersionId &&
    reportVersions.some((rv) => rv.id === requestedVersionId)

  if (isPastVersion) {
    const rv = await db.ideaReportVersion.findUnique({
      where: { id: requestedVersionId! },
      select: { id: true, versionTag: true, label: true, manifest: true },
    }).catch(() => null)
    const manifest = (rv?.manifest ?? {}) as Record<string, string>
    const snapIds = Object.values(manifest).filter(Boolean)
    if (rv && snapIds.length > 0) {
      const snaps = await db.ideaSectionVersion.findMany({
        where: { id: { in: snapIds } },
        select: { sectionKey: true, content: true },
      }).catch(() => [])
      // Rebuild the content map + force those sections "complete" so the
      // report shows the historical snapshot, not the live rows.
      for (const key of Object.keys(contentByKey)) delete contentByKey[key]
      const snapKeys = new Set<string>()
      for (const s of snaps) {
        if (s.content) { contentByKey[s.sectionKey] = s.content; snapKeys.add(s.sectionKey) }
      }
      for (const sum of sectionSummaries) {
        sum.status = snapKeys.has(sum.sectionKey) ? "complete" : "pending"
        sum.stale = false
      }
      viewingVersion = { id: rv.id, label: rv.label, versionTag: rv.versionTag }
    }
  }

  return (
    <ReportClientV2
      ideaId={idea.id}
      rawInput={idea.rawInput}
      intake={(idea.intakeAnswers as IntakeAnswers) ?? {}}
      initialStatus={idea.status as IdeaStatus}
      initialVerdict={(idea.verdict as AnyVerdict | null) ?? null}
      initialVerdictScore={idea.verdictScore}
      initialVerdictBlurb={idea.verdictBlurb}
      initialRoastText={idea.roastText}
      kind={kind}
      promotedAt={idea.promotedAt?.toISOString() ?? null}
      promotedProjectId={idea.projectId}
      supersededByIdeaId={idea.supersededByIdeaId}
      supersedesIdeaId={idea.supersedesIdea?.id ?? null}
      createdAt={idea.createdAt.toISOString()}
      workspaceCredits={UNLIMITED_CREDITS}
      expectedSectionKeys={expectedKeys}
      initialSections={sectionSummaries}
      initialContentByKey={contentByKey}
      paused={paused}
      reportVersions={reportVersions.map((rv) => ({
        id: rv.id,
        versionTag: rv.versionTag,
        label: rv.label,
        reason: rv.reason,
        createdAt: rv.createdAt.toISOString(),
        isCurrent: rv.id === idea.currentReportVersionId,
      }))}
      viewingVersionId={viewingVersion?.id ?? null}
      viewingVersionLabel={viewingVersion?.label ?? null}
    />
  )
}

function normaliseStatus(s: string): SectionSummary["status"] {
  switch (s) {
    case "complete":
    case "completed":
      return "complete"
    case "generating":
    case "running":
      return "generating"
    case "failed":
    case "error":
      return "failed"
    case "skipped":
      return "skipped"
    default:
      return "pending"
  }
}
