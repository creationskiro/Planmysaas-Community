// GET  /api/ideas/[id]/upgrade/connections — list this idea's provider connections.
// POST /api/ideas/[id]/upgrade/connections — attach a "public repo" pseudo-connection
//                                            (manual paste path, no OAuth).
//
// Mirrors /api/projects/[id]/upgrade/connections but scoped to an Idea
// in kind="upgrade" state. The exactly-one-of-{projectId,ideaId} invariant
// on ProviderConnection is enforced by passing only ideaId here; the OAuth
// callback that writes the GitHub-installed flavour lives separately at
// /api/upgrade/github/callback (Stage G.4.f).
//
// Spec: docs/idea-validation/11-UPGRADE-WORKFLOW.md §6.

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { db } from "@/lib/db"
import { verifyIdeaAccessByKind } from "@/lib/idea-guard"
import { encryptJson } from "@/lib/upgrade-keystore/crypto"

// ─── GET — list ────────────────────────────────────────────────────────

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await verifyIdeaAccessByKind(params, "upgrade")
  if (guard instanceof NextResponse) return guard
  const { idea } = guard

  const conns = await db.providerConnection.findMany({
    where: { ideaId: idea.id },
    orderBy: { createdAt: "desc" },
    select: {
      id:             true,
      provider:       true,
      externalId:     true,
      displayName:    true,
      scopesGranted:  true,
      status:         true,
      lastScanAt:     true,
      createdAt:      true,
      disconnectedAt: true,
    },
  })
  return NextResponse.json(conns)
}

// ─── POST — manual public-repo paste ───────────────────────────────────
//
// Stage G.4.c. For users who don't want to install the GitHub App, we
// accept a public-repo URL and store a pseudo-connection with no
// credentials. The scanner will use the unauthenticated GitHub API
// (rate-limited 60/hr) when running against a publicRepo-flavoured
// connection — see runScan + the github client builder.

const publicRepoConnBody = z.object({
  // Only HTTPS URLs to public GitHub repos. We narrow further during scan
  // (parsing owner/name out of the URL); here we just enforce shape.
  repoUrl: z
    .string()
    .trim()
    .url("Provide the full https://github.com/owner/repo URL.")
    .max(500)
    .refine(
      (u) => /^https:\/\/(www\.)?github\.com\/[^\/\s]+\/[^\/\s]+/.test(u),
      { message: "Only public github.com repo URLs are supported here." },
    ),
})

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await verifyIdeaAccessByKind(params, "upgrade")
  if (guard instanceof NextResponse) return guard
  const { idea } = guard

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const parsed = publicRepoConnBody.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    )
  }

  // Derive a canonical externalId + display name from the URL.
  // externalId = "owner/repo" (matches the existing GitHub-installed shape
  // so future scans can de-dupe across paths).
  const match = parsed.data.repoUrl.match(/github\.com\/([^\/\s]+)\/([^\/\s\?#]+?)(?:\.git)?\/?$/i)
  if (!match) {
    return NextResponse.json({ error: "Couldn't parse owner/repo from URL." }, { status: 400 })
  }
  const [, owner, repo] = match
  const externalId  = `${owner}/${repo}`
  const repoUrl     = `https://github.com/${owner}/${repo}`
  const displayName = `${externalId} (public)`

  // No real credential — we store a marker payload so the scan layer can
  // tell the two paths apart without leaking the absence as a null.
  const credentialEnc = encryptJson({ kind: "public-repo", repoUrl })
  const scopes = "public:read"

  try {
    const conn = await db.providerConnection.upsert({
      where: {
        ideaId_provider_externalId: {
          ideaId:     idea.id,
          provider:   "github",
          externalId,
        },
      },
      create: {
        ideaId:        idea.id,
        provider:      "github",
        externalId,
        displayName,
        scopesGranted: scopes,
        credentialEnc,
        status:        "active",
      },
      update: {
        displayName,
        scopesGranted:  scopes,
        credentialEnc,
        status:         "active",
        disconnectedAt: null,
      },
      select: {
        id:            true,
        provider:      true,
        externalId:    true,
        displayName:   true,
        scopesGranted: true,
        status:        true,
        createdAt:     true,
      },
    })
    return NextResponse.json(conn, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: `Failed to attach repo: ${e?.message ?? "unknown"}` }, { status: 500 })
  }
}
