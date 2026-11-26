import { cache } from "react"
import { unstable_cache } from "next/cache"
import { redirect } from "next/navigation"
import { getSessionPayload, getSessionPayloadUnchecked } from "@/lib/jwt"
import { db } from "@/lib/db"

/**
 * Get the authenticated user + ensure their DB row exists.
 * 
 * Wrapped in React.cache() — if called multiple times in the same
 * request (layout, page, generateMetadata), the DB query only runs ONCE.
 * This is the same technique Vercel Dashboard and Linear use.
 * 
 * NOTE: proxy.ts already handles unauthenticated redirects to /login with
 * redirect_url preserved. This is a secondary guard for safety.
 */
export const getUser = cache(async () => {
  // Unchecked, then checked explicitly below against the row this function
  // loads anyway. Calling the checked variant would run a second revocation
  // query for the same user, and would collapse every revocation reason into
  // a bare null — costing the specific redirect messages the sign-in page
  // relies on to explain itself.
  const payload = await getSessionPayloadUnchecked()
  if (!payload) redirect("/login")

  if (!payload.emailVerified) redirect("/verify-email")

  const dbUser = await db.user.findUnique({ where: { id: payload.sub } })
  if (!dbUser) redirect("/login")

  // ── Revocation checks ────────────────────────────────────────────────────
  //
  // These have to live here because proxy.ts runs on the Edge runtime and so
  // cannot query the database — it can only verify the JWT signature and read
  // its claims. Until this, NOTHING on the authenticated request path looked
  // at either of the two columns that are supposed to cut access off:
  //
  //   isSuspended  — checked only by the two login routes, so suspending an
  //     account blocked future sign-ins but left anyone already signed in
  //     with full access until their token expired (up to 24h). Revoking the
  //     Session rows, which is what the suspend action did, changes nothing:
  //     auth is the app_session JWT and the Session table is not consulted.
  //
  //   tokenVersion — the project's revocation counter, bumped on password
  //     reset/change and now on suspend. getSession() compared it; getUser(),
  //     which is what the entire app shell actually calls, did not.
  const tv = typeof payload.tokenVersion === "number" ? payload.tokenVersion : 0
  if (tv !== dbUser.tokenVersion) redirect("/login")

  if (dbUser.isSuspended) redirect("/login?error=account_suspended")

  if (dbUser.mustResetPassword) redirect("/login?error=password_reset_required")

  return { dbUser, userId: dbUser.id }
})

/**
 * Get the current user ID only (lightweight, no extra DB call if using payload).
 * Returns null if not authenticated.
 */
export async function getUserId(): Promise<string | null> {
  const payload = await getSessionPayload()
  return payload?.sub ?? null
}
