import { SignJWT, jwtVerify } from "jose"
import { cache } from "react"
import { cookies } from "next/headers"
import { db } from "@/lib/db"

// JWT signing secret — MUST be set via env. A fallback string here would
// let any attacker who knows the literal forge sessions for any user. In
// dev you can set JWT_SECRET=dev-only-secret in .env.local; in prod this
// MUST be a 32+ byte random value (openssl rand -hex 32). Intentionally
// no fallback — fail loud at FIRST USE, not at module load.
//
// Why lazy and not module-load:
//   Next.js's "Collecting page data" build step instantiates every API
//   route to gather metadata. That happens BEFORE prod env vars are
//   reliably available in some environments (Vercel preview deploys for
//   feature branches without all-env-promotion). A module-load throw
//   crashes the build there. Lazy-validation lets the build finish, and
//   any actual auth call at runtime still fails loud with the same error.
let _cachedSecret: Uint8Array | null = null
function getSecret(): Uint8Array {
  if (_cachedSecret) return _cachedSecret
  const raw = process.env.JWT_SECRET
  if (!raw || raw.length < 16) {
    throw new Error(
      "JWT_SECRET is missing or too short (need ≥16 chars). " +
      "Set it in your environment before starting the app."
    )
  }
  _cachedSecret = new TextEncoder().encode(raw)
  return _cachedSecret
}
const COOKIE = "app_session"
// Reduced from 7 days to 24 hours. Users who are active daily will
// get a fresh token on each login/page-load. Inactive sessions expire
// overnight — limits the window for stolen cookies.
const MAX_AGE = 60 * 60 * 24 // 24 hours

/**
 * Impersonation cookies (2026-09-10 rebuild).
 *
 * RETURN_COOKIE stashes the admin's OWN app_session while they impersonate,
 * so exiting restores their account instead of silently logging them out.
 * It holds a JWT that was already in this browser — no new credential is
 * created, it just moves aside for the duration.
 *
 * LEGACY_IMPERSONATION_COOKIE is the old `impersonated_by` cookie. It carried
 * the ADMIN'S EMAIL in a plain JSON body with a 1h lifetime and path "/",
 * and nothing ever cleared it on logout — so the next person to log in on
 * that browser saw "Admin impersonation active — <admin gmail>" in the red
 * banner. Nothing writes it any more; we only ever DELETE it, so any cookie
 * still sitting in a live browser gets swept on the next logout or exit.
 */
const RETURN_COOKIE = "admin_return_session"
const LEGACY_IMPERSONATION_COOKIE = "impersonated_by"
/** Impersonation sessions are deliberately far shorter than a real login. */
const IMPERSONATION_MAX_AGE = 60 * 60 // 1 hour

export { COOKIE as SESSION_COOKIE, RETURN_COOKIE, LEGACY_IMPERSONATION_COOKIE, IMPERSONATION_MAX_AGE }

/**
 * The slice of NextResponse these helpers actually touch. Typed structurally
 * (rather than importing NextResponse) so they stay usable from route
 * handlers, middleware and tests alike — and spelled out rather than using
 * the bare `Function` type, which opts out of parameter checking entirely.
 */
interface CookieWritable {
  cookies: {
    set: (name: string, value: string, options?: Record<string, unknown>) => unknown
  }
}
interface CookieDeletable extends CookieWritable {
  cookies: CookieWritable["cookies"] & {
    delete: (name: string) => unknown
  }
}

export interface SessionPayload {
  sub: string        // user DB id
  email: string
  name: string | null
  emailVerified: boolean
  // Baked into the JWT at mint time. Compared against User.tokenVersion
  // on DB-backed reads (getSession) so password-reset / change-password
  // can invalidate every prior JWT by bumping the column. Older JWTs
  // without this claim are treated as tokenVersion=0 for compatibility.
  tokenVersion?: number
  // Proxy gate — when false the middleware redirects /app/** to /onboarding.
  // Older JWTs without this claim are treated as true for compatibility so
  // pre-migration users don't get trapped in onboarding after a rollout.
  onboardingDone?: boolean
  /**
   * Impersonation marker. Present ONLY on tokens minted by
   * POST /api/admin/users/[id]/impersonate.
   *
   * Living inside the signed JWT (rather than the old side-car
   * `impersonated_by` cookie) buys three things the cookie could not:
   *   1. It cannot be forged or hand-edited — it is covered by the HS256
   *      signature over the whole payload.
   *   2. It cannot outlive the session it describes. The old cookie had its
   *      own independent 1h timer, so a stale one made the user-app render
   *      "impersonation active" over a perfectly ordinary login.
   *   3. It carries NO admin PII. Only the admin's DB id goes in here —
   *      a JWT payload is base64, not encrypted, so an email in this claim
   *      would be readable by anyone who got hold of the token.
   */
  imp?: {
    by: string   // staff adminUserId who opened the session
    at: number   // unix seconds, when impersonation started
  }
}

