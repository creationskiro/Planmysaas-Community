/**
 * /r/[token] — public read-only validation report (Sprint 6.5)
 * ───────────────────────────────────────────────────────────────────────────
 * Server page. Loads the Idea by share token, verifies sharing is enabled,
 * checks the password gate (if a password is set), and renders the report
 * inline using the same section-view registry as the project's Validation
 * tab.
 *
 * SEO posture: noindex by default (founders share with specific people,
 * not search). Can be promoted to indexable later if we add an explicit
 * "make public" toggle separate from sharing.
 */

import { notFound } from "next/navigation"
import { Metadata } from "next"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { cookieName, verifyTokenCookie } from "./route-helpers"
import { PublicReportView } from "./public-view"
import { PasswordGate } from "./password-gate"

export const metadata: Metadata = {
  title: "Validation report · Plan My SaaS",
  robots: { index: false, follow: false },
}

export const dynamic = "force-dynamic"

export default async function PublicSharePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  if (!token || token.length < 16 || token.length > 64) notFound()

  const idea = await db.idea.findUnique({
    where:  { shareToken: token },
    select: {
      id:                true,
      shareEnabled:      true,
      sharePasswordHash: true,
      rawInput:          true,
      verdict:           true,
      verdictScore:      true,
      verdictBlurb:      true,
      roastText:         true,
      createdAt:         true,
      sections: {
        where:   { status: "complete" },
        orderBy: [{ phase: "asc" }, { sectionKey: "asc" }],
        select: {
          sectionKey:   true,
          phase:        true,
          tier:         true,
          status:       true,
          content:      true,
          qualityScore: true,
        },
      },
    },
  })

  // Treat token-not-found and disabled-share identically. Don't leak
  // the existence of the Idea to a probing visitor.
  if (!idea || !idea.shareEnabled) notFound()

  // Password gate — if hash is set and the visitor's cookie isn't valid,
  // show the password form. Otherwise fall through to the report.
  if (idea.sharePasswordHash) {
    const cookieStore = await cookies()
    const c = cookieStore.get(cookieName(token))?.value
    if (!verifyTokenCookie(token, c)) {
      return <PasswordGate token={token} />
    }
  }

  // Fire-and-forget view counter. Best-effort — don't block render.
  db.idea.update({ where: { id: idea.id }, data: { shareViews: { increment: 1 } } })
    .catch(() => {})

  return (
    <PublicReportView
      idea={{
        rawInput:     idea.rawInput,
        verdict:      idea.verdict,
        verdictScore: idea.verdictScore,
        verdictBlurb: idea.verdictBlurb,
        roastText:    idea.roastText,
        createdAt:    idea.createdAt.toISOString(),
        sections: idea.sections.map((s) => ({
          sectionKey:   s.sectionKey,
          phase:        s.phase,
          tier:         s.tier,
          status:       s.status,
          content:      s.content,
          qualityScore: s.qualityScore,
        })),
      }}
    />
  )
}
