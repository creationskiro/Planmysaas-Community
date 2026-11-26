/**
 * /api/ideas — create + list ideas (Sprint 1)
 * ───────────────────────────────────────────────────────────────────────────
 * The Idea is the seed entity before a Project. Sprint 1 wires up just the
 * intake layer; report generation lives in Sprint 2 (Quick Check) and
 * Sprint 3+ (Full Report).
 *
 * Routes:
 *   POST /api/ideas       — create new idea from rawInput textbox
 *   GET  /api/ideas       — list ideas for active workspace
 *
 * Auth: cookie-session (JWT). Workspace access enforced via
 * OR(ownerId, members) predicate to match the rest of the app.
 *
 * Spec: docs/idea-validation/01-DATA-MODEL.md, 03-UX-FLOWS.md.
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { rateLimit, getClientIP } from "@/lib/security"
import {
  rawInputSchema,
  intakeAnswersSchema,
  upgradeIntakeAnswersSchema,
} from "@/lib/idea-validation/intake"
import {
  type IdeaSummaryDTO,
  type IntakeAnswers,
  type IdeaStatus,
} from "@/lib/idea-validation/types"

export const runtime = "nodejs"

// ── helpers ──────────────────────────────────────────────────────────────

async function getAuthedUser() {
  const payload = await getSessionPayload()
  if (!payload?.sub) return null
  if (payload.emailVerified === false) return { blocked: "email" as const }
  return { id: payload.sub }
}

async function assertWorkspaceAccess(workspaceId: string, userId: string) {
  const ws = await db.workspace.findFirst({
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
  return !!ws
}

// Map the Prisma row to the wire DTO. Keeps the API contract decoupled from
// the storage shape (e.g. dates are serialised as ISO strings, not Date).
function toSummaryDTO(idea: {
  id: string
  workspaceId: string
  userId: string
  kind?: string | null
  title?: string | null
  rawInput: string
  intakeAnswers: unknown
  status: string
  verdict: string | null
  verdictScore: number | null
  verdictBlurb: string | null
  promotedAt: Date | null
  projectId: string | null
  createdAt: Date
  updatedAt: Date
}): IdeaSummaryDTO {
  return {
    id: idea.id,
    workspaceId: idea.workspaceId,
    userId: idea.userId,
    kind: (idea.kind === "upgrade" ? "upgrade" : "new"),
    title: idea.title ?? null,
    rawInput: idea.rawInput,
    intakeAnswers: (idea.intakeAnswers as IntakeAnswers) ?? {},
    status: idea.status as IdeaStatus,
    verdict: idea.verdict as IdeaSummaryDTO["verdict"],
    verdictScore: idea.verdictScore,
    verdictBlurb: idea.verdictBlurb,
    promotedAt: idea.promotedAt?.toISOString() ?? null,
    projectId: idea.projectId,
    createdAt: idea.createdAt.toISOString(),
    updatedAt: idea.updatedAt.toISOString(),
  }
}

// ── POST — create new idea ───────────────────────────────────────────────
//
// Two kinds, discriminated by an optional `kind` field that defaults to
// "new" (so the legacy onboarding + directory callers keep working without
// updates):
//
//   kind="new"     → greenfield SaaS validation (22-section catalog later).
//                    intakeAnswers shape: ValidatedIntakeAnswers.
//   kind="upgrade" → existing-product v2/v3 analysis (5 sections + scanner).
//                    intakeAnswers shape: ValidatedUpgradeIntakeAnswers.
//
// We parse intakeAnswers in two passes (peek `kind`, then validate the
// matching schema) so the error messages name the right fields when the
// wrong shape is sent.

const createIdeaBodySchema = z.object({
  kind:          z.enum(["new", "upgrade"]).optional(),
  rawInput:      rawInputSchema,
  // Loose at the wrapper level — we re-validate against the kind-specific
  // schema below once we know which one applies.
  intakeAnswers: z.unknown().optional(),
  /**
   * NovaFile ids the founder attached on the capture surface. Ids only — the
   * bytes already live in the workspace, uploaded through /api/nova/files
   * which did the magic-byte sniff and the quota check. Every id is verified
   * against this workspace below, so a guessed or borrowed id from somebody
   * else's workspace is dropped rather than recorded.
   */
  attachmentIds: z.array(z.string().min(1).max(64)).max(10).optional(),
})

