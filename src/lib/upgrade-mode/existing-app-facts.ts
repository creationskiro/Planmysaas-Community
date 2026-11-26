// ExistingAppFacts — flattened, normalised view of the latest UpgradeScanRun
// for a project. Single source of truth that AI generators consume to
// produce upgrade-aware output (KEEP / MODIFY / ADD / DEPRECATE chips
// instead of greenfield-default).
//
// Why this lives in `upgrade-mode/` and not `upgrade-scanner/`:
//   · upgrade-scanner/ is the open-source security boundary — it should
//     have zero dependencies on Prisma or app code so it stays auditable
//     in isolation
//   · upgrade-mode/ is where we apply scanner output INSIDE the app —
//     fetches from DB, normalises into a generator-friendly shape, owns
//     staleness logic
//
// Every field on ExistingAppFacts is OPTIONAL — generators must work
// when the user hasn't connected a provider for that signal.

import { db } from "@/lib/db"
import type { GitHubFacts, ProviderFact } from "@/lib/upgrade-scanner/types"

// 2026-05-16 — Vercel provider removed when the platform migrated to
// Coolify. The `vercel?` block on ExistingAppFacts is gone; downstream
// generators that branched on facts.vercel no longer get that signal.
// Stage G.3 introduces a URL probe provider for the equivalent "what's
// the live product look like" facts; until then, hosting metadata is
// derived from GitHub (Dockerfile, framework configs) alone.

export interface ExistingAppFacts {
  // ── Provenance (so generators can hint at staleness in output) ─────
  scannedAt:     Date
  scanRunId:     string
  status:        "ok" | "partial" | "failed"
  staleDays:     number                          // days since this scan finished
  isStale:       boolean                         // true if > 30 days old

  // ── GitHub-derived (only when github connection scanned) ───────────
  github?: {
    repoFullName:        string
    defaultBranch:       string
    framework:           string | null           // "next" | "remix" | "sveltekit" | …
    primaryLanguage:     string | null
    packageManager:      "npm" | "pnpm" | "yarn" | "bun" | null
    hasTypescript:       boolean
    hasPrisma:           boolean
    hasTailwind:         boolean
    dependencyCount:     number
    devDependencyCount:  number
    prismaModelNames:    string[]
    topLevelFolders:     string[]
    ciProviders:         string[]
    commitCadenceDays:   number | null
  }
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Returns the latest scan facts for a project, or null if the project
 * has never run a scan (greenfield case). Defensive: returns null on
 * any DB error or malformed factsJson rather than throwing — generators
 * MUST work when this returns null.
 */
export async function getLatestExistingAppFacts(
  projectId: string,
): Promise<ExistingAppFacts | null> {
  return loadLatestFactsImpl({ projectId })
}

/**
 * Idea-side counterpart for kind=upgrade ideas. The scanner writes
 * UpgradeScanRun rows with ideaId set during the intake flow; this loader
 * reads the latest one so idea-validation prompts can ground their output
 * in real scan facts (framework, prisma models, commit cadence) instead
 * of guessing from metadata. 2026-05-30 addition to wire scanner output
 * into the V3 upgrade pipeline.
 */
export async function getLatestExistingAppFactsForIdea(
  ideaId: string,
): Promise<ExistingAppFacts | null> {
  return loadLatestFactsImpl({ ideaId })
}

async function loadLatestFactsImpl(
  where: { projectId?: string; ideaId?: string },
): Promise<ExistingAppFacts | null> {
  let run
  try {
    run = await db.upgradeScanRun.findFirst({
      where,
      orderBy:  { createdAt: "desc" },
      select: {
        id:         true,
        status:     true,
        factsJson:  true,
        finishedAt: true,
      },
    })
  } catch {
    // DB hiccup — generators should treat as "no scan" not crash.
    return null
  }
  if (!run) return null

  const facts = parseFactsJson(run.factsJson)
  if (!facts) return null

  const scannedAt = run.finishedAt ?? new Date()
  const staleDays = daysBetween(scannedAt, new Date())

  return {
    scannedAt,
    scanRunId: run.id,
    status:    run.status as ExistingAppFacts["status"],
    staleDays,
    isStale:   staleDays > 30,
    github:    extractGithub(facts),
  }
}

/**
 * Convenience: tells callers whether a project HAS upgrade context
 * available without paying for the full fetch + parse. Cheap (just a
 * count on the indexed `projectId + createdAt` query).
 */
export async function hasExistingAppFacts(projectId: string): Promise<boolean> {
  try {
    const n = await db.upgradeScanRun.count({ where: { projectId } })
    return n > 0
  } catch {
    return false
  }
}

// ─── Internals ───────────────────────────────────────────────────────

function parseFactsJson(raw: unknown): ProviderFact[] | null {
  if (!Array.isArray(raw)) return null
  // Defensive cast — every entry must have provider + facts
  const ok = raw.every((f: any) => f && typeof f === "object" && "provider" in f && "facts" in f)
  return ok ? (raw as ProviderFact[]) : null
}

function extractGithub(facts: ProviderFact[]): ExistingAppFacts["github"] {
  const f = facts.find(p => p.provider === "github")?.facts as GitHubFacts | undefined
  if (!f) return undefined
  return {
    repoFullName:        f.repoFullName,
    defaultBranch:       f.defaultBranch,
    framework:           f.framework,
    primaryLanguage:     f.primaryLanguage,
    packageManager:      f.packageManager,
    hasTypescript:       f.hasTypescript,
    hasPrisma:           f.hasPrisma,
    hasTailwind:         f.hasTailwind,
    dependencyCount:     f.dependencyCount,
    devDependencyCount:  f.devDependencyCount,
    prismaModelNames:    f.prismaModelNames ?? [],
    topLevelFolders:     f.topLevelFolders ?? [],
    ciProviders:         f.ciProviders ?? [],
    commitCadenceDays:   f.commitCadenceDays,
  }
}

function daysBetween(a: Date, b: Date): number {
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24)))
}