/**
 * Sign a JWT and return the token string.
 *
 * `expiresIn` defaults to the normal 24h login window; impersonation mints
 * a 1h token so an abandoned "viewing as" tab dies on its own.
 */
export async function signToken(payload: SessionPayload, expiresIn: string = "24h"): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getSecret())
}

/** Verify a JWT — returns payload or null */
export async function verifyToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret())
    return payload as unknown as SessionPayload
  } catch {
    return null
  }
}

/**
 * Read the session cookie and verify the JWT signature. No database access,
 * so a token that has been revoked since it was issued still comes back.
 *
 * Prefer `getSessionPayload()`. Use this only where a revoked session must
 * still be readable — ending an impersonation, recording a logout — i.e.
 * paths whose whole purpose is to wind a session down.
 */
export async function getSessionPayloadUnchecked(): Promise<SessionPayload | null> {
  try {
    const cookieStore = await cookies()
    const token = cookieStore.get(COOKIE)?.value
    if (!token) return null
    return verifyToken(token)
  } catch {
    return null
  }
}

/**
 * The three columns that can invalidate an otherwise-valid JWT.
 *
 * `cache()` memoises per request, so the 100+ call sites that reach
 * getSessionPayload() during one render share a single small query rather
 * than issuing one each.
 *
 * Returns `undefined` — distinct from a real row — when the lookup itself
 * fails, so the caller can tell "user is revoked" apart from "we could not
 * find out". See the fail-open note in getSessionPayload().
 */
const getRevocationState = cache(async (userId: string) => {
  try {
    const row = await db.user.findUnique({
      where:  { id: userId },
      select: { tokenVersion: true, isSuspended: true, mustResetPassword: true },
    })
    return row ?? null      // null = no such user
  } catch (e) {
    console.error("[jwt] revocation lookup failed:", (e as Error)?.message)
    return undefined        // undefined = lookup broken
  }
})

/**
 * Read the session cookie, verify the JWT, and confirm the session has not
 * been revoked since it was issued. Returns null if missing, invalid or
 * revoked.
 *
 * Why this touches the database (it used to be documented as "no DB query"):
 * every revocation lever this project has — suspend, force-logout, forced
 * password reset — works by changing a row. A signature check alone cannot
 * observe any of them, and proxy.ts cannot help because it runs on the Edge
 * runtime. The ~55 API routes that authenticate through this function each
 * wrap it in their own local `getAuthedUser()`, so checking here is the only
 * change that closes all of them at once. Cost is one memoised
 * three-column lookup per request.
 *
 * FAIL-OPEN, deliberately: if the lookup throws, the JWT's own verdict
 * stands and the request proceeds. A database blip must not sign out every
 * user on the platform. The trade is that a revoked account may survive for
 * the duration of an outage — the far smaller harm of the two.
 */
export async function getSessionPayload(): Promise<SessionPayload | null> {
  const payload = await getSessionPayloadUnchecked()
  if (!payload?.sub) return payload

  const state = await getRevocationState(payload.sub)
  if (state === undefined) return payload   // lookup failed — trust the JWT
  if (state === null) return null           // user row is gone

  const tv = typeof payload.tokenVersion === "number" ? payload.tokenVersion : 0
  if (tv !== state.tokenVersion) return null
  if (state.isSuspended || state.mustResetPassword) return null

  return payload
}

/**
 * True when the current request is running inside an impersonation session.
 *
 * Guards token-refresh paths. Any route that re-mints `app_session` with
 * `createSessionCookie()` would otherwise strip the `imp` claim and hand the
 * browser a clean 24h token for the TARGET user — silently promoting a
 * 1-hour supervised look-around into a full-blown login as that customer.
 */
export async function isImpersonating(): Promise<boolean> {
  // Reads one claim off the token; callers gate on the session separately,
  // so the revocation query would be redundant work here.
  const payload = await getSessionPayloadUnchecked()
  return !!payload?.imp?.by
}

/**
 * Get the full DB user for the current session.
 * Returns null if not authenticated, or if the JWT's tokenVersion is
 * stale (password was reset/changed after this token was issued).
 */
