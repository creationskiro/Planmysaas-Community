// POST /api/projects/[id]/upgrade/scan
//
// Triggers a scan across all active ProviderConnection rows on this
// project. Body (optional):
//   { repoFullName?: string }
//
// If a provider has multiple potential targets (a GitHub install with
// 5 repos), the user must specify which one to scan. We refuse to guess.
//
// 2026-05-16 — Vercel provider removed. Existing rows with
// provider="vercel" (legacy from before the Coolify migration) are
// silently ignored here; a follow-up cleanup migration will revoke them.
// Hosting metadata that used to come from Vercel is now derived from
// GitHub (Dockerfile, framework detection) and an optional URL probe.

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { requireProjectCapability } from "@/lib/project-guard"
import { decryptJson } from "@/lib/upgrade-keystore/crypto"
import { runScan } from "@/lib/upgrade-scanner"
import type { ScanLogEntry } from "@/lib/upgrade-scanner"
import { summariseLog } from "@/lib/upgrade-scanner"
import { buildGitHubClient, buildAnonymousGitHubClient, GitHubRateLimitError, GitHubRepoTooLargeError } from "@/lib/upgrade-clients/github-client"

export const maxDuration = 60

interface ScanBody {
  repoFullName?: string
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireProjectCapability(params, "canRunAI")
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  let body: ScanBody = {}
  try { body = await req.json() } catch { /* allow empty body */ }

  const connections = await db.providerConnection.findMany({
    where: { projectId: project.id, status: "active" },
  })
  // Filter out legacy Vercel connections silently. They'll be revoked
  // by a follow-up cleanup migration; until then, just don't honour them.
  const githubConnections = connections.filter((c) => c.provider === "github")
  if (githubConnections.length === 0) {
    return NextResponse.json(
      { error: "No active GitHub connection. Connect a repo first." },
      { status: 400 },
    )
  }

  // ── Build provider clients from stored credentials ──────────────
  const log: ScanLogEntry[] = []
  const usedConnectionIds: string[] = []
  let githubClient: Awaited<ReturnType<typeof buildGitHubClient>> | undefined

  for (const conn of githubConnections) {
    let cred: { kind?: string; installationId?: string; repoUrl?: string }
    try {
      cred = decryptJson(conn.credentialEnc)
    } catch {
      return NextResponse.json({ error: "Failed to decrypt connection credential." }, { status: 500 })
    }

    // Public-repo connection (migrated from a kind="upgrade" Idea at promote
    // time) — re-scan over the unauthenticated GitHub API. repoFullName comes
    // from the stored public URL, not the request body.
    if (cred.kind === "public-repo") {
      const m = (cred.repoUrl ?? "").match(/github\.com\/([^/\s]+)\/([^/\s?#]+?)(?:\.git)?\/?$/i)
      if (!m) {
        return NextResponse.json({ error: "Stored public repo URL is invalid — reconnect the repo." }, { status: 400 })
      }
      try {
        githubClient = await buildAnonymousGitHubClient({ repoFullName: `${m[1]}/${m[2]}` })
        usedConnectionIds.push(conn.id)
      } catch (e: any) {
        if (e instanceof GitHubRateLimitError)    return NextResponse.json({ error: e.message, code: "github_rate_limit" }, { status: 429 })
        if (e instanceof GitHubRepoTooLargeError) return NextResponse.json({ error: e.message, code: "repo_too_large" }, { status: 413 })
        return NextResponse.json({ error: e?.message ?? "Failed to access the public repository." }, { status: 400 })
      }
      continue
    }

    if (!body.repoFullName) {
      return NextResponse.json(
        { error: "repoFullName required when a GitHub connection is active." },
        { status: 400 },
      )
    }
    if (!cred.installationId) {
      return NextResponse.json({ error: "Connection has no installation token." }, { status: 500 })
    }
    try {
      githubClient = await buildGitHubClient({
        installationId: cred.installationId,
        repoFullName:   body.repoFullName,
      })
      usedConnectionIds.push(conn.id)
    } catch (e: any) {
      return NextResponse.json({ error: `Failed to initialise GitHub client: ${e?.message ?? "unknown"}` }, { status: 500 })
    }
  }

  // ── Run the scan ────────────────────────────────────────────────
  const result = await runScan({ github: githubClient })
  // Merge any log entries that were emitted by the runScan call (it has
  // its own internal log array). We persist the merged set.
  log.push(...result.log)
  const counts = summariseLog(log)

  // ── Persist the run + per-entry log + bump connection.lastScanAt ─
  let run
  try {
    run = await db.$transaction(async tx => {
      const created = await tx.upgradeScanRun.create({
        data: {
          projectId:  project.id,
          status:     result.status,
          factsJson:  result.facts as any,
          errors:     result.errors,
          logCounts:  counts as any,
          startedAt:  new Date(result.startedAt),
          finishedAt: new Date(result.finishedAt),
          connections: { connect: usedConnectionIds.map(id => ({ id })) },
        },
      })
      if (log.length > 0) {
        await tx.upgradeScanLogEntry.createMany({
          data: log.map(e => ({
            runId:    created.id,
            ts:       new Date(e.ts),
            provider: e.provider,
            target:   e.target,
            action:   e.action,
            reason:   e.reason ?? null,
          })),
        })
      }
      await tx.providerConnection.updateMany({
        where: { id: { in: usedConnectionIds } },
        data:  { lastScanAt: new Date() },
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
