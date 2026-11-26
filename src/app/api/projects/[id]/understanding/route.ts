/**
 * /api/projects/[id]/understanding
 * ───────────────────────────────────────────────────────────────────────────
 * The checkpoint between "the founder filled in the idea form" and "Research,
 * Analysis and every blueprint stage are generated from it".
 *
 * The mirror of /api/ideas/[id]/understanding, for the other way into a
 * project. Same three actions, same rule that confirming is what makes a
 * reading authoritative, same rule that regenerating clears the confirmation.
 *
 *   GET                      — the current reading, if there is one.
 *   POST {}                  — read the idea form (and its files) and write one.
 *   POST { correction }      — re-read with the founder's correction applied.
 *   POST { confirm: true }   — the founder says this reading is right.
 *
 * Only for projects with `origin: "direct"`. A promoted project already has a
 * thirty-section validation the founder read and approved; asking them to
 * confirm a second, thinner reading of the same idea would be asking the same
 * question twice and letting the worse answer win.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { rateLimit } from "@/lib/security"
import { preflightOr402, chargeAndReturn } from "@/lib/credits/http"
import { loadProjectAttachments } from "@/lib/ai/attachments"
import { hasGroundingStage } from "@/lib/projects/origin"
import { startRun } from "@/lib/ai/usage-context"
import {
  generateUnderstanding,
  understandingSchema,
  type IdeaUnderstanding,
} from "@/lib/idea-validation/understanding"

/** Lifetime regenerations per record. Five is enough to correct a genuine
 *  misreading; past that the idea text itself is what needs changing. */
const MAX_UNDERSTANDING_RUNS = 5

export const maxDuration = 300

async function loadProject(projectId: string, workspaceId: string) {
  return db.project.findFirst({
    where:  { id: projectId, workspaceId },
    select: {
      id: true, name: true, workspaceId: true, origin: true,
      understanding: true, understandingConfirmedAt: true,
      understandingRuns: true,
      idea: {
        select: {
          problemStatement: true, targetAudience: true, businessModel: true,
          keyFeatures: true, advancedFeatures: true, designDirection: true,
          techPrefs: true, oneLineSummary: true, founderRules: true,
        },
      },
    },
  })
}

/** The idea form, flattened into the prose the reader is asked to read. */
function ideaFormAsText(p: NonNullable<Awaited<ReturnType<typeof loadProject>>>): string {
  const i = p.idea
  if (!i) return p.name
  const line = (label: string, v: unknown) => {
    if (v == null || v === "") return null
    const text = Array.isArray(v) ? v.filter(Boolean).join(", ") : String(v)
    return text.trim() ? `${label}: ${text.trim()}` : null
  }
  return [
    `Project name: ${p.name}`,
    line("One-line summary", i.oneLineSummary),
    line("Problem", i.problemStatement),
    line("Target audience", i.targetAudience),
    line("Business model", i.businessModel),
    line("Key features", i.keyFeatures),
    line("Advanced features", i.advancedFeatures),
    line("Design direction", i.designDirection),
    line("Tech preferences", i.techPrefs),
    line("Founder instructions", i.founderRules),
  ].filter(Boolean).join("\n")
}

