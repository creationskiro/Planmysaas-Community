/**
 * Environment-variable helpers — fail-fast on missing security-critical
 * configuration. The codebase used to scatter `process.env.X ?? ""` (or
 * worse, `?? "secret"`) across crypto/auth code, which silently allowed
 * forged tokens whenever an env var went missing in any environment
 * (rollback, staging, Docker misconfig).
 *
 * **Rule (ARCHITECTURE.md §8.3): every secret used for HMAC, JWT signing,
 * cookie signing, or webhook auth MUST go through `requireSecret()` —
 * NEVER a literal-string fallback.**
 *
 * URL-style fallbacks like `process.env.APP_URL ?? "http://localhost:3000"`
 * are NOT covered by this rule — those are dev convenience defaults, not
 * security-critical.
 */

const MIN_SECRET_LENGTH = 16

/**
 * Read a required environment variable. Throws clearly if missing or empty.
 * Use for any non-secret config that the route genuinely cannot run without
 * (e.g. DATABASE_URL).
 */
export function requireEnv(name: string): string {
  const v = process.env[name]
  if (typeof v !== "string" || v.length === 0) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return v
}

/**
 * Read a required SECRET (HMAC key, JWT signing key, webhook auth token,
 * etc). Enforces a minimum length so a footgun like
 * `JWT_SECRET=a` (single char) blows up at boot rather than silently
 * accepting forged tokens.
 *
 * Always call at MODULE TOP-LEVEL so the import fails loudly on missing
 * config — Next.js will surface a 500 with the error message on first
 * request to any route that depends on the affected module, instead of
 * letting a request slip through with a forgeable signature.
 */
export function requireSecret(name: string, minLength: number = MIN_SECRET_LENGTH): string {
  const v = process.env[name]
  if (typeof v !== "string" || v.length < minLength) {
    throw new Error(
      `${name} is missing or too short (need ≥${minLength} chars). ` +
      `Set a strong random value in .env.local and the production environment. ` +
      `NEVER fall back to a hardcoded literal — that ships the signing key in source.`
    )
  }
  return v
}
