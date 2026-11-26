/**
 * Helpers for /r/[token] public share route
 * ───────────────────────────────────────────────────────────────────────────
 * Cookie-based password gate. Once a viewer enters the right password,
 * we set a signed cookie scoped to the token so they don't have to re-enter
 * on refresh. Cookie is HttpOnly + SameSite=Lax + 24h TTL.
 */

import { createHmac } from "node:crypto"
import { requireSecret } from "@/lib/env"

const COOKIE_PREFIX = "ideashare_"

// A dedicated SHARE_COOKIE_SECRET wins when set; otherwise the app's
// JWT_SECRET signs the cookie (what production uses today, so existing
// cookies stay valid). Both paths go through requireSecret — no literal
// fallback and a minimum length. (ARCH §8.3)
function secret(): string {
  return process.env.SHARE_COOKIE_SECRET
    ? requireSecret("SHARE_COOKIE_SECRET")
    : requireSecret("JWT_SECRET")
}

/** Build the signed value we store in the cookie for `token`. */
export function signTokenAccess(token: string): string {
  return createHmac("sha256", secret()).update(`share:${token}`).digest("hex").slice(0, 40)
}

/** Stable cookie name per token. */
export function cookieName(token: string): string {
  return COOKIE_PREFIX + token.slice(0, 16)
}

/** Verify the cookie value matches what we'd sign for `token`. */
export function verifyTokenCookie(token: string, value: string | undefined): boolean {
  if (!value) return false
  const expected = signTokenAccess(token)
  // Constant-time compare via length-anchored loop. value untrusted.
  if (value.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ value.charCodeAt(i)
  }
  return diff === 0
}