async function authorise(projectId: string) {
  const guard = await verifyProjectOwnership(Promise.resolve({ id: projectId }))
  if (guard instanceof NextResponse) {
    return { response: guard }
  }

  const project = await loadProject(projectId, guard.project.workspaceId)
  if (!project) return { error: "Project not found", status: 404 as const }

  if (!hasGroundingStage(project.origin)) {
    return {
      error: "This project was promoted from a completed validation, which the founder already reviewed.",
      status: 409 as const,
    }
  }
  return { project, userId: guard.userId, guard }
}

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params
  const auth = await authorise(id)
  if ("response" in auth && auth.response) return auth.response
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status })

  return NextResponse.json({
    understanding: auth.project.understanding ?? null,
    confirmedAt:   auth.project.understandingConfirmedAt?.toISOString() ?? null,
  })
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params
  const auth = await authorise(id)
  if ("response" in auth && auth.response) return auth.response
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const { project, userId, guard } = auth

  const body = await req.json().catch(() => ({})) as { correction?: unknown; confirm?: unknown }

  if (body.confirm === true) {
    if (!guard.canWrite) {
      return NextResponse.json({ error: "Your role does not permit modifying project baseline." }, { status: 403 })
    }
    const existing = understandingSchema.safeParse(project.understanding)
    if (!existing.success) {
      return NextResponse.json(
        { error: "There is no reading to confirm yet.", code: "no_understanding" },
        { status: 409 },
      )
    }
    const saved = await db.project.update({
      where:  { id: project.id },
      data:   { understandingConfirmedAt: new Date() },
      select: { understandingConfirmedAt: true },
    })
    return NextResponse.json({
      understanding: existing.data,
      confirmedAt:   saved.understandingConfirmedAt?.toISOString() ?? null,
    })
  }

  if (!guard.canRunAI) {
    return NextResponse.json({ error: "Your role does not permit running AI analysis." }, { status: 403 })
  }

  const limited = await rateLimit(`projects:understanding:${userId}`, { limit: 6, windowMs: 60_000 })
  if (!limited.allowed) {
    return NextResponse.json(
      { error: "Too many attempts — wait a moment and try again.", code: "rate_limited" },
      { status: 429 },
    )
  }


  // Lifetime ceiling. The per-minute limit above bounds a burst; this bounds
  // the total. Each generation re-reads every attached file, so without it a
  // 293 KB PDF at ~$1 a call could be replayed indefinitely.
  if (project.understandingRuns >= MAX_UNDERSTANDING_RUNS) {
    return NextResponse.json({
      error: `You have re-read this idea ${MAX_UNDERSTANDING_RUNS} times, which is the limit. Edit the idea itself if the reading still is not right.`,
      code:  "understanding_limit",
    }, { status: 429 })
  }


  // One metered run, free first reading included — its cost is still ours.
  startRun({ action: "project.understanding", workspaceId: project.workspaceId, userId, projectId: project.id })

  // The first reading is free; every re-read is billed, because each one
  // re-reads the attached files. Checked before the call so a founder is never
  // charged for a generation that did not happen.
  const isReread = project.understandingRuns > 0
  if (isReread) {
    const blocked = await preflightOr402({
      workspaceId: project.workspaceId,
      action:      "understanding_reread",
      projectId:   project.id,
    })
    if (blocked) return blocked
  }

  const correction = typeof body.correction === "string" ? body.correction.trim().slice(0, 2000) : null
  const previous = understandingSchema.safeParse(project.understanding)
  if (correction && !previous.success) {
    return NextResponse.json(
      { error: "There is no reading to correct yet.", code: "no_understanding" },
      { status: 409 },
    )
  }

  try {
    const understanding: IdeaUnderstanding = await generateUnderstanding({
      rawInput:    ideaFormAsText(project),
      intake:      null,
      attachments: await loadProjectAttachments({
        projectId:   project.id,
        workspaceId: project.workspaceId,
      }),
      previous:    previous.success ? previous.data : null,
      correction,
      meta: { workspaceId: project.workspaceId, userId, projectId: project.id },
    })

    await db.project.update({
      where: { id: project.id },
      data: {
        understandingRuns: { increment: 1 },
        understanding: understanding as never,
        understandingConfirmedAt: null,
      },
    })

    if (isReread) {
      await chargeAndReturn({
        workspaceId: project.workspaceId,
        action:      "understanding_reread",
        projectId:   project.id,
      }).catch((e: any) => console.error("[understanding] charge failed:", e?.message))
    }

    return NextResponse.json({ understanding, confirmedAt: null })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not read the idea."
    console.error("[project understanding]", project.id, message)
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
