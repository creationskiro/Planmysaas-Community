/**
 * /app/ideas — Idea Directory (workspace idea browser)
 * ───────────────────────────────────────────────────────────────────────────
 * Default post-onboarding landing (2026-05-16 rewrite). Every workflow on
 * PlanMySaaS starts here: validate a fresh idea, plan a v2 of an existing
 * product, re-open an in-flight validation, or promote a validated idea to
 * a Project.
 *
 * URL state (per the admin rule "filter/sort state must be URL-encoded"):
 *   ?sort      — score | updated | created | title    (default: score)
 *   ?archived  — 1 to include archived/abandoned       (default: hidden)
 *   ?welcome   — 1 to render the post-onboarding banner
 *   ?next      — "create" to surface the projects-removed banner (Stage F)
 *
 * Server-rendered: auth + workspace gate + DB read. Sort + archive toggle
 * are simple <Link> hrefs (no client hydration needed); the page rebuilds
 * with the new params. Heavy interactivity (kind=upgrade intake, live
 * credit counter) lives in dedicated client surfaces, not this list.
 *
 * Spec: docs/idea-validation/10-UNIFIED-ENTRY-FLOW.md §3
 */

import { Metadata } from "next"
import { redirect } from "next/navigation"
import Link from "next/link"
import {
  Lightbulb, Plus, Clock, CheckCircle2, Loader2, Rocket,
  Archive, ArrowUpDown, LayoutDashboard, GitBranch, Sparkles,
} from "lucide-react"
import { db } from "@/lib/db"
import { reportError } from "@/lib/observability/report"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { getActiveWorkspaceEntitlement } from "@/lib/subscription"
import { PageHeader } from "@/components/layout/page-header"
import { IdeasHeaderActions } from "./ideas-header-actions"
import { IdeasFilterBar } from "./ideas-filter-bar"
import { IdeaCardMenu } from "./idea-card-menu"
import { DemoExampleStrip } from "@/components/onboarding/DemoExampleStrip"
import type {
  IdeaStatus,
  IntakeAnswers,
  Verdict,
} from "@/lib/idea-validation/types"

// Per-plan soft cap on active (non-archived) ideas. Spec:
// docs/idea-validation/10-UNIFIED-ENTRY-FLOW.md §3. Cap is advisory — we
// surface a warning at ≥85% utilisation; we never hard-block at this layer.
const IDEA_LIMIT_BY_PLAN: Record<string, number> = {
  free:    50,
  starter: 200,
  pro:     500,
  team:    500,
}

export const metadata: Metadata = { title: "Ideas · PlanMySaaS" }
export const dynamic = "force-dynamic"

const ACCENT = "#FF7A00"
const ACCENT_DARK = "#E86E00"

// Visual map for ALL verdict values stored in `Idea.verdict` (a plain
// String? column). Two enums share the column, disambiguated by `Idea.kind`:
//   • Greenfield (kind="new")     — BUILD_NOW / BUILD_WITH_PIVOT / RECONSIDER / DO_NOT_BUILD
//   • Upgrade   (kind="upgrade") — MAJOR_UPGRADE / INCREMENTAL / PIVOT / MAINTAIN
// Until 2026-06-10 this map only covered the greenfield set, so any upgrade
// idea in the list crashed the Server Component render with
// "Cannot read properties of undefined (reading 'color')". Keep both sets
// here + a DEFAULT_VISUAL fallback so a stray/legacy value never crashes
// the directory again.
const DEFAULT_VISUAL = { color: "#64748b", bg: "rgba(100,116,139,0.10)", label: "Verdict", icon: "•" }
const VERDICT_VISUAL: Record<string, { color: string; bg: string; label: string; icon: string }> = {
  BUILD_NOW:        { color: "#16a34a", bg: "rgba(22,163,74,0.10)",  label: "Build Now",       icon: "✓" },
  BUILD_WITH_PIVOT: { color: "#f59e0b", bg: "rgba(245,158,11,0.10)", label: "Pivot",           icon: "↻" },
  RECONSIDER:       { color: "#ea580c", bg: "rgba(234,88,12,0.10)",  label: "Reconsider",      icon: "⚠" },
  DO_NOT_BUILD:     { color: "#dc2626", bg: "rgba(220,38,38,0.10)",  label: "Don't build",     icon: "✗" },
  MAJOR_UPGRADE:    { color: "#16a34a", bg: "rgba(22,163,74,0.10)",  label: "Major Upgrade",   icon: "✓" },
  INCREMENTAL:      { color: "#0ea5e9", bg: "rgba(14,165,233,0.10)", label: "Incremental",     icon: "→" },
  PIVOT:            { color: "#f59e0b", bg: "rgba(245,158,11,0.10)", label: "Pivot",           icon: "↻" },
  MAINTAIN:         { color: "#64748b", bg: "rgba(100,116,139,0.10)", label: "Maintain",       icon: "•" },
}
function verdictVisual(v: string | null | undefined) {
  return (v && VERDICT_VISUAL[v]) || DEFAULT_VISUAL
}

type SortKey = "updated" | "score" | "created" | "title"

function parseSort(raw: string | string[] | undefined): SortKey {
  const v = Array.isArray(raw) ? raw[0] : raw
  if (v === "score" || v === "created" || v === "title") return v
  // 2026-05-28: default is now "updated" (latest first) per user feedback —
  // founders want their fresh work at the top, not the highest-score idea
  // from weeks ago.
  return "updated"
}

