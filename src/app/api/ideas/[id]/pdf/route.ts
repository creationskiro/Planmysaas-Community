/**
 * GET /api/ideas/[id]/pdf
 * ───────────────────────────────────────────────────────────────────────────
 * Sprint 6.4 — download the validation report as a polished PDF.
 *
 * Auth: requires the caller to be authenticated AND own the workspace
 * the Idea belongs to. (Public-share PDF download can be added later as
 * a separate /r/[token]/pdf route — kept off the share endpoint for now
 * to avoid PDF-bot scraping shared links.)
 *
 * Cost note: each PDF render spins up a Chromium process — ~15-25s and
 * a meaningful Vercel function invocation. We rate-limit per user so
 * a hot button-mash doesn't blow the budget.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { rateLimit } from "@/lib/security"
import { buildIdeaPdfHtml } from "@/lib/idea-validation/pdf-html"

export const runtime = "nodejs"
export const maxDuration = 60      // enough for cold-start chromium + pdf render

const SECTION_LABEL: Record<string, string> = {
  "problem-validation":      "Problem validation",
  "tam-sam-som":             "Market sizing (TAM / SAM / SOM)",
  "competitive-landscape":   "Competitive landscape",
  "legal-regulatory":        "Legal & regulatory",
  "quick-verdict":           "Verdict",
  "roast":                   "Honest roast",
  "executive-summary":       "Executive summary",
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const rl = await rateLimit(`ideas:pdf:${payload.sub}`, { limit: 8, windowMs: 60_000 })
  if (!rl.allowed) return NextResponse.json({ error: "Too many PDF requests — wait a minute." }, { status: 429 })

  const activeWorkspaceId = await getActiveWorkspaceId()
  if (!activeWorkspaceId) return NextResponse.json({ error: "No active workspace" }, { status: 400 })

  const idea = await db.idea.findUnique({
    where:  { id },
    select: {
      id:           true,
      workspaceId:  true,
      rawInput:     true,
      verdict:      true,
      verdictScore: true,
      verdictBlurb: true,
      roastText:    true,
      sections: {
        where:   { status: "complete" },
        orderBy: [{ phase: "asc" }, { sectionKey: "asc" }],
        select:  { sectionKey: true, phase: true, content: true },
      },
    },
  })
  if (!idea) return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  if (idea.workspaceId !== activeWorkspaceId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  // PDF generates with whatever sections are complete — even 0 (cover only).
  // No blocking error; partial reports are valid.

  // Derive a short title from the rawInput (first ~6 words, title-cased).
  const ideaTitle = (() => {
    const cleaned = idea.rawInput.trim().replace(/\s+/g, " ")
    const words = cleaned.split(" ").slice(0, 7)
    let s = words.join(" ").replace(/[.,;!?]+$/, "")
    if (s.length > 70) s = s.slice(0, 67) + "…"
    return s.charAt(0).toUpperCase() + s.slice(1)
  })()

  // Return a self-contained, print-ready HTML document. The client opens it in
  // a new tab; a script inside measures the rendered height, sets the print
  // @page size to match exactly, and opens the print dialog → ONE continuous
  // page (Save as PDF). Rendered by the browser's own print engine, so it can
  // NEVER fail on the container's Chromium (the prod 500 was a crashpad launch
  // crash: "chrome_crashpad_handler: --database is required"). No puppeteer.
  const html = buildIdeaPdfHtml({
    ideaTitle,
    rawInput:     idea.rawInput,
    verdict:      idea.verdict,
    verdictScore: idea.verdictScore,
    verdictBlurb: idea.verdictBlurb,
    roastText:    idea.roastText,
    generatedAt:  new Date(),
    sections: idea.sections.map((s) => ({
      sectionKey: s.sectionKey,
      label:      SECTION_LABEL[s.sectionKey] ?? s.sectionKey,
      phase:      s.phase,
      content:    s.content,
    })),
  })

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type":  "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  })
}
