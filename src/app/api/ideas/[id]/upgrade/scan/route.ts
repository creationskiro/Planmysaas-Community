// POST /api/ideas/[id]/upgrade/scan — triggers a scan (see below)
// GET  /api/ideas/[id]/upgrade/scan — reads the latest scan facts so
//   the intake step-2 preview card can show the founder what the
//   scanner detected (framework, prisma models, deps, commit cadence).
//   Returns 404 when no scan has been run yet.
//
// Triggers a scan across the idea's active provider connections (and
// optionally probes the idea's liveUrl if recorded in intakeAnswers).
// Persists a single UpgradeScanRun + UpgradeScanLogEntry rows, then
// also links the new run to the Idea via Idea.upgradeScanRunId so the
// directory and intake step-2 preview render the most recent scan
// without an extra query.
//
// Body (optional):
//   { repoFullName?: string }  // only needed if the connection is the
//                              // GitHub App path AND the install has
//                              // access to >1 repo; for single-repo
//                              // installs we can infer.
//
// Spec: docs/idea-validation/11-UPGRADE-WORKFLOW.md §7.

import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { db } from "@/lib/db"
import { verifyIdeaAccessByKind } from "@/lib/idea-guard"
import { decryptJson } from "@/lib/upgrade-keystore/crypto"
import { runScan, summariseLog, type ScanLogEntry } from "@/lib/upgrade-scanner"
import { buildGitHubClient, buildAnonymousGitHubClient, GitHubRateLimitError, GitHubRepoTooLargeError } from "@/lib/upgrade-clients/github-client"
import type { IntakeAnswers } from "@/lib/idea-validation/types"

export const maxDuration = 60

