// Public types for the Upgrade Scanner module.
//
// These types form the open-source contract: anything a provider scanner
// returns MUST be expressible as `ScanResult` and accompanied by a full
// `ScanLogEntry[]` so the user can audit every read/skip decision.
//
// 2026-05-16 — Vercel provider removed (Coolify-only platform, see
// providers/README.md). Deploy/hosting facts that used to come from Vercel
// are now derived from GitHub (Dockerfile, CI config, framework detection)
// and an optional URL probe (Stage G.3). Pre-removal types live at
// _local-archive/vercel-removal-2026-05-16/ for reference.

export type ProviderId = "github" | "url-probe"

export type ScanStatus = "ok" | "partial" | "failed"

// ─── Per-provider derived facts ───────────────────────────────────────
//
// Only DERIVED facts ever cross the boundary into our DB. Raw API
// responses are processed in-memory and discarded; nothing with the
// shape of a token, secret, env value, log, or row of user data is
// included here, by construction.

// 2026-05-16 — URL probe provider added. Optional, runs against the
// user's live product URL (HEAD + first 64KB of GET). No sub-resource
// fetching, no link following beyond one redirect chain (max 3 hops).
export interface UrlProbeFacts {
  url:                 string                     // canonical URL probed
  status:              number                     // final HTTP status after redirects
  redirectChain:       string[]                   // empty if no redirects
  responseTimeMs:      number                     // total wall-clock for HEAD+GET
  server:              string | null              // Server response header
  poweredBy:           string | null              // X-Powered-By (often the framework)
  framework:           string | null              // derived: "next" | "astro" | "nuxt" | "remix" | …
  title:               string | null              // <title>, ≤120 chars
  description:         string | null              // og:description or meta description, ≤200 chars
  htmlBytes:           number | null              // size of GET response body (capped at 64KB)
}

export interface GitHubFacts {
  repoFullName:        string                    // "owner/repo"
  defaultBranch:       string
  primaryLanguage:     string | null             // from GitHub's stats
  framework:           string | null             // derived: "next" | "remix" | "svelte-kit" | …
  hasPrisma:           boolean
  hasTypescript:       boolean
  hasTailwind:         boolean
  packageManager:      "npm" | "pnpm" | "yarn" | "bun" | null
  topLevelFolders:     string[]                  // first level only
  ciProviders:         string[]                  // ["github-actions", "circle-ci"] — file names only
  dependencyCount:     number
  devDependencyCount:  number
  prismaModelNames:    string[]                  // names only, never field types/relations
  readmeWordCount:     number | null
  commitCadenceDays:   number | null             // mean days between commits over last 30
}

export interface ProviderFact {
  provider: ProviderId
  facts:    GitHubFacts | UrlProbeFacts
}

// ─── Scan log ────────────────────────────────────────────────────────
//
// Every read/skip decision the scanner makes is recorded here. The user
// can inspect this log live during a scan and after, so trust is
// observable, not just promised.

export type ScanAction = "read" | "skip" | "redact" | "error"

export interface ScanLogEntry {
  ts:       string                                // ISO 8601
  provider: ProviderId
  target:   string                                // "package.json" | "field: env.value"
  action:   ScanAction
  reason?:  string                                // for skip/redact: the rule that fired
}

export interface ScanResult {
  status:   ScanStatus
  facts:    ProviderFact[]
  log:      ScanLogEntry[]
  errors:   string[]                              // human-readable, no secrets
  startedAt: string
  finishedAt: string
}

// ─── Provider client interface ───────────────────────────────────────
//
// Scanners DO NOT take API keys/tokens as inputs — they take an already-
// authed thin client. This way, the OAuth/credential layer lives in
// /src/app/api/upgrade/* and the scanner module stays free of any code
// that touches credentials. Easier to open-source, easier to audit.

export interface GitHubClient {
  // Returns raw bytes of a specific path. May throw if file is missing.
  // Implementations MUST refuse to fetch paths blocked by the scanner's
  // denylist (the scanner double-checks before calling this).
  getFile(path: string): Promise<string | null>
  listTopLevel(): Promise<string[]>
  getRepoMeta(): Promise<{
    fullName:       string
    defaultBranch:  string
    primaryLanguage: string | null
  }>
  getRecentCommitTimestamps(limit: number): Promise<string[]>
}