// Prisma orderBy per sort key. `verdictScore` is nullable so we explicitly
// push nulls to the end on the score sort — drafts and in-progress ideas
// shouldn't outrank a Build-Now verdict.
function orderByForSort(sort: SortKey) {
  switch (sort) {
    case "updated":
      return { updatedAt: "desc" as const }
    case "created":
      return { createdAt: "desc" as const }
    case "title":
      // Idea.title is auto-generated by run-v2; falls back to rawInput
      // alphabetical for ideas that haven't run yet.
      return [
        { title: { sort: "asc" as const, nulls: "last" as const } },
        { rawInput: "asc" as const },
      ]
    case "score":
    default:
      return [
        { verdictScore: { sort: "desc" as const, nulls: "last" as const } },
        { updatedAt: "desc" as const },
      ]
  }
}

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "updated", label: "Last updated" },
  { key: "score",   label: "Verdict score" },
  { key: "created", label: "Date created" },
  { key: "title",   label: "Alphabetical" },
]

export default async function IdeasListPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; archived?: string; welcome?: string; next?: string }>
}) {
  const params = await searchParams
  const sort = parseSort(params.sort)
  const showArchived = params.archived === "1"
  const showWelcome = params.welcome === "1"
  const showCreateBanner = params.next === "create"

  const payload = await getSessionPayload()
  if (!payload?.sub) redirect("/login?redirect_url=/app/ideas")
  const userId = payload.sub

  const workspaceId = await getActiveWorkspaceId()
  if (!workspaceId) redirect("/onboarding")

  const wsAccess = await db.workspace.findFirst({
    where: {
      id: workspaceId,
      deletedAt: null,
      OR: [
        { ownerId: userId },
        { members: { some: { userId } } },
      ],
    },
    select: { id: true },
  })
  if (!wsAccess) redirect("/onboarding")

  // Fetch ideas + archived count + active count + plan entitlement in parallel.
  // - Archive count drives the "Show archived (N)" toggle.
  // - Active count + plan drive the soft-limit warning banner.
  // - Entitlement comes from getActiveWorkspaceEntitlement so we honour the
  //   same plan-resolution rule used by /app/billing + /api/dashboard
  //   (paid label only when Subscription is in a good status).
  // 2026-06-15 — switched from Promise.all to Promise.allSettled. The
  // primary capability of this route is "show the user their ideas" — a
  // transient billing-resolver hiccup or a count query hitting a slow
  // index path used to take the entire grid down with it (Promise.all is
  // all-or-nothing). Now each sub-query degrades to a safe default and a
  // soft "partial load" banner explains what's missing, while the ideas
  // grid keeps rendering. See route-scoped error.tsx for the last-resort
  // boundary when the page itself can't render.
  const [ideasR, archivedR, activeR, entR] = await Promise.allSettled([
    db.idea.findMany({
      where: {
        workspaceId,
        // Archived ideas are filtered on `archivedAt`, not `deletedAt`.
        // `deletedAt` could never work here: Idea is a SOFT_DELETE_MODEL, so
        // the extension appends `deletedAt: null` to every read through `db` —
        // the archived view was asking for rows the client is built to hide,
        // and returned nothing no matter how many ideas had been archived.
        ...(showArchived ? { archivedAt: { not: null } } : { archivedAt: null }),
      },
      orderBy: orderByForSort(sort),
      take: 100,
      select: {
        id: true,
        // `kind` added 2026-05-16 (Stage G.1 migration). Renders the
        // "Upgrade" badge on cards for kind="upgrade" ideas. Defaults to
        // "new" via the column default, so pre-migration rows are safe.
        kind: true,
        title: true,
        rawInput: true,
        intakeAnswers: true,
        status: true,
        verdict: true,
        verdictScore: true,
        verdictBlurb: true,
        promotedAt: true,
        projectId: true,
        createdAt: true,
        updatedAt: true,
        archivedAt: true,
      },
    }),
    db.idea.count({
      where: {
        workspaceId,
        archivedAt: { not: null },
      },
    }),
    db.idea.count({
      where: { workspaceId, archivedAt: null },
    }),
    getActiveWorkspaceEntitlement(userId),
  ])

  const ideas         = ideasR.status    === "fulfilled" ? ideasR.value    : []
  const archivedCount = archivedR.status === "fulfilled" ? archivedR.value : 0
  const activeCount   = activeR.status   === "fulfilled" ? activeR.value   : ideas.length
  const entitlement   = entR.status      === "fulfilled" ? entR.value      : { plan: "free" as const }

  const partialLoad =
    ideasR.status    === "rejected" ||
    archivedR.status === "rejected" ||
    activeR.status   === "rejected" ||
    entR.status      === "rejected"

  if (partialLoad) {
    // Log which sub-queries failed so we can triage from server logs
    // without having to reproduce the user's exact state.
    console.error("[app/ideas] partial-load", {
      ideas:         ideasR.status    === "rejected" ? String(ideasR.reason)    : "ok",
      archivedCount: archivedR.status === "rejected" ? String(archivedR.reason) : "ok",
      activeCount:   activeR.status   === "rejected" ? String(activeR.reason)   : "ok",
      entitlement:   entR.status      === "rejected" ? String(entR.reason)      : "ok",
    })
  }

  // Plan-name + cap with defensive coercion. entitlement.plan could be a
  // non-string in a future schema widening or an uppercased admin grant;
  // clamp to a known lowercased key before the IDEA_LIMIT_BY_PLAN lookup.
  const planName = (
    entitlement && typeof entitlement.plan === "string" ? entitlement.plan : "free"
  ).toLowerCase()
  const ideaCap = IDEA_LIMIT_BY_PLAN[planName] ?? IDEA_LIMIT_BY_PLAN.free
  // Surface the soft warning at ≥85% of cap so the user has runway to
  // archive before they hit the (advisory) ceiling. Above 100%, the
  // language changes from "approaching" to "at limit". When partialLoad
  // is true the cap is meaningless, so we suppress the banner.
  const limitWarning: "approaching" | "at" | null = partialLoad
    ? null
    : activeCount >= ideaCap ? "at"
    : activeCount >= Math.floor(ideaCap * 0.85) ? "approaching"
    : null

  function buildHref(overrides: Partial<{ sort: SortKey; archived: "1" | null }>) {
    const next = new URLSearchParams()
    const s = overrides.sort ?? sort
    // Default sort is "updated" — omit the param when it matches the default
    // so the URL stays clean for the most common case.
    if (s !== "updated") next.set("sort", s)
    const a = overrides.archived === undefined ? (showArchived ? "1" : null) : overrides.archived
    if (a) next.set("archived", a)
    const qs = next.toString()
    return qs ? `/app/ideas?${qs}` : "/app/ideas"
  }

  return (
    <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column", backgroundColor: "var(--bg)" }}>
      {/* 2026-05-31 — premium header pass. Wrapping the PageHeader in a
          scoped class lets us:
            • align title block to flex-start so a 2-line description doesn't
              vertically centre and shove the buttons off-axis;
            • give the buttons their own row on phone widths instead of
              wrapping in the middle of the title block (the "broken" look);
            • tighten padding on phones so the header doesn't dominate the
              fold above the idea list.
          PageHeader itself is shared across many pages so we don't touch it.
          Its layout is inline style, so these overrides need !important —
          without it the phone layout stayed a centred column (2026-10-02). */}
      <div className="iv-ideas-header">
        <PageHeader
          title="Ideas"
          description={
            ideas.length === 0
              ? showArchived ? "No archived ideas" : "Start your first validation"
              : `${ideas.length} idea${ideas.length === 1 ? "" : "s"}${showArchived ? " (including archived)" : ""} in this workspace`
          }
          action={<IdeasHeaderActions />}
        />
        <style>{`
          .iv-ideas-header .page-header-root {
            align-items: flex-start !important;
            padding: 16px 24px !important;
            gap: 16px !important;
          }
          .iv-ideas-header .page-header-root h1 {
            font-size: 22px !important;
            font-weight: 700 !important;
            letter-spacing: -0.01em;
            line-height: 1.15 !important;
          }
          .iv-ideas-header .page-header-root p {
            font-size: 13px !important;
            margin-top: 4px !important;
          }
          /* Buttons sit a hair lower so they vertically align with the
             title baseline rather than floating above the description. */
          .iv-ideas-header .page-header-root > div:last-child {
            padding-top: 2px;
          }
          @media (max-width: 720px) {
            .iv-ideas-header .page-header-root {
              padding: 14px 16px !important;
              gap: 12px !important;
              flex-direction: column !important;
              align-items: stretch !important;
              text-align: left;
            }
            .iv-ideas-header .page-header-root h1 {
              font-size: 19px !important;
            }
            .iv-ideas-header .page-header-root > div:last-child {
              padding-top: 0;
              justify-content: flex-start;
              flex-wrap: wrap;
            }
          }
        `}</style>
      </div>

      <div className="app-page-body iv-ideas-body" style={{ gap: 16, padding: "20px 24px 80px" }}>
        {/* Mobile-responsive — shrink body padding so the grid uses every
            pixel of narrow screens. */}
        <style>{`
          @media (max-width: 720px) {
            .iv-ideas-body { padding: 14px 14px 60px !important; gap: 12px !important; }
          }
          @media (max-width: 480px) {
            .iv-ideas-body { padding: 12px 10px 60px !important; gap: 10px !important; }
          }
        `}</style>

        {/* Live example — demo idea + project, shown to every user. */}
        <DemoExampleStrip />

        {/* Partial-load notice — shown ONLY when one of the bulkheaded
            sub-queries (counts / entitlement / even the ideas read
            itself) failed and we're rendering with safe fallbacks. Quiet
            by design: the grid below still works; this banner is
            meta-information about decorations and prevents the user
            from misreading a stale count as their real state. Refresh
            link gives them a one-tap retry. */}
        {partialLoad && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              background: "rgba(245,158,11,0.08)",
              border: "1px solid rgba(245,158,11,0.30)",
              marginBottom: 12,
              fontSize: 12,
              color: "var(--fg)",
              lineHeight: 1.55,
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
            }}
            role="status"
          >
            <Archive style={{ width: 13, height: 13, color: "#d97706", flexShrink: 0, marginTop: 2 }} />
            <span>
              Some data couldn&apos;t load — counts and plan limits may be
              off. Your ideas are still safe.{" "}
              <Link href="/app/ideas" style={{ color: ACCENT, fontWeight: 600, textDecoration: "none" }}>
                Refresh
              </Link>{" "}
              to retry.
            </span>
          </div>
        )}

        {/* Welcome banner — shown once after onboarding completes. Dismiss
            is implicit (navigate away or refresh without the param). */}
        {showWelcome && (
          <div
            style={{
              padding: "14px 18px",
              borderRadius: 12,
              background: `${ACCENT}10`,
              border: `1px solid ${ACCENT}40`,
              display: "flex",
              alignItems: "flex-start",
              gap: 12,
            }}
            role="status"
          >
            <Sparkles style={{ width: 18, height: 18, color: ACCENT, flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)", margin: "0 0 2px" }}>
                Welcome to PlanMySaaS — let&apos;s validate your first idea.
              </p>
              <p style={{ fontSize: 12.5, color: "var(--muted-fg)", margin: 0, lineHeight: 1.5 }}>
                A full validation runs 30 sections in 30–45 minutes on your AI provider keys. Every finished section is saved as it completes.
              </p>
            </div>
          </div>
        )}

        {/* "Projects come from ideas" banner — shown when /app/projects/new
            redirects here (Stage F). Soft framing; not an error. */}
        {showCreateBanner && (
          <div
            style={{
              padding: "12px 16px",
              borderRadius: 10,
              background: "var(--card)",
              border: "1px solid var(--border)",
              marginBottom: 18,
              fontSize: 12.5,
              color: "var(--muted-fg)",
              lineHeight: 1.55,
            }}
            role="status"
          >
            Projects on PlanMySaaS are created from validated ideas — start by validating an idea, then click <strong style={{ color: "var(--fg)" }}>&ldquo;Build this idea&rdquo;</strong> on the verdict to scaffold the project.
          </div>
        )}

        {/* Idea-cap soft warning — advisory only, never blocks creation here.
            Hard enforcement (if any) lives in POST /api/ideas. */}
        {limitWarning && (
          <div
            style={{
              padding: "12px 16px",
              borderRadius: 10,
              background: limitWarning === "at" ? "rgba(234,88,12,0.08)" : "rgba(245,158,11,0.08)",
              border: `1px solid ${limitWarning === "at" ? "rgba(234,88,12,0.35)" : "rgba(245,158,11,0.35)"}`,
              marginBottom: 18,
              fontSize: 12.5,
              color: "var(--fg)",
              lineHeight: 1.55,
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
            }}
            role="status"
          >
            <Archive style={{ width: 14, height: 14, color: limitWarning === "at" ? "#ea580c" : "#d97706", flexShrink: 0, marginTop: 2 }} />
            <span>
              {limitWarning === "at"
                ? <>You&apos;ve hit your <strong>{planName}</strong> plan&apos;s {ideaCap}-idea soft limit ({activeCount} active). </>
                : <>You&apos;re at <strong>{activeCount} of {ideaCap}</strong> active ideas on the {planName} plan. </>}
              Archive ones you&apos;re done with, or{" "}
              <Link href="/app/billing" style={{ color: ACCENT, fontWeight: 600, textDecoration: "none" }}>
                upgrade your plan
              </Link>{" "}
              to keep validating.
            </span>
          </div>
        )}

        {/* Toolbar — sort + archive toggle. Only visible when populated or
            when archived view is active (otherwise empty state owns the UI).
            2026-05-28: removed the bespoke <h1>Ideas</h1> block above — title
            + actions now live in the <PageHeader /> at the top of the route. */}
        {/* Filter bar — responsive client component.
            Desktop ≥720px: inline premium card with sort tabs + archive
            toggle. Mobile <720px: single SlidersHorizontal icon trigger
            that opens a dropdown with the same controls. */}
        {(ideas.length > 0 || showArchived) && (
          <IdeasFilterBar
            sort={sort}
            isArchived={showArchived}
            archivedCount={archivedCount}
            sortOptions={SORT_OPTIONS.map((opt) => ({
              key: opt.key,
              label: opt.label,
              href: buildHref({ sort: opt.key }),
            }))}
            archiveHref={buildHref({ archived: showArchived ? null : "1" })}
          />
        )}

        {ideas.length === 0 ? (
          <EmptyState showArchived={showArchived} />
        ) : (
          <div
            className="iv-ideas-grid"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
              gap: 14,
            }}
          >
            {ideas.map((idea) => (
              <SafeIdeaCard
                key={idea.id}
                idea={{
                  ...idea,
                  // Pre-normalise the loose Json + freeform-text columns
                  // BEFORE the per-card boundary runs, so the boundary
                  // only catches genuinely new shapes (not the ones we
                  // already know about). intakeAnswers must be a plain
                  // object — array or primitive would crash any code
                  // doing `.targetUser` on it.
                  status: (typeof idea.status === "string" ? idea.status : "draft") as IdeaStatus,
                  verdict: (typeof idea.verdict === "string" ? idea.verdict : null) as Verdict | null,
                  intakeAnswers:
                    idea.intakeAnswers
                    && typeof idea.intakeAnswers === "object"
                    && !Array.isArray(idea.intakeAnswers)
                      ? (idea.intakeAnswers as IntakeAnswers)
                      : ({} as IntakeAnswers),
                }}
              />
            ))}
            {/* Mobile-responsive: shrink min card width on small screens so
                cards don't overflow + force-stack to one column ≤ 480px. */}
            <style>{`
              @media (max-width: 720px) {
                .iv-ideas-grid {
                  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)) !important;
                  gap: 12px !important;
                }
              }
              @media (max-width: 480px) {
                .iv-ideas-grid {
                  grid-template-columns: 1fr !important;
                  gap: 10px !important;
                }
              }
            `}</style>
          </div>
        )}
      </div>
    </div>
  )
}