export async function POST(req: NextRequest) {
  // 2026-06-14 — wrap the whole handler in try/catch so an uncaught throw
  // (Prisma error, getActiveWorkspaceId crash, rateLimit DB hiccup that
  // somehow escapes its own try/catch) always responds with a parseable
  // JSON body. Previously the user just saw IdeaHero's hard-coded fallback
  // "Couldn't save the idea — try again." because the response was the
  // Next.js HTML error page and res.json() returned {}. With this wrapper
  // the actual server message reaches the UI so failures are debuggable
  // without server-log access.
  try {
    // Rate limit — even authed users shouldn't spawn 50 ideas/min. Per IP +
    // per user composite key prevents both noisy networks and account farming.
    const ip = getClientIP(req)
    const rl = await rateLimit(`ideas:create:${ip}`, { limit: 10, windowMs: 60_000 })
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many ideas created — wait a minute and try again." },
        { status: 429 },
      )
    }

    const auth = await getAuthedUser()
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if ("blocked" in auth) {
      return NextResponse.json(
        { error: "Verify your email before creating ideas." },
        { status: 403 },
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
    }

    const parsed = createIdeaBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 },
      )
    }

    // Discriminate intake shape by kind. Default = "new" (legacy).
    const kind = parsed.data.kind ?? "new"
    let validatedIntake: object | undefined
    if (parsed.data.intakeAnswers !== undefined) {
      const intakeParsed = kind === "upgrade"
        ? upgradeIntakeAnswersSchema.safeParse(parsed.data.intakeAnswers)
        : intakeAnswersSchema.safeParse(parsed.data.intakeAnswers)
      if (!intakeParsed.success) {
        return NextResponse.json(
          { error: `intakeAnswers: ${intakeParsed.error.issues[0]?.message ?? "invalid shape"}` },
          { status: 400 },
        )
      }
      validatedIntake = intakeParsed.data
    }

    const workspaceId = await getActiveWorkspaceId()
    if (!workspaceId) {
      return NextResponse.json(
        { error: "No active workspace — pick one first." },
        { status: 400 },
      )
    }
    const ws = await db.workspace.findFirst({
      where: {
        id: workspaceId,
        deletedAt: null,
        OR: [
          { ownerId: auth.id },
          { members: { some: { userId: auth.id } } },
        ],
      },
      select: { id: true, ownerId: true, members: { select: { userId: true, role: true } } },
    })
    if (!ws) {
      // Mirrors GET — 404 (not 403) so an attacker can't probe workspace ids.
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 })
    }
    const isOwner = ws.ownerId === auth.id
    const currentMember = ws.members.find(m => m.userId === auth.id)
    const role = isOwner ? "owner" : (currentMember?.role ?? "viewer")
    if (role === "viewer") {
      return NextResponse.json({ error: "Viewers cannot create ideas in this workspace" }, { status: 403 })
    }

    // Status starts as "draft" if intakeAnswers absent, else "intake_complete".
    // Quick Check / Upgrade Analysis generation flips it to "*_running" later.
    const status: IdeaStatus = validatedIntake ? "intake_complete" : "draft"

    // Only ids that really are this workspace's files, are not deleted and
    // have not expired. Anything else is silently dropped: a bad id should
    // cost the founder nothing, and a borrowed one should buy them nothing.
    const requestedIds = parsed.data.attachmentIds ?? []
    const attachmentIds = requestedIds.length
      ? (await db.novaFile.findMany({
          where: {
            id:          { in: requestedIds },
            workspaceId,
            deletedAt:   null,
            expiresAt:   { gt: new Date() },
          },
          select: { id: true },
        })).map(f => f.id)
      : []

    const idea = await db.idea.create({
      data: {
        workspaceId,
        userId: auth.id,
        rawInput: parsed.data.rawInput,
        intakeAnswers: {
          ...((validatedIntake ?? {}) as Record<string, unknown>),
          // Stored inside intakeAnswers rather than behind a new column: this
          // is capture-time context that travels with the answers, and the
          // generators already read this blob.
          ...(attachmentIds.length ? { attachmentIds } : {}),
        } as object,
        status,
        kind,
      },
      select: {
        id: true, workspaceId: true, userId: true,
        kind: true, title: true,
        rawInput: true,
        intakeAnswers: true, status: true, verdict: true, verdictScore: true,
        verdictBlurb: true, promotedAt: true, projectId: true,
        createdAt: true, updatedAt: true,
      },
    })

    return NextResponse.json(toSummaryDTO(idea), { status: 201 })
  } catch (err) {
    // Surface Prisma error codes verbatim so a missing column / unknown
    // arg / FK violation is identifiable from the UI's error toast.
    const e = err as { code?: string; message?: string }
    console.error("[api/ideas POST] uncaught:", e?.code, e?.message)
    const code = e?.code ? ` [${e.code}]` : ""
    return NextResponse.json(
      { error: `Couldn't save the idea${code}: ${e?.message ?? "unknown server error"}` },
      { status: 500 },
    )
  }
}

