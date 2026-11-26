import { NextRequest, NextResponse } from "next/server"
import { getUser } from "@/lib/auth"
import { reportError } from "@/lib/observability/report"
import { isNoiseError } from "@/lib/observability/noise"
import { rateLimit, getClientIP } from "@/lib/security"

// security audit 2026-10-14: drop meta larger than 2KB serialized.
function safeMeta(meta: unknown): any {
  if (meta == null) return undefined
  try {
    return JSON.stringify(meta).length <= 2048 ? meta : undefined
  } catch {
    return undefined
  }
}

// Client-error sink. The /app error boundary, the global window.onerror
// hook, and the unhandledrejection hook all POST here. We persist every
// report to the ErrorReport table and fire an admin email on first-seen
// fingerprints. Never fails — fire-and-forget from the client.
export async function POST(req: NextRequest) {
  try {
    // Try to attach the logged-in user context if we have one.
    let userId: string | undefined
    try {
      const u = await getUser()
      userId = u?.dbUser?.id
    } catch { /* unauthenticated — that's fine */ }

    // security audit 2026-10-14: public sink — throttle per user/IP and cap field sizes.
    const rl = await rateLimit(`errors:${userId ?? getClientIP(req)}`, { limit: 30, windowMs: 60_000 })
    if (!rl.allowed) return NextResponse.json({ ok: false }, { status: 429 })

    const body = await req.json().catch(() => ({}))

    // The same filter the client applies, enforced again here. Two reasons it
    // has to live on this side as well: a browser that still has the previous
    // bundle open is running a client with no filter at all, and any reporter
    // added later inherits the rule instead of having to remember it.
    const message = String(body.message ?? "")
    const stack   = body.stack ? String(body.stack) : undefined
    if (isNoiseError(message, stack)) {
      return NextResponse.json({ ok: true, filtered: true })
    }

    // Extract route from the URL the client sent ("/app/dashboard") so
    // the same bug on the same page groups even if the URL has query params.
    let route: string | null = null
    try { route = body.url ? new URL(body.url).pathname : null } catch {}

    await reportError({
      level: (body.level === "warn" || body.level === "info") ? body.level : "error",
      kind: "client",
      message: message.slice(0, 1000) || "Unknown client error",
      name: body.name ? String(body.name).slice(0, 120) : undefined,
      stack: stack ? stack.slice(0, 8000) : undefined,
      digest: body.digest ? String(body.digest).slice(0, 200) : undefined,
      url: body.url ? String(body.url).slice(0, 500) : undefined,
      route: route ?? undefined,
      userId,
      userAgent: req.headers.get("user-agent"),
      meta: safeMeta(body.meta),
    })
  } catch {
    // Intentionally swallow — observability never blocks the client.
  }
  return NextResponse.json({ ok: true })
}