// Empty state — two CTAs side by side: greenfield + existing-product.
// Spec: 10-UNIFIED-ENTRY-FLOW.md §3.
//
// 2026-05-16 (Stage G.7) — both CTAs are now live. The greenfield path
// (`/app/ideas/new`) uses the existing conversational intake. The
// "Connect existing product" path (`?kind=upgrade`) lands on the same
// IdeaHero with adapted copy + a textarea for the "why v2?" prompt;
// stack-scanning + the kind=upgrade conversational intake fork land in
// Stage G.6.
function EmptyState({ showArchived }: { showArchived: boolean }) {
  if (showArchived) {
    // When the user explicitly toggled into archived view and there's
    // nothing there, show a quieter version — no marketing.
    return (
      <div
        style={{
          padding: "40px 32px",
          borderRadius: 12,
          background: "var(--card)",
          border: "1px dashed var(--border)",
          textAlign: "center",
          fontSize: 13,
          color: "var(--muted-fg)",
        }}
      >
        No archived ideas in this workspace.
      </div>
    )
  }

  return (
    <div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 14,
          marginBottom: 16,
        }}
      >
        {/* CTA 1 — New idea (greenfield) */}
        <Link
          href="/app/ideas/new"
          style={{
            padding: "24px 22px",
            borderRadius: 14,
            background: "var(--card)",
            border: `1.5px solid ${ACCENT}40`,
            textDecoration: "none",
            color: "inherit",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            transition: "border-color 0.15s, transform 0.15s",
            boxShadow: `0 4px 24px -10px rgba(255,122,0,0.3)`,
          }}
        >
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 11,
              background: `${ACCENT}15`,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Plus style={{ width: 20, height: 20, color: ACCENT }} />
          </div>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--fg)", margin: "0 0 4px" }}>
              New idea
            </h3>
            <p style={{ fontSize: 12.5, color: "var(--muted-fg)", margin: 0, lineHeight: 1.5 }}>
              Validate a fresh SaaS concept from scratch. 30–45 minutes — 30 sections, each charged as it runs.
            </p>
          </div>
        </Link>

        {/* CTA 2 — Connect existing product (kind=upgrade) */}
        <Link
          href="/app/ideas/new?kind=upgrade"
          style={{
            padding: "24px 22px",
            borderRadius: 14,
            background: "var(--card)",
            border: "1.5px solid var(--border)",
            textDecoration: "none",
            color: "inherit",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            transition: "border-color 0.15s, transform 0.15s",
            position: "relative",
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 14,
              right: 14,
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              padding: "3px 8px",
              borderRadius: 99,
              background: `${ACCENT}15`,
              color: ACCENT,
            }}
          >
            New
          </div>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 11,
              background: "var(--muted)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <GitBranch style={{ width: 20, height: 20, color: "var(--fg)" }} />
          </div>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--fg)", margin: "0 0 4px" }}>
              Connect existing product
            </h3>
            <p style={{ fontSize: 12.5, color: "var(--muted-fg)", margin: 0, lineHeight: 1.5 }}>
              Plan a v2/v3 of something you&apos;ve already built. 15–25 minutes — 5 upgrade sections, each charged as it runs.
            </p>
          </div>
        </Link>
      </div>

      <p
        style={{
          fontSize: 12.5,
          color: "var(--muted-fg)",
          textAlign: "center",
          maxWidth: 540,
          margin: "0 auto",
          lineHeight: 1.55,
        }}
      >
        Every Project is built on a validation report — so your blueprint, features,
        architecture, and pricing all read real findings. No skip path.
      </p>
    </div>
  )
}

