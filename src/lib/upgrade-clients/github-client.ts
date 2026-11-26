// Concrete GitHubClient — implements the scanner's GitHubClient
// interface against the GitHub REST API using fetch (no SDK deps).
//
// IMPORTANT: this adapter is the LAST mile of the security boundary.
// It MUST refuse paths that match the scanner denylist, even if the
// scanner module already filters them upstream — defence in depth.

import { isPathBlocked } from "../upgrade-scanner/denylist"
import type { GitHubClient } from "../upgrade-scanner/types"
import { getInstallationToken } from "./github-app"

const GH_API = "https://api.github.com"

/** Public-repo (unauthenticated) scan size cap — GitHub reports repo size
 *  in KB; skip anything over 500 MB so an anon scan can't be abused to pull
 *  a huge tree. Installed-app scans are not capped. */
const ANON_MAX_REPO_KB = 500 * 1024

/** Thrown when the unauthenticated GitHub API rate limit (60/hr) is hit, so
 *  the route can surface a "connect the GitHub App for unlimited scans"
 *  upsell instead of a generic failure. */
export class GitHubRateLimitError extends Error {
  constructor() {
    super("GitHub anonymous API rate limit reached (60 requests/hour). Install the GitHub App to scan without limits.")
    this.name = "GitHubRateLimitError"
  }
}

/** Thrown when a public repo exceeds the anon-scan size cap. */
export class GitHubRepoTooLargeError extends Error {
  constructor(sizeKb: number) {
    super(`Repository is too large to scan anonymously (${Math.round(sizeKb / 1024)} MB > 500 MB cap). Install the GitHub App to scan large repos.`)
    this.name = "GitHubRepoTooLargeError"
  }
}

/** A 403 with no remaining quota means rate-limited (vs a real permission
 *  error). GitHub sets x-ratelimit-remaining: 0 in that case. */
function isRateLimited(r: Response): boolean {
  return r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0"
}

interface BuildArgs {
  installationId: string
  repoFullName:   string  // "owner/repo"
}

interface AnonBuildArgs {
  repoFullName: string    // "owner/repo"
}

/** The GitHubClient method bodies, parameterised by auth headers so the
 *  installed-app and anonymous (public-repo) clients share one implementation.
 *  `anon` flips on rate-limit-aware error mapping for the unauthenticated path. */
function makeGitHubClient(owner: string, repo: string, headers: Record<string, string>, anon: boolean): GitHubClient {
  const mapErr = (r: Response, ctx: string) => {
    if (anon && isRateLimited(r)) throw new GitHubRateLimitError()
    throw new Error(`${ctx}: ${r.status}`)
  }
  return {
    async getRepoMeta() {
      const r = await fetch(`${GH_API}/repos/${owner}/${repo}`, { headers })
      if (!r.ok) mapErr(r, "repos")
      const j = await r.json() as {
        full_name: string; default_branch: string; language: string | null
      }
      return {
        fullName:        j.full_name,
        defaultBranch:   j.default_branch,
        primaryLanguage: j.language,
      }
    },

    async getFile(path) {
      // Defence in depth — refuse blocked paths at the adapter layer
      // even though the scanner already pre-filtered them.
      if (isPathBlocked(path).blocked) {
        throw new Error(`getFile: path "${path}" is blocked by denylist`)
      }
      const url = `${GH_API}/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}`
      const r = await fetch(url, { headers })
      if (r.status === 404) return null
      if (!r.ok) mapErr(r, `contents:${path}`)
      const j = await r.json() as { content?: string; encoding?: string; type?: string }
      if (j.type !== "file" || !j.content) return null
      const enc = j.encoding === "base64" ? "base64" : "utf8"
      return Buffer.from(j.content.replace(/\n/g, ""), enc as BufferEncoding).toString("utf8")
    },

    async listTopLevel() {
      // Tree listing — names only, never contents.
      const r = await fetch(`${GH_API}/repos/${owner}/${repo}/contents/`, { headers })
      if (!r.ok) mapErr(r, "contents:root")
      const j = await r.json() as Array<{ name: string }>
      return j.map(e => e.name)
    },

    async getRecentCommitTimestamps(limit) {
      const url = `${GH_API}/repos/${owner}/${repo}/commits?per_page=${Math.min(limit, 100)}`
      const r = await fetch(url, { headers })
      if (!r.ok) mapErr(r, "commits")
      const j = await r.json() as Array<{ commit: { author: { date: string } | null } }>
      return j
        .map(c => c.commit?.author?.date)
        .filter((d): d is string => typeof d === "string")
    },
  } satisfies GitHubClient
}

export async function buildGitHubClient(args: BuildArgs): Promise<GitHubClient> {
  // Mint a fresh installation token for this scan. Tokens last 1 hour;
  // a single scan is well under 1 minute.
  const { token } = await getInstallationToken(args.installationId)

  const [owner, repo] = args.repoFullName.split("/")
  if (!owner || !repo) {
    throw new Error(`buildGitHubClient: invalid repoFullName "${args.repoFullName}"`)
  }

  return makeGitHubClient(owner, repo, {
    Authorization: `Bearer ${token}`,
    Accept:        "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent":  "PlanMySaaS-UpgradeMode",
  }, false)
}

/**
 * Build a GitHubClient for a PUBLIC repo with NO authentication. Used when the
 * founder pasted a public repo URL instead of installing the GitHub App.
 *
 * Subject to GitHub's unauthenticated limits: 60 requests/hour (→
 * GitHubRateLimitError) and a 500 MB repo size cap (→ GitHubRepoTooLargeError).
 * Does a preflight repo-meta fetch to confirm the repo exists, is public, and
 * is within the size cap before any scan reads begin.
 */
export async function buildAnonymousGitHubClient(args: AnonBuildArgs): Promise<GitHubClient> {
  const [owner, repo] = args.repoFullName.split("/")
  if (!owner || !repo) {
    throw new Error(`buildAnonymousGitHubClient: invalid repoFullName "${args.repoFullName}"`)
  }

  const headers = {
    Accept:        "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent":  "PlanMySaaS-UpgradeMode",
  }

  // Preflight: existence + public + rate-limit + size cap, before scan reads.
  const meta = await fetch(`${GH_API}/repos/${owner}/${repo}`, { headers })
  if (isRateLimited(meta)) throw new GitHubRateLimitError()
  if (meta.status === 404) throw new Error("Repository not found, or it is private. Public-repo scanning only works on public repositories — install the GitHub App for private repos.")
  if (!meta.ok) throw new Error(`Could not read repository metadata (GitHub returned ${meta.status}).`)
  const sizeKb = (await meta.json() as { size?: number }).size ?? 0
  if (sizeKb > ANON_MAX_REPO_KB) throw new GitHubRepoTooLargeError(sizeKb)

  return makeGitHubClient(owner, repo, headers, true)
}
