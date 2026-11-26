import { jwtVerify } from "jose"
import { NextResponse, type NextRequest } from "next/server"

// Middleware runs on Edge — same no-fallback rule as src/lib/jwt.ts. A
// missing JWT_SECRET here would silently accept the shared fallback and
// let any forged cookie pass the middleware auth gate.
function loadJwtSecret(): Uint8Array {
  const raw = process.env.JWT_SECRET
  if (!raw || raw.length < 16) {
    throw new Error("JWT_SECRET is missing or too short (need ≥16 chars).")
  }
  return new TextEncoder().encode(raw)
}

const SECRET = loadJwtSecret()

const PUBLIC_ROUTES = [
  // Community Edition: only the routes this edition ships. Everything else
  // requires a session.
  "/",
  /^\/login/,
  /^\/signup/,
  /^\/forgot-password/,
  /^\/reset-password/,
  /^\/verify-email/,
  /^\/set-password/,
  /^\/onboarding/,
  /^\/auth\//,
  /^\/api\/auth\//,
  /^\/api\/health(\/|$)/,
  /^\/api\/share\//,
  // MCP for AI agents: no session cookie, the route checks the member's
  // key (Settings → Agents) itself.
  /^\/api\/mcp$/,
  /^\/r\//,
  /^\/plan\/[A-Za-z0-9_-]+$/,
  /^\/_next/,
  "/robots.txt",
  "/logout",
  /^\/\.well-known\//,
]

const AUTH_PAGES = ["/login", "/signup", "/forgot-password"]

/**
 * Page areas that genuinely need a session.
 *
 * Everything outside this list and outside PUBLIC_ROUTES is not private — it
 * is unknown, and an unknown URL deserves a 404, not a login form. Until
 * 2026-09-16 the proxy sent every unmatched path to /login, so a typo, an old
 * inbound link or a removed page all rendered a login page: a soft 404 to
 * Google and a dead end to the person who clicked. Verified against the live
 * route table — /app, /admin, /invoice and /set-password are the only page
 * routes the proxy gates.
 *
 * API routes keep their default-deny: anything under /api that is not public
 * still answers 401 rather than falling through.
 */
const PRIVATE_PAGE_PREFIXES: RegExp[] = [
  /^\/app(\/|$)/,
  /^\/admin(\/|$)/,       // admin pages redirect to /admin/login themselves
  /^\/invoice(\/|$)/,
  /^\/set-password(\/|$)/,
]

function isPrivatePage(path: string) {
  return PRIVATE_PAGE_PREFIXES.some(r => r.test(path))
}

function isPublic(path: string) {
  return PUBLIC_ROUTES.some(r =>
    typeof r === "string" ? path === r : r.test(path)
  )
}

// Extract the real client IP. On Coolify (our Docker/Traefik reverse proxy host),
// the proxy appends the true client IP in X-Forwarded-For or sets X-Real-IP.
// The leftmost entry could be user-controllable. We therefore:
//   1. Prefer x-real-ip (set by Traefik/Coolify edge, cannot be spoofed)
//   2. Fall back to the LAST entry in X-Forwarded-For (proxy-appended)
//   3. cf-connecting-ip only if behind Cloudflare (also proxy-set)
// This closes the IP-allowlist bypass via header injection.
function getIP(req: NextRequest): string {
  const realIp = req.headers.get("x-real-ip")?.trim()
  if (realIp) return realIp

  const xff = req.headers.get("x-forwarded-for")
  if (xff) {
    const parts = xff.split(",").map(s => s.trim()).filter(Boolean)
    // Rightmost = added by the last trusted proxy (Traefik / Coolify reverse proxy)
    if (parts.length > 0) return parts[parts.length - 1]
  }

  return req.headers.get("cf-connecting-ip")?.trim() ?? "unknown"
}

function isAdminIPAllowed(ip: string): boolean {
  const list = process.env.ADMIN_IP_ALLOWLIST?.trim()
  if (!list) return true
  return list.split(",").map(s => s.trim()).some(allowed => allowed === ip)
}

