/**
 * /app/ideas/new — dedicated landing for the IdeaHero
 * ───────────────────────────────────────────────────────────────────────────
 * The ONE entry point for "validate a new idea" / "plan a v2" from anywhere
 * in the app. Keeps the validation funnel a single canonical URL with a
 * query-param kind switch:
 *
 *   /app/ideas/new                 → greenfield (kind="new", default)
 *   /app/ideas/new?kind=upgrade    → existing-product v2 (kind="upgrade")
 *
 * The IdeaHero adapts its copy + placeholder by kind; the POST it makes to
 * /api/ideas carries the same kind, so the Idea row is created with the
 * correct discriminator. The conversational intake step (Stage G.6) reads
 * the same kind to fork its question set.
 */

import { Metadata } from "next"
import { redirect } from "next/navigation"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { IdeaHero } from "@/components/idea-validation/idea-hero"

export const metadata: Metadata = { title: "Validate a new idea · PlanMySaaS" }
export const dynamic = "force-dynamic"

function parseKind(raw: string | string[] | undefined): "new" | "upgrade" {
  const v = Array.isArray(raw) ? raw[0] : raw
  return v === "upgrade" ? "upgrade" : "new"
}

export default async function NewIdeaPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>
}) {
  const params = await searchParams
  const kind = parseKind(params.kind)

  const payload = await getSessionPayload()
  if (!payload?.sub) {
    redirect(
      kind === "upgrade"
        ? "/login?redirect_url=/app/ideas/new%3Fkind%3Dupgrade"
        : "/login?redirect_url=/app/ideas/new",
    )
  }

  const workspaceId = await getActiveWorkspaceId()

  return (
    // app-page-body owns scroll — parent app shell is overflow:hidden.
    <div className="app-page-body" style={{ height: "100%" }}>
    <div
      style={{
        maxWidth: 760,
        margin: "0 auto",
        padding: "32px 20px 80px",
        width: "100%",
      }}
    >
      <Link
        href="/app/ideas"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          fontSize: 12,
          color: "var(--muted-fg)",
          textDecoration: "none",
          marginBottom: 18,
        }}
      >
        <ArrowLeft style={{ width: 13, height: 13 }} />
        Back to Ideas
      </Link>
      <IdeaHero skipHref="/app/ideas" kind={kind} workspaceId={workspaceId} />
    </div>
    </div>
  )
}