const scanBodySchema = z.object({
  repoFullName: z.string().trim().max(160).optional(),
}).strict()

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await verifyIdeaAccessByKind(params, "upgrade")
  if (guard instanceof NextResponse) return guard
  const { idea } = guard

  let body: unknown = {}
  try { body = await req.json() } catch { /* empty body is OK */ }
  const parsed = scanBodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid body" }, { status: 400 })
  }

  // ── Re-fetch idea with the fields we need beyond the guard's minimal
  //    projection (intakeAnswers for liveUrl, projectId guarantee). The
  //    guard already validated workspace access; this is a fast row read.
  const ideaFull = await db.idea.findUnique({
    where: { id: idea.id },
    select: { intakeAnswers: true },
  })
  if (!ideaFull) return NextResponse.json({ error: "Idea not found" }, { status: 404 })

  const intake = (ideaFull.intakeAnswers ?? {}) as IntakeAnswers & {
    github?: { installationId?: number; repoOwner?: string; repoName?: string }
    publicRepo?: { repoUrl?: string }
    liveUrl?: string
  }

  // ── Find the active connection (exactly one supported for v1) ────
  const connections = await db.providerConnection.findMany({
    where: { ideaId: idea.id, status: "active", provider: "github" },
  })
  const liveUrl = intake.liveUrl ?? null

  if (connections.length === 0 && !liveUrl) {
    return NextResponse.json(
      { error: "Connect a GitHub repo or set a live URL before scanning." },
      { status: 400 },
    )
  }

  // ── Build the GitHub client (installed path only for v1; public-repo
  //    is intentionally deferred with a clear error so the intake UI can
  //    surface the limitation instead of failing silently) ─────────────
  const log: ScanLogEntry[] = []
  const usedConnectionIds: string[] = []
  let githubClient: Awaited<ReturnType<typeof buildGitHubClient>> | undefined

  if (connections.length > 0) {
    // We only honour the FIRST active connection — the schema permits
    // multiple but the spec assumes 1 repo per idea. If we ever support
    // more, this loop can be widened.
    const conn = connections[0]
    let cred: { kind?: string; installationId?: string; repoUrl?: string }
    try {
      cred = decryptJson(conn.credentialEnc)
    } catch {
      return NextResponse.json({ error: "Failed to decrypt connection credential." }, { status: 500 })
    }

    if (cred.kind === "public-repo") {
      // Public-repo path — unauthenticated GitHub API. Subject to GitHub's
      // 60-req/hr anon limit + a 500 MB repo size cap (both enforced in
      // buildAnonymousGitHubClient). owner/repo is parsed from the stored
      // public URL the founder pasted at intake time.
      const m = (cred.repoUrl ?? "").match(/github\.com\/([^/\s]+)\/([^/\s?#]+?)(?:\.git)?\/?$/i)
      if (!m) {
        return NextResponse.json(
          { error: "Stored public repo URL is invalid — re-add the repo from the intake step." },
          { status: 400 },
        )
      }
      try {
        githubClient = await buildAnonymousGitHubClient({ repoFullName: `${m[1]}/${m[2]}` })
        usedConnectionIds.push(conn.id)
      } catch (e: any) {
        if (e instanceof GitHubRateLimitError) {
          return NextResponse.json({ error: e.message, code: "github_rate_limit" }, { status: 429 })
        }
        if (e instanceof GitHubRepoTooLargeError) {
          return NextResponse.json({ error: e.message, code: "repo_too_large" }, { status: 413 })
        }
        return NextResponse.json(
          { error: e?.message ?? "Failed to access the public repository." },
          { status: 400 },
        )
      }
    } else {
      if (!cred.installationId) {
        return NextResponse.json({ error: "Connection has no installation token." }, { status: 500 })
      }

      // repoFullName comes from intake.github (preferred) or the request body
      // (manual override). Both come from the user; we DO NOT trust either
      // alone — we still verify the install has access to that repo when
      // the GitHub API is called below (token is scoped to the install).
      const repoFullName =
        parsed.data.repoFullName?.trim() ||
        (intake.github?.repoOwner && intake.github?.repoName
          ? `${intake.github.repoOwner}/${intake.github.repoName}`
          : conn.externalId.includes("/") ? conn.externalId : null)
      if (!repoFullName) {
        return NextResponse.json(
          { error: "Repo (owner/name) required — pass it in the body or set it during intake." },
          { status: 400 },
        )
      }

      try {
        githubClient = await buildGitHubClient({
          installationId: cred.installationId,
          repoFullName,
        })
        usedConnectionIds.push(conn.id)
      } catch (e: any) {
        return NextResponse.json(
          { error: `Failed to initialise GitHub client: ${e?.message ?? "unknown"}` },
          { status: 500 },
        )
      }
    }
  }

  // ── Run the scan (GitHub + optional URL probe) ───────────────────
  const result = await runScan({
    github:   githubClient,
    urlProbe: liveUrl ? { url: liveUrl } : undefined,
  })
  log.push(...result.log)
  const counts = summariseLog(log)

  // ── Persist + link the new run as the idea's "current scan" ──────
  let run
  try {
    run = await db.$transaction(async (tx) => {
      const created = await tx.upgradeScanRun.create({
        data: {
          ideaId:    idea.id,
          status:    result.status,
          factsJson: result.facts as any,
          errors:    result.errors,
          logCounts: counts as any,
          startedAt:  new Date(result.startedAt),
          finishedAt: new Date(result.finishedAt),
          connections: usedConnectionIds.length > 0
            ? { connect: usedConnectionIds.map((id) => ({ id })) }
            : undefined,
        },
      })
      if (log.length > 0) {
        await tx.upgradeScanLogEntry.createMany({
          data: log.map((e) => ({
            runId:    created.id,
            ts:       new Date(e.ts),
            provider: e.provider,
            target:   e.target,
            action:   e.action,
            reason:   e.reason ?? null,
          })),
        })
      }
      if (usedConnectionIds.length > 0) {
        await tx.providerConnection.updateMany({
          where: { id: { in: usedConnectionIds } },
          data:  { lastScanAt: new Date() },
        })
      }
      // Set Idea.upgradeScanRunId = this run.id so the directory + intake
      // preview can render the most recent scan in one row read.
      await tx.idea.update({
        where: { id: idea.id },
        data:  { upgradeScanRunId: created.id },
      })
      return created
    })
  } catch (e: any) {
    return NextResponse.json({ error: `Failed to persist scan: ${e?.message ?? "unknown"}` }, { status: 500 })
  }

  return NextResponse.json({
    id:         run.id,
    status:     result.status,
    factsCount: result.facts.length,
    logCounts:  counts,
    errors:     result.errors,
  }, { status: 201 })
}

// ── GET — read the latest scan facts ─────────────────────────────────
//
// Powers the "Detected stack" preview card in the intake UI so the
// founder sees concrete evidence the scanner ran successfully:
//   "Next.js · Prisma (12 models) · 47 deps · committed 2d ago"
//
// Returns 404 when no scan has run. 200 otherwise with a UI-friendly
// shape — NOT the raw factsJson (which is internal). The fields surfaced
// here match what `formatExistingAppForPrompt()` injects into prompts,
// so the founder sees the same evidence the AI will see.

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const guard = await verifyIdeaAccessByKind(ctx.params, "upgrade")
  if (guard instanceof NextResponse) return guard
  const { idea } = guard

  // Lazy import to keep this route's POST path bundle lean — the
  // existing-app-facts module pulls Prisma types we don't need here.
  const { getLatestExistingAppFactsForIdea } = await import("@/lib/upgrade-mode/existing-app-facts")
  const facts = await getLatestExistingAppFactsForIdea(idea.id)

  if (!facts) {
    return NextResponse.json({ error: "No scan available yet." }, { status: 404 })
  }

  // Surface a clean DTO — no internal IDs / raw JSON.
  return NextResponse.json({
    scannedAt: facts.scannedAt.toISOString(),
    staleDays: facts.staleDays,
    isStale:   facts.isStale,
    status:    facts.status,
    github:    facts.github
      ? {
        repoFullName:        facts.github.repoFullName,
        defaultBranch:       facts.github.defaultBranch,
        framework:           facts.github.framework,
        primaryLanguage:     facts.github.primaryLanguage,
        packageManager:      facts.github.packageManager,
        hasTypescript:       facts.github.hasTypescript,
        hasPrisma:           facts.github.hasPrisma,
        hasTailwind:         facts.github.hasTailwind,
        dependencyCount:     facts.github.dependencyCount,
        devDependencyCount:  facts.github.devDependencyCount,
        prismaModelNames:    facts.github.prismaModelNames,
        topLevelFolders:     facts.github.topLevelFolders.slice(0, 12),
        ciProviders:         facts.github.ciProviders,
        commitCadenceDays:   facts.github.commitCadenceDays,
      }
      : null,
  })
}