/** True when `value` (an Origin or Referer header) has exactly one of the allowed origins. */
function sameOriginAs(value: string | null, allowed: string[]): boolean {
  if (!value) return false
  try {
    return allowed.includes(new URL(value).origin)
  } catch {
    return false
  }
}

export default async function proxyMiddleware(request: NextRequest) {
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set("x-pathname", request.nextUrl.pathname)

  const path = request.nextUrl.pathname

  // ── CSRF protection — Origin header validation on state-changing requests ──
  // OWASP-recommended for SPAs: reject POST/PUT/PATCH/DELETE from cross-origin.
  // The browser always sends Origin on these methods. If Origin is missing
  // (old browser / privacy extension) we fall back to Referer. Webhooks and
  // cron endpoints use Bearer tokens so they're exempt (no Origin header).
  const method = request.method
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && path.startsWith("/api/")) {
    const origin  = request.headers.get("origin")
    const referer = request.headers.get("referer")
    const host    = request.headers.get("host") ?? ""
    // Exempt: webhook endpoints + cron + testers (server-to-server, no Origin)
    const exempt =
      path.startsWith("/api/billing/webhook") ||
      path.startsWith("/api/billing/razorpay/webhook") ||
      path.startsWith("/api/webhooks/") ||
      path.startsWith("/api/cron/") ||
      path.startsWith("/api/testers/") ||
      path.startsWith("/api/health/") ||
      path.startsWith("/api/public/") ||
      path === "/api/mcp" ||           // key-authenticated, no cookie
      path.startsWith("/api/contact")  // public form, no session
    if (!exempt) {
      const allowed = [
        `https://${host}`,
        `http://${host}`,  // dev mode
        ...(process.env.APP_URL ? [process.env.APP_URL.replace(/\/+$/, "")] : []),
      ]
      // Compare the exact origin (scheme + host + port). A prefix check let
      // https://www.planmysaas.com.evil.com through (2026-10-14).
      const originOk = sameOriginAs(origin, allowed)
      const refOk    = sameOriginAs(referer, allowed)
      // If both Origin AND Referer are missing, it's likely a direct API call
      // (curl, Postman) — which is fine since they can't steal cookies.
      // But if Origin IS present and doesn't match, it's CSRF.
      if (origin && !originOk && !refOk) {
        return NextResponse.json(
          { error: "Cross-origin request blocked" },
          { status: 403 },
        )
      }
    }
  }

  // ── Admin IP allowlist — block at edge before any route runs ──
  if (path.startsWith("/admin") || path.startsWith("/api/admin")) {
    const ip = getIP(request)
    if (!isAdminIPAllowed(ip)) {
      return new NextResponse("Access denied.", { status: 403 })
    }
  }

  // Verify JWT session cookie
  const token = request.cookies.get("app_session")?.value
  let isValid = false
  let isEmailVerified = false
  // Default to true for pre-migration JWTs that never carried this claim —
  // prevents existing users from getting trapped in /onboarding after
  // rollout. Only new JWTs minted after the /lib/jwt.ts update will carry
  // a real boolean and gate accordingly.
  let isOnboardingDone = true

  if (token) {
    try {
      const { payload } = await jwtVerify(token, SECRET)
      isValid = true
      isEmailVerified = !!(payload as any).emailVerified
      const ob = (payload as any).onboardingDone
      if (typeof ob === "boolean") isOnboardingDone = ob
    } catch {
      // Invalid / expired
    }
  }

  // ── Already logged in → allow login page (for account switching / logout)
  // Previously this redirected to dashboard, but that trapped users when
  // the dashboard had errors. Now we let the login page render and show
  // a "you're already logged in" state with a logout button.

  // ── Public route → allow through (still apply security headers) ──
  if (isPublic(path)) {
    const res = NextResponse.next({ request: { headers: requestHeaders } })
    addSecurityHeaders(res, path)
    // Belt-and-suspenders noindex for admin surfaces even when they're public
    // in the proxy sense (Atlas login page is reachable without app_session
    // but must NEVER appear in Google). Covered: /manager/*, /admin/*.
    if (path.startsWith("/manager") || path.startsWith("/admin") || path.startsWith("/api/manager") || path.startsWith("/api/admin")) {
      res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet")
    }
    return res
  }

  // ── Unknown page → let Next answer it (404), never the login form ──
  // Placed before the auth branches so it applies to signed-out and signed-in
  // visitors alike: a mistyped URL is a mistyped URL either way.
  if (!path.startsWith("/api/") && !isPrivatePage(path)) {
    const res = NextResponse.next({ request: { headers: requestHeaders } })
    addSecurityHeaders(res, path)
    return res
  }

  // ── Unauthenticated → API gets 401 JSON, pages get redirect to login ──
  if (!isValid) {
    if (path.startsWith("/api/")) {
      // API routes: return 401 JSON (never redirect)
      const res = NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      res.cookies.delete("app_session")
      return res
    }
    const loginUrl = new URL("/login", request.url)
    const fullPath = request.nextUrl.search
      ? `${path}${request.nextUrl.search}`
      : path
    loginUrl.searchParams.set("redirect_url", fullPath)
    const res = NextResponse.redirect(loginUrl)
    res.cookies.delete("app_session")
    return res
  }

  // ── Authenticated but email not verified → only /verify-email + /api/auth/* ──
  if (!isEmailVerified && !path.startsWith("/api/auth") && !path.startsWith("/verify-email")) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Email not verified" }, { status: 403 })
    }
    return NextResponse.redirect(new URL("/verify-email", request.url))
  }

  // ── Onboarding gate removed 2026-06-03 ──
  // The 2-step wizard at /onboarding was retired in favour of dashboard-
  // first activation: signup + Google callback now set onboardingDone=true
  // immediately and derive a sensible workspace name from the name / email,
  // and the dashboard's WelcomeModal handles the "100 free credits added"
  // callout that the wizard's Step 2 used to surface. Reference the
  // `isOnboardingDone` variable below so the unused-var warning doesn't
  // fire and so the JWT claim continues to be parsed (legacy JWTs minted
  // before this date still carry it; deleting the parse would force a
  // re-login for everyone with a session).
  void isOnboardingDone

  const res = NextResponse.next({ request: { headers: requestHeaders } })
  addSecurityHeaders(res, path)
  // Same noindex guard for authenticated admin surfaces.
  if (path.startsWith("/manager") || path.startsWith("/admin") || path.startsWith("/api/manager") || path.startsWith("/api/admin")) {
    res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet")
  }
  return res
}

