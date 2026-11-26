/**
 * /app/ideas/[id]/[sectionKey]
 * Individual section page — full-width view of a single validation section.
 * Server component: fetches idea + section content from DB, then renders
 * the bespoke section view in a clean full-width layout.
 */

import { notFound, redirect } from "next/navigation"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import type { Metadata } from "next"
import { SectionPageClient } from "@/components/idea-validation/v2/section-page-client"
import { SECTION_TITLE } from "@/components/idea-validation/v2/idea-sidebar"
import { derivePauseState, type ReportPauseBlob } from "@/lib/idea-validation/pause-state"
import { UNLIMITED_CREDITS } from "@/lib/credits/ledger"

export const dynamic = "force-dynamic"

// Valid section keys — any slug not in this set 404s immediately
const VALID_SECTION_KEYS = new Set([
  "problem-validation",
  "customer-personas",
  "jtbd-analysis",
  "founder-market-fit",
  "customer-interview-plan",
  "tam-sam-som",
  "why-now",
  "demand-signals",
  "analogies-postmortems",
  "competitive-landscape",
  "brand-naming-check",
  "switching-costs",
  "willingness-to-pay",
  "unit-economics",
  "distribution-channels",
  "content-seo-landscape",
  "legal-regulatory",
  "founder-side-legal",
  "tech-stack-lockin",
  "talent-hiring",
  "risk-register",
  "validation-experiments",
  "swot",
  "porters-five-forces",
  "business-model-canvas",
  "pmf-score",
  "research-synthesis",
  "roast",
  "executive-summary",
  "upgrade-snapshot",
  "upgrade-positioning",
  "upgrade-tech-debt",
  "upgrade-opportunity",
  "upgrade-verdict",
])

// Ordered list used for prev/next navigation
const SECTION_ORDER = [
  "problem-validation",
  "customer-personas",
  "jtbd-analysis",
  "founder-market-fit",
  "customer-interview-plan",
  "tam-sam-som",
  "why-now",
  "demand-signals",
  "analogies-postmortems",
  "competitive-landscape",
  "brand-naming-check",
  "switching-costs",
  "willingness-to-pay",
  "unit-economics",
  "distribution-channels",
  "content-seo-landscape",
  "legal-regulatory",
  "founder-side-legal",
  "tech-stack-lockin",
  "talent-hiring",
  "risk-register",
  "validation-experiments",
  "swot",
  "porters-five-forces",
  "business-model-canvas",
  "pmf-score",
  "research-synthesis",
  "roast",
  "executive-summary",
]

const UPGRADE_SECTION_ORDER = [
  "upgrade-snapshot",
  "upgrade-positioning",
  "upgrade-tech-debt",
  "upgrade-opportunity",
  "upgrade-verdict",
]

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; sectionKey: string }>
}): Promise<Metadata> {
  const { sectionKey } = await params
  const title = SECTION_TITLE[sectionKey] ?? "Section"
  return { title: `${title} · Validation Report · PlanMySaaS` }
}

export default async function SectionPage({
  params,
}: {
  params: Promise<{ id: string; sectionKey: string }>
}) {
  const { id, sectionKey } = await params

  // Gate invalid slugs (so routes like /app/ideas/[id]/intake don't match here)
  if (!VALID_SECTION_KEYS.has(sectionKey)) notFound()

  const payload = await getSessionPayload()
  if (!payload?.sub) redirect(`/login?redirect_url=/app/ideas/${id}/${sectionKey}`)
  const userId = payload.sub

  // Fetch idea + the single section row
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
      status: true,
      quickReport: true,
      fullReport: true,
      // Needed to re-check a credit pause against the live balance.
      workspace: { select: { owner: { select: { credits: true } } } }, // balance is the account's
      sections: {
        where: { sectionKey },
        select: {
          sectionKey:   true,
          phase:        true,
          tier:         true,
          status:       true,
          qualityScore: true,
          errorMsg:     true,
          startedAt:    true,
          completedAt:  true,
          content:      true,
        },
        take: 1,
      },
    },
  })

  if (!idea) notFound()

  // Build nav order from DB (phase asc, sectionKey asc) — matches sidebar visual order.
  // Do NOT use the hardcoded SECTION_ORDER which diverges from the sidebar,
  // causing ← / → buttons to feel like they go in the wrong direction.
  const allSections = await db.ideaSection.findMany({
    where: { ideaId: id },
    select: { sectionKey: true, status: true },
    orderBy: [{ phase: "asc" }, { sectionKey: "asc" }],
  })
  // Exclude quick-verdict (never shown as a section page) and skip unknown keys
  const navOrder = allSections
    .map((s) => s.sectionKey)
    .filter((k) => k !== "quick-verdict" && VALID_SECTION_KEYS.has(k))

  const currentIdx = navOrder.indexOf(sectionKey)
  const prevKey = currentIdx > 0 ? navOrder[currentIdx - 1] : null
  const nextKey = currentIdx < navOrder.length - 1 ? navOrder[currentIdx + 1] : null

  const sectionRow = idea.sections[0] ?? null
  const sectionStatus = normaliseStatus(sectionRow?.status ?? "pending")

  // Did the whole run pause on 0 credits? Mirrors the overview's signal so a
  // not-yet-run section shows "recharge to continue" instead of a spinner.
  // Re-checked against the live balance rather than trusting the stored flag —
  // see lib/idea-validation/pause-state.ts.
  const reportBlob = (idea.kind === "upgrade" ? idea.quickReport : idea.fullReport) as
    | ReportPauseBlob
    | null
  const { paused: pausedForCredits } = derivePauseState(reportBlob, UNLIMITED_CREDITS)

  return (
    <SectionPageClient
      ideaId={id}
      sectionKey={sectionKey}
      sectionTitle={SECTION_TITLE[sectionKey] ?? sectionKey}
      status={sectionStatus}
      qualityScore={sectionRow?.qualityScore ?? null}
      errorMsg={sectionRow?.errorMsg ?? null}
      content={sectionRow?.status === "complete" ? sectionRow.content : null}
      prevKey={prevKey}
      nextKey={nextKey}
      rawInput={idea.rawInput}
      pausedForCredits={pausedForCredits}
    />
  )
}

function normaliseStatus(s: string): "pending" | "generating" | "complete" | "failed" | "skipped" {
  switch (s) {
    case "complete":
    case "completed":  return "complete"
    case "generating":
    case "running":    return "generating"
    case "failed":
    case "error":      return "failed"
    case "skipped":    return "skipped"
    default:           return "pending"
  }
}
