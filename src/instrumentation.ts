// Next.js server hooks. Only the Node runtime runs background work or Prisma.
import type { Instrumentation } from "next"

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const { startTelemetry } = await import("@/lib/telemetry/ping")
  startTelemetry()
}

/** Control flow that Next implements as a throw (redirect(), notFound(),
 *  dynamic bailouts): not failures. */
const CONTROL_FLOW = /^(NEXT_REDIRECT|NEXT_HTTP_ERROR_FALLBACK|NEXT_NOT_FOUND|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING)/

/** Server errors from rendering, route handlers and server actions, recorded
 *  in this install's own ErrorReport table. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err as { digest?: unknown }
  const digest = typeof e?.digest === "string" ? e.digest : undefined
  if (digest && CONTROL_FLOW.test(digest)) return
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  try {
    const { reportError } = await import("@/lib/observability/report")
    await reportError({
      level: "error",
      kind: context.routeType === "route" ? "api" : "server",
      error: err,
      digest,
      route: context.routePath,
      url: request.path,
      method: request.method,
      userAgent: typeof request.headers["user-agent"] === "string" ? request.headers["user-agent"] : undefined,
      meta: { routeType: context.routeType },
    })
  } catch {
    // Observability never takes down the request that failed.
  }
}
