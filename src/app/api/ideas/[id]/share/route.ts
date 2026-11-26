/**
 * /api/ideas/[id]/share
 * ───────────────────────────────────────────────────────────────────────────
 * Sprint 6.5 — manage the public share link for a validation report.
 *
 *   GET    → return current share state ({ enabled, token, hasPassword, views, url })
 *   POST   → enable (or re-enable) sharing
 *            body: { password?: string | null, rotate?: boolean }
 *            - First enable mints a new 24-char token
 *            - Subsequent POSTs update the password (null clears it)
 *            - rotate=true mints a fresh token (invalidates old links)
 *   DELETE → disable sharing (token kept on row but shareEnabled=false; the
 *            public route checks both, so old links 404)
 *
 * Token format: 24 chars from a URL-safe alphabet via crypto.randomBytes.
 * Long enough to defeat brute force, short enough to fit in a tweet.
 *
 * Password storage: bcrypt(12). Only the hash. Cleared by passing
 * password=null. Empty-string is treated as "clear", per usual UX.
 */

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import bcrypt from "bcryptjs"
import { randomBytes } from "node:crypto"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"
import { rateLimit } from "@/lib/security"
import { getWorkspaceAccess } from "@/lib/workspaces/access"
import { APP_URL } from "@/lib/edition"

export const runtime = "nodejs"

const TOKEN_LEN = 24

function mintToken(): string {
  // crypto.randomBytes(18) → 24 base64url chars after stripping padding.
  return randomBytes(18)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "")
    .slice(0, TOKEN_LEN)
}

function publicUrl(token: string): string {
  const base = APP_URL
  return `${base}/r/${token}`
}

async function authedIdea(ideaId: string) {
  const payload = await getSessionPayload()
  if (!payload?.sub) return { error: "Unauthorized" as const, status: 401 }
  const activeWorkspaceId = await getActiveWorkspaceId()
  if (!activeWorkspaceId) return { error: "No active workspace" as const, status: 400 }
  const idea = await db.idea.findUnique({
    where:  { id: ideaId },
    select: {
      id: true,
      workspaceId: true,
      userId: true,
      shareEnabled: true,
      shareToken: true,
      sharePasswordHash: true,
      shareEnabledAt: true,
      shareViews: true,
    },
  })
  if (!idea)                                  return { error: "Idea not found" as const, status: 404 }
  if (idea.workspaceId !== activeWorkspaceId) return { error: "Forbidden" as const, status: 403 }
  // security audit 2026-10-14: sharing publishes the report (and its token),
  // so only the idea's creator or a workspace owner/admin may manage it.
  if (idea.userId !== payload.sub) {
    const access = await getWorkspaceAccess(idea.workspaceId, payload.sub)
    if (!access || (access.role !== "owner" && access.role !== "admin")) {
      return { error: "Forbidden" as const, status: 403 }
    }
  }
  return { idea, userId: payload.sub }
}

// ── GET ────────────────────────────────────────────────────────────────────
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const r = await authedIdea(id)
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status })
  const { idea } = r

  return NextResponse.json({
    enabled:        idea.shareEnabled,
    token:          idea.shareToken,
    url:            idea.shareToken ? publicUrl(idea.shareToken) : null,
    hasPassword:    !!idea.sharePasswordHash,
    enabledAt:      idea.shareEnabledAt?.toISOString() ?? null,
    views:          idea.shareViews,
  })
}

// ── POST ───────────────────────────────────────────────────────────────────
const postSchema = z.object({
  // Empty string OR null clears the password. Else hashed via bcrypt.
  password: z.string().max(200).nullable().optional(),
  rotate:   z.boolean().optional(),
})

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const r = await authedIdea(id)
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status })
  const { idea, userId } = r

  const rl = await rateLimit(`ideas:share:${userId}`, { limit: 12, windowMs: 60_000 })
  if (!rl.allowed) return NextResponse.json({ error: "Too many share updates — slow down." }, { status: 429 })

  const raw = await req.json().catch(() => ({}))
  const parsed = postSchema.safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: "Invalid body" }, { status: 400 })

  // Resolve next state
  const wantNewToken = !idea.shareToken || parsed.data.rotate === true
  const nextToken    = wantNewToken ? mintToken() : (idea.shareToken as string)

  // Password mutation: undefined = leave alone. null/"" = clear. else hash.
  let passwordPatch: { sharePasswordHash?: string | null } = {}
  if (parsed.data.password === null || parsed.data.password === "") {
    passwordPatch = { sharePasswordHash: null }
  } else if (typeof parsed.data.password === "string") {
    passwordPatch = { sharePasswordHash: await bcrypt.hash(parsed.data.password, 12) }
  }

  await db.idea.update({
    where: { id },
    data: {
      shareEnabled:   true,
      shareToken:     nextToken,
      shareEnabledAt: idea.shareEnabledAt ?? new Date(),
      ...passwordPatch,
    },
  })

  revalidatePath(`/app/ideas/${id}`)

  return NextResponse.json({
    ok:          true,
    enabled:     true,
    token:       nextToken,
    url:         publicUrl(nextToken),
    hasPassword: passwordPatch.sharePasswordHash !== undefined ? !!passwordPatch.sharePasswordHash : !!idea.sharePasswordHash,
    rotated:     wantNewToken && idea.shareToken !== nextToken,
  })
}

// ── DELETE ─────────────────────────────────────────────────────────────────
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const r = await authedIdea(id)
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status })

  await db.idea.update({
    where: { id },
    data:  {
      shareEnabled: false,
      // Keep token + password hash — re-enabling later doesn't have to
      // mint a new URL. To break old links explicitly, the founder can
      // POST { rotate: true } after re-enabling.
    },
  })

  revalidatePath(`/app/ideas/${id}`)

  return NextResponse.json({ ok: true, enabled: false })
}