export async function getSession() {
  // Unchecked for the same reason as getUser(): this function loads the full
  // row and runs the identical checks below, so the checked variant would
  // just add a duplicate revocation query.
  const payload = await getSessionPayloadUnchecked()
  if (!payload) return null
  const user = await db.user.findUnique({ where: { id: payload.sub } })
  if (!user) return null
  // tokenVersion revocation — a JWT issued before the user's current
  // tokenVersion is silently invalid. Bumping User.tokenVersion logs
  // every other device out on the next request.
  const tv = typeof payload.tokenVersion === "number" ? payload.tokenVersion : 0
  if (tv !== user.tokenVersion) return null
  // Access revoked by an admin. Suspension was previously enforced only at
  // the login routes, so an already-signed-in account kept working until its
  // token expired; mustResetPassword has the same requirement — the point of
  // a forced reset is that nothing works until it is completed.
  if (user.isSuspended || user.mustResetPassword) return null
  return user
}

/**
 * Create a session cookie for a user (call after login/signup).
 * Returns the signed token.
 */
export async function createSessionCookie(
  user: { id: string; email: string; name: string | null; emailVerified: boolean; tokenVersion?: number; onboardingDone?: boolean }
): Promise<string> {
  // Belt-and-suspenders (userflow audit 2026-04-19 F02): treat any user who
  // already owns a workspace as onboarded regardless of the DB column. This
  // is a safety net against missed backfills / restored-from-backup rows
  // where onboardingDone might still be false on a user who's been using
  // the product for months. The 20260419_backfill_onboarding_done migration
  // handles existing data; this keeps us safe if that migration is ever
  // missed in a restore or a new environment.
  let onboardingDone = user.onboardingDone ?? false
  if (!onboardingDone) {
    const ownedCount = await db.workspace.count({ where: { ownerId: user.id } }).catch(() => 0)
    if (ownedCount > 0) onboardingDone = true
  }

  const token = await signToken({
    sub:            user.id,
    email:          user.email,
    name:           user.name,
    emailVerified:  user.emailVerified,
    tokenVersion:   user.tokenVersion ?? 0,
    onboardingDone,
  })
  return token
}

/**
 * Mint a real `app_session` JWT for `user`, stamped as an impersonation.
 *
 * The previous implementation wrote a cookie literally named `session`
 * holding a random UUID, plus a matching `Session` DB row. Nothing in the
 * app ever read either one — auth is JWT-only via `app_session`
 * (see proxy.ts). So "Impersonate" never actually impersonated anybody; it
 * just left a dead row in the DB and a cookie whose only visible effect was
 * the red banner. This mints the token the app actually authenticates with.
 *
 * The token deliberately carries the TARGET's identity (so the app behaves
 * exactly as it would for that user, including tokenVersion revocation) and
 * the ADMIN's id under `imp` (so every surface can tell this is not a
 * genuine login).
 */
export async function createImpersonationToken(
  user: { id: string; email: string; name: string | null; emailVerified: boolean; tokenVersion?: number; onboardingDone?: boolean },
  adminUserId: string,
): Promise<string> {
  return signToken(
    {
      sub:           user.id,
      email:         user.email,
      name:          user.name,
      emailVerified: user.emailVerified,
      tokenVersion:  user.tokenVersion ?? 0,
      // Impersonation must never be bounced into the onboarding wizard —
      // the admin is inspecting an existing account, not creating one.
      onboardingDone: user.onboardingDone ?? true,
      imp: { by: adminUserId, at: Math.floor(Date.now() / 1000) },
    },
    "1h",
  )
}

/**
 * Set the session cookie on a NextResponse-compatible object.
 *
 * `maxAge` overrides the default 24h window — impersonation passes
 * IMPERSONATION_MAX_AGE so the cookie dies with the 1h token rather than
 * lingering for a day as an unusable expired credential.
 */
export function setSessionCookieOnResponse(
  res: CookieWritable,
  token: string,
  maxAge: number = MAX_AGE,
) {
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  })
}

/** Park the admin's own session while they impersonate, so exit can restore it. */
export function stashReturnSessionOnResponse(res: CookieWritable, token: string) {
  res.cookies.set(RETURN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: IMPERSONATION_MAX_AGE,
  })
}

/**
 * Clear the session cookie, plus every impersonation artefact.
 *
 * Sweeping the legacy `impersonated_by` cookie here is what actually stops
 * the admin-email disclosure for browsers that already have one: logout used
 * to drop only `app_session`, leaving the admin's email sitting in a live
 * cookie that the user-app layout happily rendered for whoever logged in
 * next. Expiring it costs nothing when it isn't there.
 */
export function clearSessionCookie(res: CookieDeletable) {
  res.cookies.delete(COOKIE)
  expireCookie(res, RETURN_COOKIE)
  expireCookie(res, LEGACY_IMPERSONATION_COOKIE)
}

/** Expire a cookie by value+maxAge rather than delete() — survives browsers
 *  that ignore bare delete instructions for HttpOnly cookies. */
export function expireCookie(res: CookieWritable, name: string) {
  res.cookies.set(name, "", { path: "/", maxAge: 0 })
}
