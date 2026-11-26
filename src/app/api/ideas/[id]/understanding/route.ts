/**
 * /api/ideas/[id]/understanding
 * ───────────────────────────────────────────────────────────────────────────
 * The checkpoint between "the founder wrote an idea" and "thirty sections are
 * generated from it". The model states what it understood; the founder either
 * confirms it or says what is wrong and it reads again.
 *
 *   GET                      — the current reading, if there is one.
 *   POST {}                  — read the idea (and its files) and write one.
 *   POST { correction }      — re-read with the founder's correction applied.
 *   POST { confirm: true }   — the founder says this reading is right.
 *
 * Confirming is what makes it authoritative: `formatUnderstandingForPrompt`
 * goes into every section ahead of the raw text, so a confirmed reading beats
 * the founder's original wording wherever the two disagree. An unconfirmed
 * one is never used — it has not been checked by the only person who knows.
 *
 * Any regeneration clears the confirmation. A revision the founder has not
 * seen must not inherit approval given to the version before it.
 *
 * Rate-limited rather than credit-charged: this runs once or twice per idea
 * against a thirty-section run, and charging for "did you understand me"
 * would make founders skip the step that protects the spend.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { rateLimit } from "@/lib/security"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { startRun } from "@/lib/ai/usage-context"
import { loadAttachmentsForModel } from "@/lib/ai/attachments"
import {
  generateUnderstanding,
  understandingSchema,
  type IdeaUnderstanding,
} from "@/lib/idea-validation/understanding"

/** Lifetime regenerations per record. Five is enough to correct a genuine
 *  misreading; past that the idea text itself is what needs changing. */
const MAX_UNDERSTANDING_RUNS = 5

export const maxDuration = 180

async function loadIdea(ideaId: string, userId: string) {
  return db.idea.findFirst({
    where: {
      id: ideaId,
      deletedAt: null,
      userId,
      workspace: {
        deletedAt: null,
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
    },
    select: {
      id: true,
      workspaceId: true,
      rawInput: true,
      intakeAnswers: true,
      understanding: true,
      understandingConfirmedAt: true,
      understandingRuns: true,
    },
  })
}

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await ctx.params
  const idea = await loadIdea(id, payload.sub)
  if (!idea) return NextResponse.json({ error: "Idea not found" }, { status: 404 })

  return NextResponse.json({
    understanding: idea.understanding ?? null,
    confirmedAt:   idea.understandingConfirmedAt?.toISOString() ?? null,
  })
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (payload.emailVerified === false) {
    return NextResponse.json({ error: "Verify your email first." }, { status: 403 })
  }
  const userId = payload.sub
  const { id } = await ctx.params

  const idea = await loadIdea(id, userId)
  if (!idea) return NextResponse.json({ error: "Idea not found" }, { status: 404 })

  const body = await req.json().catch(() => ({})) as {
    correction?: unknown
    confirm?: unknown
  }

  // ── Confirm ──────────────────────────────────────────────────────────────
  if (body.confirm === true) {
    const existing = understandingSchema.safeParse(idea.understanding)
    if (!existing.success) {
      return NextResponse.json(
        { error: "There is no reading to confirm yet.", code: "no_understanding" },
        { status: 409 },
      )
    }
    const saved = await db.idea.update({
      where: { id: idea.id },
      data:  { understandingConfirmedAt: new Date() },
      select: { understandingConfirmedAt: true },
    })
    return NextResponse.json({
      understanding: existing.data,
      confirmedAt:   saved.understandingConfirmedAt?.toISOString() ?? null,
    })
  }

  // ── Generate / revise ────────────────────────────────────────────────────
  // Two a minute: a founder correcting a misreading iterates, and being told
  // to wait mid-correction is worse than the cost of one extra call.
  const limited = await rateLimit(`ideas:understanding:${userId}`, { limit: 6, windowMs: 60_000 })
  if (!limited.allowed) {
    return NextResponse.json(
      { error: "Too many attempts — wait a moment and try again.", code: "rate_limited" },
      { status: 429 },
    )
  }


  // Lifetime ceiling. The per-minute limit above bounds a burst; this bounds
  // the total. Each generation re-reads every attached file, so without it a
  // 293 KB PDF at ~$1 a call could be replayed indefinitely.
  if (idea.understandingRuns >= MAX_UNDERSTANDING_RUNS) {
    return NextResponse.json({
      error: `You have re-read this idea ${MAX_UNDERSTANDING_RUNS} times, which is the limit. Edit the idea itself if the reading still is not right.`,
      code:  "understanding_limit",
    }, { status: 429 })
  }


  // One metered run, free first reading included — its cost is still ours.
  startRun({ action: "idea.understanding", workspaceId: idea.workspaceId, userId, ideaId: idea.id })

  // The first reading is free; every re-read is billed, because each one
  // re-reads the attached files. Checked before the call so a founder is never
  // charged for a generation that did not happen.
  const isReread = idea.understandingRuns > 0
  if (isReread) {
    const blocked = await preflightOr402({
      workspaceId: idea.workspaceId,
      action:      "understanding_reread",
    })
    if (blocked) return blocked
  }

  const correction = typeof body.correction === "string" ? body.correction.trim().slice(0, 2000) : null
  const previous = understandingSchema.safeParse(idea.understanding)

  if (correction && !previous.success) {
    return NextResponse.json(
      { error: "There is no reading to correct yet.", code: "no_understanding" },
      { status: 409 },
    )
  }

  const intake = (idea.intakeAnswers ?? {}) as Record<string, unknown>
  const attachmentIds = Array.isArray(intake.attachmentIds)
    ? (intake.attachmentIds as string[])
    : []

  try {
    const understanding: IdeaUnderstanding = await generateUnderstanding({
      rawInput:    idea.rawInput,
      intake,
      attachments: await loadAttachmentsForModel({
        fileIds:     attachmentIds,
        workspaceId: idea.workspaceId,
      }),
      previous:    previous.success ? previous.data : null,
      correction,
      meta: { workspaceId: idea.workspaceId, userId, ideaId: idea.id },
    })

    await db.idea.update({
      where: { id: idea.id },
      data: {
        understandingRuns: { increment: 1 },
        understanding: understanding as never,
        // A reading the founder has not seen cannot carry the approval they
        // gave the one before it.
        understandingConfirmedAt: null,
      },
    })

    if (isReread) {
      await chargeAndReturn({
        workspaceId: idea.workspaceId,
        action:      "understanding_reread",
      }).catch((e: any) => console.error("[understanding] charge failed:", e?.message))
    }

    return NextResponse.json({ understanding, confirmedAt: null })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not read the idea."
    console.error("[understanding]", idea.id, message)
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
