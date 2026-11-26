/**
 * lib/http/public-origin.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * The origin a REDIRECT must be built against.
 *
 * `new URL(path, req.url)` looks like the obvious way to redirect to one of our
 * own pages, and behind a reverse proxy it is wrong. Inside the container the
 * server is bound to HOSTNAME=0.0.0.0 on PORT=3000, so `req.url` carries that
 * as its host and the Location header comes back as:
 *
 *     location: https://0.0.0.0:3000/verify-email?error=invalid
 *
 * which resolves to nothing on the user's machine. That is not a cosmetic
 * defect: it is what every account-verification link in production was doing,
 * so nobody who signed up could finish verifying their email. It went unnoticed
 * because the redirect is a 307 — the request "succeeds", and the failure only
 * appears in the browser afterwards.
 *
 * Resolution order:
 *   1. `x-forwarded-host` (+ proto) — what the user actually asked for, set by
 *      the proxy. Correct even with several domains pointing at one app.
 *   2. `APP_URL` — our own configuration; used when no proxy header is present.
 *   3. `req.url` — last resort, and the value that caused the bug, so it is
 *      only reached when the two better sources are missing.
 *
 * A host that cannot be reached from outside (0.0.0.0, ::, localhost, 127.x)
 * is rejected at every step rather than passed on, because emitting one is
 * always a defect and silently doing it is how this survived so long.
 */

/** Hosts that are meaningless in a Location header sent to a browser. */
const UNROUTABLE = /^(0\.0\.0\.0|::|\[::\]|localhost|127\.\d+\.\d+\.\d+)(:\d+)?$/i

function usable(origin: string | null | undefined): string | null {
  if (!origin) return null
  try {
    const u = new URL(origin)
    if (UNROUTABLE.test(u.host)) return null
    return u.origin
  } catch {
    return null
  }
}

/**
 * Public origin for this request, e.g. "https://www.planmysaas.com".
 *
 * In local development every candidate is a localhost address, so the guard
 * would reject them all — there we fall back to the request's own origin,
 * which is exactly right when nothing sits in front of the app.
 */
export function publicOrigin(req: Request): string {
  const h = req.headers
  const fwdHost = h.get("x-forwarded-host") ?? h.get("host")
  const fwdProto = h.get("x-forwarded-proto") ?? "https"
  const fromProxy = fwdHost ? usable(`${fwdProto}://${fwdHost}`) : null
  if (fromProxy) return fromProxy

  // Self-hosted: APP_URL is the operator's own statement of where the app
  // lives, and on a laptop install that really is http://localhost:3000. So
  // it is trusted as written, localhost included, rather than run through
  // the unroutable-host guard.
  const envUrl = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL
  if (envUrl) {
    try { return new URL(envUrl).origin } catch { /* malformed: fall through */ }
  }

  const fromReq = usable(req.url)
  if (fromReq) return fromReq

  // Everything was unroutable — local dev. Use the request's own origin as-is.
  try {
    return new URL(req.url).origin
  } catch {
    return "http://localhost:3000"
  }
}

/** Absolute URL for one of our own paths, safe to put in a Location header. */
export function publicUrl(req: Request, path: string): URL {
  return new URL(path, publicOrigin(req))
}
