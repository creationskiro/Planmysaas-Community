// ────────────────────────────────────────────────────────────────────────────
// Server-side auto-capture helper for API routes.
//
//   export const POST = withErrorLog(async (req, ctx) => { ... })
//
// Any uncaught throw gets reported (with request context) AND re-thrown so
// Next.js still returns 500 the same way. If the handler returns a Response
// with status >= 500, we also record that (most handlers catch internally
// and return NextResponse.json({error}, {status:500}) — we want those too).
// ────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server"
import { reportError } from "./report"

type Handler<Ctx> = (req: NextRequest, ctx: Ctx) => Promise<Response> | Response

export function withErrorLog<Ctx>(handler: Handler<Ctx>): Handler<Ctx> {
  return async (req, ctx) => {
    const started = Date.now()
    const route = new URL(req.url).pathname
    try {
      const res = await handler(req, ctx)
      // Record 5xx returned normally.
      if (res && (res as Response).status >= 500) {
        // Try to read a tiny snippet of the response body for context.
        let snippet: string | undefined
        try {
          const clone = res.clone()
          snippet = (await clone.text()).slice(0, 400)
        } catch {}
        await reportError({
          level: "error",
          kind: "api",
          message: `HTTP ${(res as Response).status} from ${route}`,
          name: "HttpError",
          route,
          url: req.url,
          method: req.method,
          statusCode: (res as Response).status,
          durationMs: Date.now() - started,
          userAgent: req.headers.get("user-agent"),
          meta: snippet ? { responseSnippet: snippet } : undefined,
        })
      }
      return res
    } catch (err: any) {
      await reportError({
        level: "error",
        kind: "api",
        error: err,
        route,
        url: req.url,
        method: req.method,
        userAgent: req.headers.get("user-agent"),
      })
      // Re-throw so Next.js handles it as usual (→ 500 page / error boundary).
      throw err
    }
  }
}

/**
 * Convenience helper for server code that isn't an API route (jobs, webhooks,
 * background tasks). Runs the block, reports any throw, rethrows.
 */
export async function captureErrors<T>(
  label: string,
  kind: "job" | "webhook" | "server",
  fn: () => Promise<T>,
  meta?: Record<string, any>,
): Promise<T> {
  try {
    return await fn()
  } catch (err: any) {
    await reportError({ level: "error", kind, error: err, route: label, meta })
    throw err
  }
}

export { NextResponse }
