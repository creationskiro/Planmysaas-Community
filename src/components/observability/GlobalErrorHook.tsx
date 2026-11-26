"use client"

import { useEffect } from "react"
import { isNoiseError, isRecoveredRenderError } from "@/lib/observability/noise"
import { recoverFromChunkError } from "@/lib/observability/chunk-recovery"

/**
 * Global client-side error hook. Mounts once at the top of the app and
 * listens for:
 *   - window.error        (uncaught throws not caught by React boundary)
 *   - unhandledrejection  (promise rejections that never got .catch)
 *
 * Every event is POSTed to /api/errors which persists to ErrorReport and
 * emails admin on first-seen fingerprints. Fire-and-forget — we never
 * block the user path.
 */
export default function GlobalErrorHook() {
  useEffect(() => {
    async function post(body: Record<string, unknown>) {
      try {
        await fetch("/api/errors", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...body,
            url: typeof window !== "undefined" ? window.location.href : null,
            at: new Date().toISOString(),
          }),
          keepalive: true,
        })
      } catch {
        /* silent */
      }
    }

    // The list lives in lib/observability/noise so the error boundaries
    // apply exactly the same rules. They did not, and that gap is how a
    // pattern listed here as known noise still reached /admin/errors.

    function onErrorEvent(ev: ErrorEvent) {
      const message = ev.message || ev.error?.message || "Uncaught error"
      const stack = ev.error?.stack
      if (recoverFromChunkError(message, stack)) return
      if (isNoiseError(message, stack)) return
      const recovered = isRecoveredRenderError(message)
      post({
        level: recovered ? "warn" : "error",
        name: ev.error?.name ?? "Error",
        message,
        stack,
        // React gives a server render failure and the browser's #419 the same
        // digest; it is the key that joins the two rows in /admin/errors.
        digest: typeof ev.error?.digest === "string" ? ev.error.digest : undefined,
        meta: { source: ev.filename, line: ev.lineno, col: ev.colno, kind: "window.error", ...(recovered ? { recovered: "rendered in the browser instead" } : {}) },
      })
    }

    function onRejection(ev: PromiseRejectionEvent) {
      const reason: any = ev.reason
      const message = reason?.message ?? String(reason ?? "Unhandled promise rejection").slice(0, 500)
      const stack = reason?.stack
      if (recoverFromChunkError(message, stack)) return
      if (isNoiseError(message, stack)) return
      post({
        level: "error",
        name: reason?.name ?? "UnhandledRejection",
        message,
        stack,
        meta: { kind: "unhandledrejection" },
      })
    }

    window.addEventListener("error", onErrorEvent)
    window.addEventListener("unhandledrejection", onRejection)
    return () => {
      window.removeEventListener("error", onErrorEvent)
      window.removeEventListener("unhandledrejection", onRejection)
    }
  }, [])

  return null
}