// 2026-06-15 — per-card render isolation.
//
// The ideas grid has crashed the whole route TWICE in the last 4 weeks
// (2026-06-10 verdict-map widening; 2026-06-14 intakeAnswers Json
// guards). Each time, a SINGLE bad-shape row took down N healthy rows
// because Server Components have no per-component error boundary, and
// the route's only boundary is the parent /app/error.tsx. This wrapper
// is the architectural fix: render each card inside a try/catch, fall
// back to a muted placeholder with a deep-link so the founder can still
// navigate to the bad idea and archive/repair it.
//
// The wrapper executes IdeaCard inside a try; if it throws, we log to
// the server console (so it's still observable via runtime logs) and
// render a small "Render error" placeholder with the idea's id link.
// The link is the escape hatch — even if the card grid is broken, the
// founder can open the idea individually and triage it.
type IdeaCardData = {
  id: string
  kind: string
  title: string | null
  rawInput: string
  intakeAnswers: IntakeAnswers
  status: IdeaStatus
  verdict: Verdict | null
  verdictScore: number | null
  verdictBlurb: string | null
  promotedAt: Date | null
  projectId: string | null
  createdAt: Date
  updatedAt: Date
  archivedAt: Date | null
}

function SafeIdeaCard({ idea }: { idea: IdeaCardData }) {
  try {
    // CALL IdeaCard as a function (not JSX) so its body executes
    // synchronously inside this try block. Using `<IdeaCard … />`
    // would only create an element node — IdeaCard's body would run
    // later during React's reconciliation, OUTSIDE this try/catch,
    // so render errors would propagate to error.tsx instead of
    // landing here. The function-call pattern is the documented
    // workaround for per-component error isolation in Server
    // Components, which have no Error Boundary primitive of their
    // own.
    return IdeaCard({ idea })
  } catch (e) {
    // Surface the failing idea id + message in server logs so the
    // founder can grep for it in Coolify without page-level digests.
    console.error("[app/ideas] IdeaCard render failed", {
      ideaId:  idea?.id,
      message: e instanceof Error ? e.message : String(e),
      stack:   e instanceof Error ? e.stack?.slice(0, 2000) : undefined,
    })
    // …and into /admin/errors, with the id of the row that did it. Console
    // only lives in Coolify's log buffer, which is no help a day later — and
    // this route has twice reported a client-side React #419 ("the server
    // could not finish this Suspense boundary") with no server-side record to
    // explain it. Fire-and-forget: reportError never throws, and a render must
    // not wait on a write to the error table.
    void reportError({
      level: "error",
      kind:  "server",
      error: e,
      route: "/app/ideas",
      meta:  { ideaId: idea?.id, surface: "IdeaCard" },
    })
    const fallbackTitle =
      typeof idea?.title === "string" && idea.title.trim()
        ? idea.title
        : typeof idea?.rawInput === "string" && idea.rawInput.trim()
          ? idea.rawInput
          : "Untitled idea"
    return (
      <Link
        href={`/app/ideas/${idea?.id ?? ""}`}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 10,
          padding: "20px 22px 16px",
          borderRadius: 12,
          background: "var(--card)",
          border: "1px dashed rgba(220,38,38,0.35)",
          textDecoration: "none",
          color: "inherit",
          minHeight: 196,
          opacity: 0.85,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div
            style={{
              width: 24, height: 24, borderRadius: 6,
              background: "rgba(220,38,38,0.12)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "#b91c1c", fontWeight: 700, fontSize: 13,
            }}
          >
            !
          </div>
          <span
            style={{
              fontSize: 10, fontWeight: 700, letterSpacing: "0.04em",
              textTransform: "uppercase", color: "#b91c1c",
            }}
          >
            Render error
          </span>
        </div>
        <p
          style={{
            fontSize: 14, fontWeight: 600, color: "var(--fg)",
            margin: 0, lineHeight: 1.4,
            display: "-webkit-box",
            WebkitBoxOrient: "vertical",
            WebkitLineClamp: 2,
            overflow: "hidden",
          } as React.CSSProperties}
        >
          {fallbackTitle}
        </p>
        <p
          style={{
            fontSize: 12, color: "var(--muted-fg)",
            margin: 0, lineHeight: 1.55,
          }}
        >
          This idea couldn&apos;t be rendered in the list. Open to view or archive it.
        </p>
      </Link>
    )
  }
}

