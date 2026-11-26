// GitHub App authentication.
//
// GitHub Apps don't use traditional OAuth tokens. Auth flow:
//   1. User installs the app on their org/account, picks repos
//   2. GitHub redirects back with installation_id (we store this)
//   3. To make API calls: server signs a 10-minute JWT with the App's
//      private key (RS256), POSTs to /app/installations/{id}/access_tokens,
//      gets a 1-hour installation token
//   4. Use installation token in `Authorization: Bearer ...` for API calls
//
// We never store the installation token — it's short-lived and we mint
// fresh ones on each scan. Only the installation_id (a small int) is
// persisted in ProviderConnection.externalId.

import { createSign } from "node:crypto"

const GH_API = "https://api.github.com"

interface AppEnv {
  appId:        string
  privateKey:   string
}

function loadAppEnv(): AppEnv {
  const appId = process.env.GITHUB_APP_ID
  let   pk    = process.env.GITHUB_APP_PRIVATE_KEY
  if (!appId || !pk) {
    throw new Error(
      "GitHub App not configured. Set GITHUB_APP_ID + GITHUB_APP_PRIVATE_KEY (PEM, " +
      "newlines escaped as \\n in .env)."
    )
  }
  // Vercel and most env-loaders escape newlines as literal \n. Reverse it
  // so the PEM parser sees real line breaks.
  if (pk.includes("\\n")) pk = pk.replace(/\\n/g, "\n")
  return { appId, privateKey: pk }
}

// ─── App-level JWT (lasts 10 min) ────────────────────────────────────

function base64url(buf: Buffer): string {
  return buf.toString("base64").replace(/=+$/g, "").replace(/\+/g, "-").replace(/\//g, "_")
}

export function signAppJwt(): string {
  const { appId, privateKey } = loadAppEnv()
  const now = Math.floor(Date.now() / 1000)
  // GitHub recommends iat 60s in the past to absorb clock skew.
  const header  = { alg: "RS256", typ: "JWT" }
  const payload = { iat: now - 60, exp: now + 9 * 60, iss: appId }

  const headerB64  = base64url(Buffer.from(JSON.stringify(header)))
  const payloadB64 = base64url(Buffer.from(JSON.stringify(payload)))
  const signingInput = `${headerB64}.${payloadB64}`

  const signer = createSign("RSA-SHA256")
  signer.update(signingInput)
  signer.end()
  const signature = base64url(signer.sign(privateKey))

  return `${signingInput}.${signature}`
}

// ─── Installation token (lasts 1 hour) ───────────────────────────────

export interface InstallationTokenResult {
  token:     string
  expiresAt: string
}

export async function getInstallationToken(installationId: string): Promise<InstallationTokenResult> {
  const jwt = signAppJwt()
  const res = await fetch(`${GH_API}/app/installations/${encodeURIComponent(installationId)}/access_tokens`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jwt}`,
      Accept:        "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent":  "PlanMySaaS-UpgradeMode",
    },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(`installation-token: ${res.status} ${sanitise(text)}`)
  }
  const body = await res.json() as { token: string; expires_at: string }
  return { token: body.token, expiresAt: body.expires_at }
}

// ─── Installation lookup (for connect callback) ──────────────────────
//
// After the user finishes the install flow, GitHub redirects with just
// an installation_id. We hit the App API to fetch the install metadata
// (account login + selected repos) so we can show the user what they
// just connected before any scan runs.

export interface InstallationMeta {
  account: {
    login: string
    type:  "User" | "Organization"
  }
  repositorySelection: "all" | "selected"
  repositories: Array<{ id: number; fullName: string; defaultBranch: string | null }>
}

export async function fetchInstallationMeta(installationId: string): Promise<InstallationMeta> {
  const { token } = await getInstallationToken(installationId)

  // /installation/repositories needs the installation token, not the JWT.
  const res = await fetch(`${GH_API}/installation/repositories?per_page=100`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept:        "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent":  "PlanMySaaS-UpgradeMode",
    },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(`installation-repos: ${res.status} ${sanitise(text)}`)
  }
  const body = await res.json() as {
    repository_selection: "all" | "selected"
    repositories: Array<{
      id:             number
      full_name:      string
      default_branch: string | null
      owner:          { login: string; type: string }
    }>
  }

  // Fetch installation row separately to get the account info reliably.
  const jwt = signAppJwt()
  const instRes = await fetch(`${GH_API}/app/installations/${encodeURIComponent(installationId)}`, {
    headers: {
      Authorization: `Bearer ${jwt}`,
      Accept:        "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent":  "PlanMySaaS-UpgradeMode",
    },
  })
  if (!instRes.ok) {
    const text = await instRes.text().catch(() => "")
    throw new Error(`installation-meta: ${instRes.status} ${sanitise(text)}`)
  }
  const inst = await instRes.json() as { account: { login: string; type: string } }

  return {
    account: {
      login: inst.account.login,
      type:  inst.account.type === "Organization" ? "Organization" : "User",
    },
    repositorySelection: body.repository_selection,
    repositories: body.repositories.map(r => ({
      id:            r.id,
      fullName:      r.full_name,
      defaultBranch: r.default_branch,
    })),
  }
}

// Strip query strings + bearer tokens from upstream error bodies before
// they ever land in our error-message chain. Matches the same hygiene
// the scanner module uses for ScanResult.errors.
function sanitise(s: string): string {
  return s
    .replace(/\?[^\s]+/g, "?[redacted]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [redacted]")
    .replace(/(?:token|key|secret)[=:]\s*"?[A-Za-z0-9._\-]+"?/gi, "[redacted]")
    .slice(0, 500)
}
