import { NextRequest, NextResponse } from "next/server"
import { DETAILS_BY_SLUG } from "@/data/category-stats"
import { buildPrefill } from "@/data/idea-enrich"
import type { ListItem } from "@/types/content"

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("slug")
  const cat = req.nextUrl.searchParams.get("cat") || ""

  if (!slug) {
    return NextResponse.json({ error: "Missing slug" }, { status: 400 })
  }

  let idea: ListItem | undefined
  let matchedDirSlug = cat

  // 1) Try provided directory first
  if (cat && DETAILS_BY_SLUG[cat]) {
    idea = DETAILS_BY_SLUG[cat].find(i => i.slug === slug)
  }

  // 2) Fallback — scan every directory
  if (!idea) {
    for (const [dirSlug, items] of Object.entries(DETAILS_BY_SLUG)) {
      const found = items.find(i => i.slug === slug)
      if (found) {
        idea = found
        matchedDirSlug = dirSlug
        break
      }
    }
  }

  if (!idea) {
    return NextResponse.json({ error: "Idea not found" }, { status: 404 })
  }

  const prefill = buildPrefill(idea, matchedDirSlug || "")
  return NextResponse.json(prefill)
}