function IdeaCard({
  idea,
}: {
  idea: IdeaCardData
}) {
  // 2026-06-15 — defense-in-depth precomputed values used everywhere
  // below. Each one coerces a raw column to a known-good shape BEFORE
  // it's read by JSX or string methods. Schema NOT NULL constraints
  // protect today; these guards protect against future raw-SQL
  // backfills, JSON-stringified cache wrappers, decimal columns, and
  // enum widenings that don't update this render. Cost: nil.
  const isUpgrade = idea.kind === "upgrade"
  const statusStr = typeof idea.status === "string" ? idea.status : "draft"
  // Title fallback: title -> rawInput -> "Untitled idea". Empty strings
  // count as "missing" too (the v3 orchestrator can write "" on a partial
  // run, which would otherwise leave the heading blank AND silently
  // disable the rename modal's Save button — the trimmed-diff guard
  // `newName.trim() === ideaTitle` is true forever when both are "").
  const titleStr =
    typeof idea.title === "string" && idea.title.trim()
      ? idea.title
      : typeof idea.rawInput === "string" && idea.rawInput.trim()
        ? idea.rawInput
        : "Untitled idea"
  // Verdict score: clamp to [0, 100] and require a finite number. Guards
  // against a future Decimal column (would render as an object → React
  // throws), a string-number from a raw SQL backfill, or NaN.
  const scoreNum =
    typeof idea.verdictScore === "number" && Number.isFinite(idea.verdictScore)
      ? Math.min(100, Math.max(0, idea.verdictScore))
      : null
  const badge = (() => {
    if (idea.archivedAt) {
      return { kind: "icon" as const, Icon: Archive, color: "var(--muted-fg)", text: "Archived" }
    }
    if (statusStr === "abandoned") {
      return { kind: "icon" as const, Icon: Archive, color: "var(--muted-fg)", text: "Abandoned" }
    }
    if (statusStr === "promoted") {
      return { kind: "icon" as const, Icon: Rocket, color: "#16a34a", text: "Promoted to project" }
    }
    if (statusStr === "quick_done" || statusStr === "full_done" || statusStr === "upgrade_done") {
      if (idea.verdict) {
        const v = verdictVisual(idea.verdict)
        return { kind: "glyph" as const, glyph: v.icon, color: v.color, text: v.label }
      }
      return { kind: "icon" as const, Icon: CheckCircle2, color: "#16a34a", text: "Report ready" }
    }
    if (statusStr === "quick_running" || statusStr === "full_running" || statusStr === "upgrade_running") {
      return { kind: "icon" as const, Icon: Loader2, color: ACCENT, text: "Generating…", spinning: true }
    }
    if (statusStr === "intake_complete") {
      return { kind: "icon" as const, Icon: Lightbulb, color: ACCENT, text: "Ready to validate" }
    }
    return { kind: "icon" as const, Icon: Clock, color: "var(--muted-fg)", text: "Draft" }
  })()

  // 2026-06-14 — second SSR crash on this surface (digest 773627647, first
  // seen 2026-05-24 — separate from the verdict-map fix on 2026-06-10).
  // `Idea.intakeAnswers` is a Prisma Json column with no row-level shape
  // guarantee, so an older row can have a field as an object/array/number
  // even though the TS typecast above (`as IntakeAnswers`) says string.
  // If a non-string slips into ctxBits it ends up as a direct React child
  // ("Objects are not valid as a React child") and the entire /app/ideas
  // server render throws. Type-guard every field at the boundary.
  const ctxBits: string[] = []
  const ans = idea.intakeAnswers as Record<string, unknown> | null | undefined
  const tu = (ans && typeof ans.targetUser === "object" && ans.targetUser !== null)
    ? (ans.targetUser as Record<string, unknown>)
    : null
  if (tu && typeof tu.type === "string"     && tu.type.trim())     ctxBits.push(tu.type)
  if (tu && typeof tu.industry === "string" && tu.industry.trim()) ctxBits.push(tu.industry)
  const geo       = ans && typeof ans.geography === "string"       ? ans.geography       : null
  const geoCustom = ans && typeof ans.geographyCustom === "string" ? ans.geographyCustom : null
  if (geo && geo !== "global") {
    ctxBits.push(geo === "custom" ? (geoCustom ?? "custom") : geo)
  }

  // Icon for the top-left tile. Mirrors the project-card visual rhythm:
  // 36×36 rounded square with --muted bg, a secondary-fg icon. Upgrade
  // ideas get the GitBranch glyph tinted brand-orange so the category
  // reads at a glance without an extra "Upgrade" pill.
  const TileIcon = isUpgrade ? GitBranch : Lightbulb

  // Verdict-tinted accent — a thin colored stripe along the top edge of the
  // card. Drives at-a-glance scanning: green stripe = build, orange = pivot,
  // dark-orange = reconsider, red = don't build. Falls back to brand on
  // pre-verdict states so the row still feels alive.
  const accentColor = idea.verdict
    ? verdictVisual(idea.verdict).color
    : badge.color.startsWith("#") ? badge.color : ACCENT

  // What goes in the BODY slot — picked so every card has meaningful content
  // (the old version showed an empty white gap when there was no verdict
  // blurb AND no context chips). Context chips now live in the chip row under
  // the title, so the body is the verdict blurb or a state hint.
  const bodyContent = (() => {
    if (idea.verdictBlurb) {
      return { kind: "blurb" as const, text: idea.verdictBlurb }
    }
    // No verdict + no chips → state-aware hint so the card never looks blank.
    if (statusStr === "quick_running" || statusStr === "full_running" || statusStr === "upgrade_running") {
      return { kind: "hint" as const, text: "Sections rendering live. Open to follow along." }
    }
    if (statusStr === "intake_complete") {
      return { kind: "hint" as const, text: "Intake done. Open to start validation — 30 sections, charges as they run." }
    }
    if (statusStr === "promoted") {
      return { kind: "hint" as const, text: "Validated and built into a project. Open to view the report." }
    }
    if (idea.archivedAt || statusStr === "abandoned") {
      return { kind: "hint" as const, text: "Archived. Open to review or restore." }
    }
    return { kind: "hint" as const, text: "Draft idea — add a few intake details to begin validation." }
  })()

  return (
    <Link
      href={`/app/ideas/${idea.id}`}
      className="card-hover"
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        gap: 12,
        padding: "20px 22px 16px",
        borderRadius: 12,
        background: "var(--card)",
        border: "1px solid var(--border)",
        boxShadow: "var(--shadow-xs)",
        textDecoration: "none",
        color: "inherit",
        opacity: idea.archivedAt ? 0.65 : 1,
        minHeight: 196,
        overflow: "hidden",
      }}
    >
      {/* Top accent stripe — thin verdict-colored line. */}
      <span
        aria-hidden
        style={{
          position: "absolute",
          top: 0, left: 0, right: 0,
          height: 3,
          background: accentColor,
          opacity: idea.verdict || statusStr.endsWith("_running") ? 1 : 0.35,
        }}
      />

      {/* Headline row — icon tile, the title, the 3-dot menu. The title gets
          the whole row: status and tags sit on their own line below it, so on
          a phone the name is no longer squeezed beside a pill (2026-10-02). */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <div
          style={{
            width: 36, height: 36, borderRadius: 10,
            backgroundColor: "var(--muted)",
            border: "1px solid var(--border)",
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <TileIcon style={{ width: 16, height: 16, color: isUpgrade ? ACCENT : "var(--fg-secondary)" }} />
        </div>
        <p
          style={{
            flex: 1, minWidth: 0,
            fontSize: 14.5, fontWeight: 600, color: "var(--fg)",
            lineHeight: 1.4, margin: 0, paddingTop: 1,
            display: "-webkit-box",
            WebkitBoxOrient: "vertical",
            WebkitLineClamp: 2,
            overflow: "hidden",
            overflowWrap: "anywhere",
          } as React.CSSProperties}
          title={typeof idea.rawInput === "string" ? idea.rawInput : titleStr}
        >
          {titleStr}
        </p>

        {/* Three-dot menu — mirrors ProjectCardMenu treatment. It stops click
            propagation so the parent <Link> doesn't navigate when the menu is
            being used. */}
        <div style={{ flexShrink: 0, marginTop: 2 }}>
          <IdeaCardMenu
            ideaId={idea.id}
            ideaTitle={titleStr}
            isArchived={!!idea.archivedAt || statusStr === "abandoned"}
            // Share, Export and Re-validate only appear once there is a report
            // to act on — an option that fails because the thing does not exist
            // yet is worse than one that is not offered.
            hasReport={
              statusStr === "quick_done"
              || statusStr === "full_done"
              || statusStr === "upgrade_done"
              || statusStr === "promoted"
            }
            kind={isUpgrade ? "upgrade" : "new"}
            canEditContext={
              // Allowed only when the idea is done, promoted, or just-intake —
              // never during a running pipeline (server PATCH refuses with 409).
              statusStr === "intake_complete"
              || statusStr === "quick_done"
              || statusStr === "full_done"
              || statusStr === "upgrade_done"
              || statusStr === "promoted"
            }
            contextInitial={(() => {
              // Same Json-column defensive normalisation as ctxBits above —
              // anything not a string at runtime collapses to "" so React
              // never gets handed an object as the value of an <input>.
              const a = idea.intakeAnswers as Record<string, unknown> | null | undefined
              const str = (v: unknown) => typeof v === "string" ? v : ""
              const scan = a && typeof a.scanContext === "object" && a.scanContext !== null
                ? (a.scanContext as Record<string, unknown>)
                : null
              const tu = a && typeof a.targetUser === "object" && a.targetUser !== null
                ? (a.targetUser as Record<string, unknown>)
                : null
              return {
                rawInput:            str(idea.rawInput),
                upgradeGoal:         str(a?.upgradeGoal),
                scanContextRepo:     str(scan?.repo),
                geography:           str(a?.geography),
                founderAdvantage:    str(a?.founderAdvantage),
                targetUserType:      str(tu?.type),
                targetUserRole:      str(tu?.role),
                targetUserIndustry:  str(tu?.industry),
                budget:              str(a?.budget),
                timeline:            str(a?.timeline),
                competitorWatch:     str(a?.competitorWatch),
              }
            })()}
          />
        </div>
      </div>

      {/* Chip row — verdict/state (with score), Upgrade, then context tags. */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <span
          style={{
            display: "inline-flex", alignItems: "center", gap: 4,
            padding: "3px 8px", borderRadius: 99,
            background: badge.color.startsWith("#") ? badge.color + "15" : "var(--muted)",
            color: badge.color,
            fontSize: 10, fontWeight: 700,
            letterSpacing: "0.04em", textTransform: "uppercase",
            whiteSpace: "nowrap",
            border: badge.color.startsWith("#") ? `1px solid ${badge.color}33` : "1px solid var(--border)",
          }}
        >
          {badge.kind === "glyph" ? (
            <span style={{ fontWeight: 800, fontSize: 10, lineHeight: 1 }}>
              {badge.glyph}
            </span>
          ) : (
            <badge.Icon
              style={{
                width: 10, height: 10,
                ...(badge.spinning
                  ? { animation: "spin 1s linear infinite" } as React.CSSProperties
                  : {}),
              }}
            />
          )}
          {badge.text}
          {idea.verdict && scoreNum !== null && (
            <span style={{ marginLeft: 3, fontWeight: 800 }}>{scoreNum}</span>
          )}
        </span>
        {isUpgrade && (
          <span
            style={{
              display: "inline-flex", alignItems: "center",
              padding: "3px 8px", borderRadius: 99,
              background: `${ACCENT}15`, color: ACCENT,
              border: `1px solid ${ACCENT}33`,
              fontSize: 10, fontWeight: 700,
              letterSpacing: "0.04em", textTransform: "uppercase",
              whiteSpace: "nowrap",
            }}
            title="This idea is a v2/v3 plan of an existing product"
          >
            Upgrade
          </span>
        )}
        {ctxBits.slice(0, 3).map((b, i) => (
          <span
            key={i}
            style={{
              padding: "3px 8px",
              background: "var(--muted)",
              color: "var(--muted-fg)",
              border: "1px solid var(--border)",
              borderRadius: 99,
              fontSize: 10.5,
              fontWeight: 500,
              maxWidth: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {b}
          </span>
        ))}
      </div>

      {/* Body — verdict blurb, or a state hint (always meaningful) */}
      <div style={{ flex: 1 }}>
        {bodyContent.kind === "blurb" ? (
          <p
            style={{
              fontSize: 12.5, color: "var(--muted-fg)",
              lineHeight: 1.55, margin: 0,
              display: "-webkit-box",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: 3,
              overflow: "hidden",
            } as React.CSSProperties}
          >
            {bodyContent.text}
          </p>
        ) : (
          <p
            style={{
              fontSize: 12.5,
              color: "var(--muted-fg)",
              lineHeight: 1.55,
              margin: 0,
              fontStyle: "italic",
              opacity: 0.85,
            }}
          >
            {bodyContent.text}
          </p>
        )}
      </div>

      {/* Score-strength bar — only for ideas with a numeric verdict score */}
      {idea.verdict && scoreNum !== null && (
        <div
          style={{
            display: "flex", alignItems: "center", gap: 8,
            fontSize: 10, color: "var(--muted-fg)",
          }}
        >
          <span style={{ flexShrink: 0, fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--muted-fg)" }}>
            Score
          </span>
          <div
            style={{
              flex: 1,
              height: 4,
              borderRadius: 99,
              background: "var(--muted)",
              overflow: "hidden",
            }}
            aria-hidden
          >
            <div
              style={{
                width: `${scoreNum ?? 0}%`,
                height: "100%",
                background: verdictVisual(idea.verdict).color,
                transition: "width 0.4s ease",
              }}
            />
          </div>
          <span style={{ flexShrink: 0, fontWeight: 700, color: verdictVisual(idea.verdict).color, fontVariantNumeric: "tabular-nums" }}>
            {scoreNum}
          </span>
        </div>
      )}

      {/* Footer — last activity + promotion / archive note */}
      <div
        style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: 8, fontSize: 10.5, color: "var(--muted-fg)",
          paddingTop: 4,
          borderTop: "1px solid var(--border)",
          marginTop: 2,
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Clock style={{ width: 10, height: 10 }} />
          Updated {timeAgo(idea.updatedAt)}
        </span>
        {idea.projectId && idea.promotedAt && (
          <span style={{ color: "#16a34a", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}>
            <Rocket style={{ width: 10, height: 10 }} />
            Promoted {timeAgo(idea.promotedAt)}
          </span>
        )}
        {idea.archivedAt && !idea.projectId && (
          <span>archived {timeAgo(idea.archivedAt)}</span>
        )}
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </Link>
  )
}

// 2026-06-15 — accept Date | string | number | null | undefined. Prisma
// always deserialises DateTime columns to Date today, but a cache
// wrapper that JSON-stringifies a row would hand us an ISO string, and
// a raw-SQL bypass could leave a row with a NULL timestamp. Render "—"
// for both rather than letting d.getTime() throw and cascade the whole
// grid into the route error boundary.
function timeAgo(d: Date | string | number | null | undefined): string {
  if (d == null) return "—"
  const t = d instanceof Date ? d : new Date(d as string | number)
  const ms = t.getTime()
  if (!Number.isFinite(ms)) return "—"
  const diff = (Date.now() - ms) / 1000
  if (diff < 60)     return "just now"
  if (diff < 3600)   return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400)  return `${Math.floor(diff / 3600)}h ago`
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`
  return t.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}
