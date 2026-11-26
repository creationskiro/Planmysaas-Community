// Hardcoded denylist for the Upgrade Scanner. This file is the security
// boundary — every read/skip decision routes through `isPathBlocked` or
// `isFieldBlocked`. Reviewed and unit-tested.
//
// RULE: any change to this file requires a corresponding test in
// __tests__/denylist.test.ts. The test suite enforces that the canonical
// blocked patterns stay blocked, so a future contributor cannot loosen
// the boundary by accident.
//
// The matchers are intentionally permissive (false positives > false
// negatives). Better to skip a harmless file named "key-takeaways.md"
// than to read a real "production-key.json".

// ─── Path patterns we NEVER read ─────────────────────────────────────

export const BLOCKED_PATH_PATTERNS: readonly RegExp[] = [
  // .env in any form
  /(^|\/)\.env(\..+)?$/i,
  /(^|\/)env\.(local|production|preview|development)(\..+)?$/i,

  // Common secret file names
  /(^|\/)secrets?(\..+)?$/i,
  /(^|\/)credentials?(\..+)?$/i,
  /(^|\/).*\.secrets?\..+$/i,
  /(^|\/)config\.(local|secret|prod|production)\..+$/i,

  // Crypto material
  /\.(pem|key|p12|pfx|crt|cer|der|jks|keystore|asc|gpg)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,

  // Cloud provider credentials
  /(^|\/)\.aws\//i,
  /(^|\/)\.gcloud\//i,
  /(^|\/)\.kube\//i,
  /(^|\/)\.ssh\//i,
  /(^|\/)\.netrc$/i,
  /(^|\/)\.npmrc$/i,         // contains auth tokens
  /(^|\/)\.pypirc$/i,
  /(^|\/)gha-creds.*\.json$/i,

  // Stripe / payment / OAuth client manifests
  /(^|\/)stripe[-_].*\.json$/i,
  /(^|\/)oauth[-_].*\.json$/i,
  /(^|\/)firebase[-_].*\.json$/i,
  /(^|\/)serviceaccount.*\.json$/i,
  /(^|\/)service-account.*\.json$/i,

  // Build/runtime logs (frequent secret leak vector)
  /\.log$/i,
  /(^|\/)logs?\//i,
  /(^|\/)build-output\//i,
  /(^|\/)\.next\/(?!standalone$)/i,           // skip build artefacts; standalone manifest is safe
  /(^|\/)\.vercel\//i,

  // Lockfiles for password managers / vaults
  /\.kdbx?$/i,
  /\.1pif$/i,
  /(^|\/)vault\.(json|yml|yaml)$/i,

  // Database dumps (may include hashes / row data)
  /\.(sql|dump|bak|sqlite|sqlite3|db)$/i,
] as const

// ─── Field-name patterns we NEVER persist (and redact in-memory) ────

export const BLOCKED_FIELD_PATTERNS: readonly RegExp[] = [
  /password/i,
  /passwd/i,
  /secret/i,
  /token/i,
  /api[-_]?key/i,
  /access[-_]?key/i,
  /private[-_]?key/i,
  /client[-_]?secret/i,
  /auth(orization)?$/i,
  /bearer$/i,
  /session[-_]?id/i,
  /cookie$/i,
  /credential/i,
  /salt$/i,
  /hash$/i,
  /signature$/i,
  /jwt$/i,
  /(^|_)pwd$/i,
  /(^|_)pin$/i,
] as const

// ─── Public API ──────────────────────────────────────────────────────

export interface BlockMatch {
  blocked: boolean
  rule:    string | null              // human-readable rule that fired
}

export function isPathBlocked(path: string): BlockMatch {
  if (!path) return { blocked: false, rule: null }
  for (const pat of BLOCKED_PATH_PATTERNS) {
    if (pat.test(path)) {
      return { blocked: true, rule: `path matches ${pat.source}` }
    }
  }
  return { blocked: false, rule: null }
}

export function isFieldBlocked(fieldName: string): BlockMatch {
  if (!fieldName) return { blocked: false, rule: null }
  for (const pat of BLOCKED_FIELD_PATTERNS) {
    if (pat.test(fieldName)) {
      return { blocked: true, rule: `field name matches ${pat.source}` }
    }
  }
  return { blocked: false, rule: null }
}

// ─── Allowlist for paths we actually want to read ───────────────────
//
// We don't enforce this strictly — the denylist is the security
// boundary. The allowlist is here so the scanner is auditable: "these
// are literally the only paths we ever ASK the provider for."

export const GITHUB_ALLOWED_PATHS: readonly string[] = [
  "package.json",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  "tsconfig.json",
  "prisma/schema.prisma",
  "README.md",
  "readme.md",
  "Readme.md",
  "tailwind.config.js",
  "tailwind.config.ts",
  "next.config.js",
  "next.config.mjs",
  "next.config.ts",
  "vite.config.ts",
  "svelte.config.js",
  "remix.config.js",
  "astro.config.mjs",
  "vercel.json",
  "netlify.toml",
] as const