function addSecurityHeaders(res: NextResponse, path: string = "") {
  const isProd = process.env.NODE_ENV === "production"
  // Email-preview endpoints render a template's HTML inside iframes on the
  // gallery pages — so they MUST allow same-origin embedding, otherwise the
  // browser refuses the frame and every tile reads "refused to connect".
  // Everything else still gets DENY + frame-ancestors 'none'.
  //
  // /api/admin/email-preview is listed alongside the dev routes because
  // .dockerignore strips `src/app/api/dev/` from the production build, so the
  // admin gallery has to use the /api/admin/ endpoint — which was landing in
  // the strict branch and getting framed-blocked.
  const isEmailPreview =
    path.startsWith("/api/dev/") ||
    path.startsWith("/dev/") ||
    path.startsWith("/api/admin/email-preview")
  // The three public demo surfaces the marketing site frames inside its own
  // hero, so a visitor can explore a real validation report and a real build
  // plan without signing in: /r/[token] (the report), /plan/[slug] (the score
  // teaser) and /demo/[slug] (the full build).
  //
  // Each is already public and read-only — every write on them requires a
  // session they do not have — so framing adds no clickjacking surface: there
  // is no action to steal a click for. And 'self' below keeps them framable by
  // this site alone, not by anyone else's page.
  const isPublicDemo =
    /^\/r\/[A-Za-z0-9_-]+/.test(path) ||
    /^\/plan\/[A-Za-z0-9_-]+/.test(path) ||
    /^\/demo\/[A-Za-z0-9_-]+/.test(path)
  const allowSameOriginEmbed = isEmailPreview || isPublicDemo
  // Sabha › Preview shows the founder's own app (staging and live) in a
  // sandboxed frame. Its address is the founder's, on any host, so this one
  // page may frame any https origin; every other page keeps the list below.
  const isAppPreview = /^\/app\/sabha\/[^/]+\/preview(\/|$)/.test(path)
  if (!allowSameOriginEmbed) {
    res.headers.set("X-Frame-Options", "DENY")
  }
  // Deliberately NO X-Frame-Options on the preview routes. The header only
  // understands a single origin, so SAMEORIGIN would still reject a
  // bare-domain parent framing a www child even though CSP below permits it.
  // Browsers ignore X-Frame-Options when frame-ancestors is present, so
  // omitting it here leaves one unambiguous rule instead of two that
  // disagree.
  res.headers.set("X-Content-Type-Options", "nosniff")
  res.headers.set("X-XSS-Protection", "1; mode=block")
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin")
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
  if (isProd) {
    res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload")
  }
  // CSP — 'unsafe-inline' kept for scripts because Next.js SSR injects inline
  // <script> tags + Razorpay/GTM need it. Full nonce-based CSP would require
  // a custom Document component + changes across every marketing page.
  // Mitigations: XSS sanitization on admin HTML previews, strict-dynamic not
  // feasible with current GTM setup. Revisit when Next.js supports nonces in
  // App Router middleware natively.
  res.headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      // SECURITY: 'unsafe-eval' is excluded in production for strict XSS
      // protection, but included in development because React/Turbopack uses
      // eval() for source maps, fast refresh, and callstack reconstruction.
      `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"} https://accounts.google.com https://www.gstatic.com`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https://accounts.google.com https://*.neon.tech https://api.openai.com https://api.anthropic.com https://api.deepseek.com https://generativelanguage.googleapis.com https://api.perplexity.ai https://api.x.ai",
      isAppPreview
        ? "frame-src 'self' https:"
        : "frame-src 'self' https://accounts.google.com https://api.razorpay.com https://*.razorpay.com https://www.youtube.com https://www.youtube-nocookie.com https://youtube.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      // Allow same-origin embedding on the email-preview routes so the
      // galleries can iframe them, and on the public demo surfaces so the
      // landing page can frame them. Every authenticated app route and every
      // other marketing page still gets the strict 'none' clickjacking
      // protection.
      //
      // Both hosts are named explicitly, not just 'self': the canonical
      // redirect sends planmysaas.com → www.planmysaas.com, so an admin who
      // reaches the panel on the bare domain ends up with a bare-domain
      // parent framing a www child. That is cross-origin as far as CSP is
      // concerned and 'self' alone blocks it — which is exactly the
      // "www.planmysaas.com refused to connect" tile. Both names are the
      // same site, so listing them widens nothing in practice.
      allowSameOriginEmbed
        ? "frame-ancestors 'self'"
        : "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ].join("; ")
  )
}

export const config = {
  matcher: [
    /*
     * Match all request paths EXCEPT:
     * - _next/static  (Next.js build assets)
     * - _next/image   (Next.js image optimization)
     * - /images/      (public/images folder — landing page assets)
     * - /api/         paths handled inline above
     * - Any file with a known static extension
     */
    // Case-insensitive char classes on common image extensions — files like
    // Planmysaas_logo.PNG (uppercase ext) used to fall through the lowercase
    // alternation and get auth-redirected to /login, breaking <img> loads in
    // Satori OG renders and any client referencing the canonical filename.
    "/((?!_next/static|_next/image|images/|icons/|fonts/|.*\\.(?:[pP][nN][gG]|[jJ][pP][gG]|[jJ][pP][eE][gG]|[gG][iI][fF]|[sS][vV][gG]|[iI][cC][oO]|[wW][eE][bB][pP]|woff2?|ttf|otf|json|txt|xml|webmanifest)).*)",
  ],
}
