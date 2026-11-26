/**
 * GET /api/ideas/brand-availability?name=<brand>
 * ───────────────────────────────────────────────────────────────────────────
 * Sprint 4 external-checks endpoint. Wraps the RDAP + social handle
 * helpers so the UI can verify a brand name against domains + socials in
 * one round-trip.
 *
 * Auth: requires session — these are not free for unauthenticated callers
 * (would let crawlers DOS rate-limited RDAP servers via us).
 * Per-user rate limit: 12 / minute.
 *
 * Caller payload contract:
 *   ?name=Acme            → checks acme.com/.ai/.io/.app/.dev/.co + socials
 *   ?name=Acme&tlds=com,ai,io → restrict TLDs
 */

import { NextRequest, NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { rateLimit } from "@/lib/security"
import { checkDomains } from "@/lib/idea-validation/external-checks/rdap"
import { checkHandles } from "@/lib/idea-validation/external-checks/social-handles"

export const runtime = "nodejs"
export const maxDuration = 30

const DEFAULT_TLDS = ["com", "ai", "io", "app", "dev", "co"]

export async function GET(req: NextRequest) {
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const rl = await rateLimit(`brand-availability:${payload.sub}`, { limit: 12, windowMs: 60_000 })
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many checks — wait a minute." }, { status: 429 })
  }

  const url = new URL(req.url)
  const name = url.searchParams.get("name")?.trim()
  if (!name || name.length < 2 || name.length > 40) {
    return NextResponse.json({ error: "name must be 2-40 chars" }, { status: 400 })
  }

  const tldsParam = url.searchParams.get("tlds")?.trim()
  const tlds = tldsParam
    ? tldsParam.split(",").map((s) => s.trim().toLowerCase()).filter((s) => /^[a-z]{2,8}$/.test(s)).slice(0, 8)
    : DEFAULT_TLDS

  // Run domain + handle checks in parallel — they're independent.
  const [domains, handles] = await Promise.all([
    checkDomains(name, tlds),
    checkHandles(name),
  ])

  return NextResponse.json({
    name,
    domains,
    handles,
    note: "Domain checks via RDAP (IETF standard). Social handles via direct profile URL HEAD checks. LinkedIn is auth-walled — surfaces as 'unknown' with verifyAction.",
  })
}