// ── GET — list ideas in active workspace ─────────────────────────────────
//
// Soft-deleted (deletedAt) and abandoned ideas hidden by default. Pass
// ?include=archived to surface them.

export async function GET(req: NextRequest) {
  // 2026-06-15 — mirror the POST handler's top-level try/catch so a
  // schema-out-of-sync DB (Prisma P2021 etc.) or any uncaught throw
  // surfaces a parseable JSON `error` field in the response. Without
  // this wrapper the new-project picker modal showed a generic
  // "Couldn't load ideas — HTTP 500" toast even when the underlying
  // problem (missing table, FK violation, …) was something we could
  // name precisely. With the wrapper the founder gets the actual
  // Prisma error code + message and we can triage without server-log
  // access.
  try {
    const auth = await getAuthedUser()
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if ("blocked" in auth) {
      return NextResponse.json(
        { error: "Verify your email before viewing ideas." },
        { status: 403 },
      )
    }

    const workspaceId = await getActiveWorkspaceId()
    if (!workspaceId) {
      return NextResponse.json(
        { error: "No active workspace selected" },
        { status: 400 },
      )
    }
    if (!(await assertWorkspaceAccess(workspaceId, auth.id))) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 })
    }

    const url = new URL(req.url)
    const includeArchived = url.searchParams.get("include") === "archived"

    const ideas = await db.idea.findMany({
      where: {
        workspaceId,
        ...(includeArchived ? {} : { deletedAt: null, status: { not: "abandoned" } }),
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: {
        id: true, workspaceId: true, userId: true,
        // kind + title surfaced for the new-project picker modal (2026-05-31)
        // so it can label rows + apply the right verdict-promotability matrix
        // (greenfield BUILD_NOW/BUILD_WITH_PIVOT vs upgrade MAJOR_UPGRADE/PIVOT).
        kind: true, title: true,
        rawInput: true,
        intakeAnswers: true, status: true, verdict: true, verdictScore: true,
        verdictBlurb: true, promotedAt: true, projectId: true,
        createdAt: true, updatedAt: true,
      },
    })

    return NextResponse.json({
      ideas: ideas.map(toSummaryDTO),
      total: ideas.length,
    })
  } catch (err) {
    const e = err as { code?: string; message?: string }
    console.error("[api/ideas GET] uncaught:", e?.code, e?.message)
    const code = e?.code ? ` [${e.code}]` : ""
    return NextResponse.json(
      { error: `Couldn't load ideas${code}: ${e?.message ?? "unknown server error"}` },
      { status: 500 },
    )
  }
}
