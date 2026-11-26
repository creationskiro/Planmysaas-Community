import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { rateLimit, getClientIP } from "@/lib/security"

// GET /api/ideas/votes?dirSlug=real-estate-saas-ideas
// Returns: { counts: { "slug": 12, ... }, votedSlugs: ["slug1", ...] }
export async function GET(req: NextRequest) {
  try {
    const dirSlug = req.nextUrl.searchParams.get("dirSlug")
    if (!dirSlug) {
      return NextResponse.json({ error: "dirSlug required" }, { status: 400 })
    }

    const voterId = req.cookies.get("pms_voter_id")?.value || ""

    // Get all vote counts for this directory
    const voteCounts = await db.ideaVote.groupBy({
      by: ["ideaSlug"],
      where: { dirSlug },
      _count: { ideaSlug: true },
    })

    const counts: Record<string, number> = {}
    for (const v of voteCounts) {
      counts[v.ideaSlug] = v._count.ideaSlug
    }

    // Get which ideas this voter already voted for
    let votedSlugs: string[] = []
    if (voterId) {
      const myVotes = await db.ideaVote.findMany({
        where: { dirSlug, voterId },
        select: { ideaSlug: true },
      })
      votedSlugs = myVotes.map(v => v.ideaSlug)
    }

    return NextResponse.json({ counts, votedSlugs })
  } catch {
    return NextResponse.json({ counts: {}, votedSlugs: [] })
  }
}

// POST /api/ideas/votes
// Body: { dirSlug, ideaSlug }
export async function POST(req: NextRequest) {
  try {
    // security audit 2026-10-14: public write endpoint — throttle and constrain slugs.
    const rl = await rateLimit(`ideavote:${getClientIP(req)}`, { limit: 30, windowMs: 60_000 })
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 })
    }

    const { dirSlug, ideaSlug } = await req.json()

    if (!dirSlug || !ideaSlug) {
      return NextResponse.json({ error: "dirSlug and ideaSlug required" }, { status: 400 })
    }
    if (
      typeof dirSlug !== "string" || typeof ideaSlug !== "string" ||
      dirSlug.length > 120 || ideaSlug.length > 120 ||
      !/^[a-z0-9-]+$/.test(dirSlug) || !/^[a-z0-9-]+$/.test(ideaSlug)
    ) {
      return NextResponse.json({ error: "Invalid slug" }, { status: 400 })
    }

    // Get or generate voter ID from cookie
    let voterId = req.cookies.get("pms_voter_id")?.value
    if (!voterId) {
      voterId = crypto.randomUUID()
    }

    // Check if already voted
    const existing = await db.ideaVote.findUnique({
      where: {
        dirSlug_ideaSlug_voterId: { dirSlug, ideaSlug, voterId },
      },
    })

    if (existing) {
      // Remove vote (toggle off)
      await db.ideaVote.delete({ where: { id: existing.id } })

      const newCount = await db.ideaVote.count({
        where: { dirSlug, ideaSlug },
      })

      const res = NextResponse.json({ voted: false, count: newCount })
      // Set cookie if new voter
      res.cookies.set("pms_voter_id", voterId, {
        httpOnly: true,
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 365 * 2, // 2 years
        path: "/",
      })
      return res
    }

    // Create vote
    await db.ideaVote.create({
      data: { dirSlug, ideaSlug, voterId },
    })

    const newCount = await db.ideaVote.count({
      where: { dirSlug, ideaSlug },
    })

    const res = NextResponse.json({ voted: true, count: newCount })
    res.cookies.set("pms_voter_id", voterId, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365 * 2,
      path: "/",
    })
    return res
  } catch {
    return NextResponse.json({ error: "Failed to vote" }, { status: 500 })
  }
}
