/**
 * POST /api/ideas/[id]/brief-extract
 * ───────────────────────────────────────────────────────────────────────────
 * Reads the founder's own idea text for the decisions it already states —
 * features, integrations, market, languages, sign-in, rules, goal — so
 * Project setup (/app/ideas/[id]/build) starts from their words
 * (lib/project-brief/extract.ts). Extraction only; nothing is invented.
 *
 * Not charged: it is part of turning a paid validation into a project and
 * costs a fraction of a cent. Cached per idea text so reopening the page does
 * not pay again; rate-limited per user.
 */

import { NextResponse } from "next/server"
import { createHash } from "node:crypto"
import { getSessionPayload } from "@/lib/jwt"
import { startRun } from "@/lib/ai/usage-context"
import { billRunQuietly } from "@/lib/credits/ledger"
import { db } from "@/lib/db"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { rateLimit } from "@/lib/security"
import { extractBriefFromIdea } from "@/lib/project-brief/extract"
import type { ExtractedBrief } from "@/lib/project-brief/form"
import { balanceGateOr402 } from "@/lib/credits/http"

export const runtime = "nodejs"
export const maxDuration = 90

const CACHE_MS = 6 * 3600_000
const cache = new Map<string, { at: number; value: ExtractedBrief }>()

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: ideaId } = await params
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const rl = await rateLimit(`ideas:brief-extract:${payload.sub}`, { limit: 10, windowMs: 60_000 })
  if (!rl.allowed) return NextResponse.json({ error: "Too many requests — wait a minute and retry." }, { status: 429 })

  const workspaceId = await getActiveWorkspaceId()
  if (!workspaceId) return NextResponse.json({ error: "No active workspace selected" }, { status: 400 })

  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { workspaceId: true, rawInput: true, title: true } })
  if (!idea || idea.workspaceId !== workspaceId) return NextResponse.json({ error: "Idea not found" }, { status: 404 })

  const key = `${ideaId}:${createHash("sha256").update(idea.rawInput ?? "").digest("hex").slice(0, 16)}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return NextResponse.json({ extracted: hit.value, cached: true })

  // Metered credits: no balance, no AI work (a no-op on fixed credits).
  const outOfCredits = await balanceGateOr402(workspaceId)
  if (outOfCredits) return outOfCredits
  startRun({ action: "idea.brief-extract", workspaceId, userId: payload.sub, ideaId })

  try {
    const extracted = await extractBriefFromIdea({ rawInput: idea.rawInput ?? "", title: idea.title })
    if (cache.size > 300) cache.delete(cache.keys().next().value as string)
    cache.set(key, { at: Date.now(), value: extracted })
    // Metered credits: bill the reading (a no-op on fixed credits).
    await billRunQuietly({ workspaceId, action: "idea.brief-extract", userId: payload.sub })
    return NextResponse.json({ extracted })
  } catch (err) {
    console.warn("[brief-extract] failed:", (err as Error)?.message)
    // The form still works from the validation defaults; say so rather than 500.
    return NextResponse.json({ extracted: null, error: "Could not read the idea text right now." }, { status: 200 })
  }
}
