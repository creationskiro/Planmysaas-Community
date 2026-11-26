// GitHub provider scanner. Reads ONLY the allowlisted manifest files and
// derives high-level stack facts. Never reads source code, never reads
// .env, never reads issues/PRs/logs.
//
// The actual auth (GitHub App installation token) is handled by the
// /api/upgrade route layer. This module accepts an already-authed
// `GitHubClient` so it can be unit-tested with a fake.

import { GITHUB_ALLOWED_PATHS, isPathBlocked } from "../denylist"
import { redactWithCount } from "../redact"
import { logError, logRead, logSkip } from "../scan-log"
import type { GitHubClient, GitHubFacts, ScanLogEntry } from "../types"

export async function scanGitHub(
  client: GitHubClient,
  log:    ScanLogEntry[],
): Promise<GitHubFacts | null> {
  let meta
  try {
    meta = await client.getRepoMeta()
    logRead(log, "github", "repo:meta")
  } catch (e: any) {
    logError(log, "github", "repo:meta", e?.message ?? "fetch failed")
    return null
  }

  // ── Read manifest files (allowlisted, double-checked against denylist)
  const manifests: Record<string, string | null> = {}
  for (const path of GITHUB_ALLOWED_PATHS) {
    const block = isPathBlocked(path)
    if (block.blocked) {
      // Should never happen since the allowlist is curated, but the
      // double-check makes the boundary auditable.
      logSkip(log, "github", path, block.rule ?? "denylist")
      continue
    }
    try {
      const content = await client.getFile(path)
      if (content === null) continue
      logRead(log, "github", path)
      manifests[path] = content
    } catch (e: any) {
      logError(log, "github", path, e?.message ?? "fetch failed")
    }
  }

  // ── Top-level folder listing (names only)
  let topLevelFolders: string[] = []
  try {
    topLevelFolders = await client.listTopLevel()
    logRead(log, "github", "tree:top-level")
  } catch (e: any) {
    logError(log, "github", "tree:top-level", e?.message ?? "fetch failed")
  }

  // ── Commit cadence (timestamps only, no messages/authors)
  let cadence: number | null = null
  try {
    const ts = await client.getRecentCommitTimestamps(30)
    logRead(log, "github", "commits:timestamps")
    cadence = computeMeanCadenceDays(ts)
  } catch (e: any) {
    logError(log, "github", "commits:timestamps", e?.message ?? "fetch failed")
  }

  // ── Derive
  const pkgRaw = manifests["package.json"]
  const pkg = pkgRaw ? safeJsonParse(pkgRaw) : null
  if (pkg) {
    // Even though package.json fields are deps/scripts, run it through
    // the redactor in case someone's package.json carries weird custom
    // fields like "stripeKey": "..." (yes, this happens).
    redactWithCount(pkg, "github", log)
  }

  const deps = pkg?.dependencies ?? {}
  const devDeps = pkg?.devDependencies ?? {}

  const framework = deriveFramework(deps, manifests)
  const packageManager = derivePackageManager(manifests, topLevelFolders, pkg)
  const hasPrisma = "prisma" in deps || "@prisma/client" in deps || "prisma/schema.prisma" in manifests
  const hasTypescript = "typescript" in devDeps || "typescript" in deps || "tsconfig.json" in manifests
  const hasTailwind = "tailwindcss" in deps || "tailwindcss" in devDeps
  const ciProviders = deriveCi(topLevelFolders, manifests)
  const prismaModelNames = manifests["prisma/schema.prisma"]
    ? extractPrismaModelNames(manifests["prisma/schema.prisma"]!)
    : []

  // README is read for word count only — content is never persisted.
  const readmeRaw = manifests["README.md"] ?? manifests["readme.md"] ?? manifests["Readme.md"] ?? null
  const readmeWordCount = readmeRaw
    ? readmeRaw.trim().split(/\s+/).filter(Boolean).length
    : null

  return {
    repoFullName:        meta.fullName,
    defaultBranch:       meta.defaultBranch,
    primaryLanguage:     meta.primaryLanguage,
    framework,
    hasPrisma,
    hasTypescript,
    hasTailwind,
    packageManager,
    topLevelFolders:     topLevelFolders.filter(f => !isPathBlocked(f).blocked).slice(0, 50),
    ciProviders,
    dependencyCount:     Object.keys(deps).length,
    devDependencyCount:  Object.keys(devDeps).length,
    prismaModelNames,
    readmeWordCount,
    commitCadenceDays:   cadence,
  }
}

// ─── Derivation helpers ──────────────────────────────────────────────

function deriveFramework(
  deps: Record<string, string>,
  manifests: Record<string, string | null>,
): string | null {
  if ("next" in deps || manifests["next.config.js"] || manifests["next.config.mjs"] || manifests["next.config.ts"]) return "next"
  if ("@remix-run/react" in deps || manifests["remix.config.js"]) return "remix"
  if ("@sveltejs/kit" in deps || manifests["svelte.config.js"]) return "sveltekit"
  if ("astro" in deps || manifests["astro.config.mjs"]) return "astro"
  if ("nuxt" in deps) return "nuxt"
  if ("vite" in deps && manifests["vite.config.ts"]) return "vite"
  if ("react" in deps) return "react"
  return null
}

function derivePackageManager(
  manifests: Record<string, string | null>,
  topLevel: string[],
  pkg: any,
): "npm" | "pnpm" | "yarn" | "bun" | null {
  if (pkg?.packageManager) {
    const pm = String(pkg.packageManager).split("@")[0]
    if (pm === "npm" || pm === "pnpm" || pm === "yarn" || pm === "bun") return pm
  }
  if (manifests["pnpm-lock.yaml"]) return "pnpm"
  if (manifests["yarn.lock"]) return "yarn"
  if (manifests["bun.lockb"]) return "bun"
  if (manifests["package-lock.json"]) return "npm"
  if (topLevel.includes("pnpm-lock.yaml")) return "pnpm"
  return null
}

function deriveCi(topLevel: string[], manifests: Record<string, string | null>): string[] {
  const ci: string[] = []
  if (topLevel.includes(".github")) ci.push("github-actions")
  if (manifests["vercel.json"] || topLevel.includes(".vercel")) ci.push("vercel")
  if (manifests["netlify.toml"]) ci.push("netlify")
  return ci
}

function extractPrismaModelNames(schema: string): string[] {
  // Names only. We never persist field types or relations.
  const names: string[] = []
  const re = /^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/gm
  let m
  while ((m = re.exec(schema)) !== null) names.push(m[1])
  return names
}

function computeMeanCadenceDays(timestamps: string[]): number | null {
  if (timestamps.length < 2) return null
  const sorted = [...timestamps].sort()
  const gaps: number[] = []
  for (let i = 1; i < sorted.length; i++) {
    const a = new Date(sorted[i - 1]).getTime()
    const b = new Date(sorted[i]).getTime()
    if (Number.isFinite(a) && Number.isFinite(b) && b > a) {
      gaps.push((b - a) / (1000 * 60 * 60 * 24))
    }
  }
  if (gaps.length === 0) return null
  const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length
  return Math.round(mean * 10) / 10
}

function safeJsonParse(raw: string): any | null {
  try { return JSON.parse(raw) } catch { return null }
}