// ─── Prompt-fragment helper ──────────────────────────────────────────
//
// Generators call `formatExistingAppForPrompt(facts)` to get a labelled
// text block they can append after the project context. Centralised so
// every generator sees the SAME framing — no copy-paste drift in how
// scan facts are described to the model.

export function formatExistingAppForPrompt(facts: ExistingAppFacts | null): string {
  if (!facts) return ""

  const lines: string[] = [
    ``,
    `── EXISTING APP CONTEXT (live scan) ─────────────────────────`,
    `Scanned:           ${facts.scannedAt.toISOString().slice(0, 10)} (${facts.staleDays}d ago${facts.isStale ? " — STALE, recommend re-scan" : ""})`,
    `Scan status:       ${facts.status}`,
  ]

  if (facts.github) {
    const g = facts.github
    lines.push(``, `GitHub repo:       ${g.repoFullName} (default branch: ${g.defaultBranch})`)
    if (g.framework)        lines.push(`Detected framework: ${g.framework}`)
    if (g.primaryLanguage)  lines.push(`Primary language:  ${g.primaryLanguage}`)
    if (g.packageManager)   lines.push(`Package manager:   ${g.packageManager}`)
    lines.push(`TypeScript:        ${g.hasTypescript ? "yes" : "no"} · Prisma: ${g.hasPrisma ? "yes" : "no"} · Tailwind: ${g.hasTailwind ? "yes" : "no"}`)
    lines.push(`Dependencies:      ${g.dependencyCount} runtime + ${g.devDependencyCount} dev`)
    if (g.prismaModelNames.length > 0) lines.push(`Existing Prisma models: ${g.prismaModelNames.join(", ")}`)
    if (g.topLevelFolders.length > 0)  lines.push(`Top-level folders: ${g.topLevelFolders.slice(0, 12).join(", ")}`)
    if (g.ciProviders.length > 0)      lines.push(`CI providers:      ${g.ciProviders.join(", ")}`)
    if (g.commitCadenceDays != null)   lines.push(`Commit cadence:    ${g.commitCadenceDays} days between commits (recent)`)
  }

  // The instruction to the model — this is the load-bearing line that
  // turns a recipe-style greenfield prompt into a delta-aware upgrade
  // prompt. Every consumer generator should append its own additional
  // upgrade-mode rules below this.
  lines.push(``,
    `UPGRADE-MODE DIRECTIVE:`,
    `This project ALREADY EXISTS as a deployed application. Treat the facts above`,
    `as ground truth about what is built today. For every architectural decision,`,
    `feature, model, or prompt you produce:`,
    `  · KEEP what is working and matches the v2 goal`,
    `  · MODIFY what exists but needs to evolve (cite the specific module/file/route)`,
    `  · ADD only what is genuinely missing for the v2 goal`,
    `  · DEPRECATE what should be removed before v2 ships`,
    `Never propose a greenfield rewrite. Never suggest tech the project already uses`,
    `as if it were new. Reference existing Prisma model names + folder paths when`,
    `recommending changes — those are the names the user's IDE search will hit.`,
  )

  return lines.join("\n")
}
