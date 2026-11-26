"use client"

import { useEffect } from "react"
import { isNoiseError } from "@/lib/observability/noise"
import { recoverFromChunkError } from "@/lib/observability/chunk-recovery"

/**
 * Global error boundary — catches ANY unhandled error across the entire app.
 * Without this, Next.js shows a generic "client-side exception" page with no detail.
 * Reports to /api/errors so the "This has been logged" copy is actually true
 * (it previously logged nothing) → shows up in /admin/errors.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.error("[global-error]", { message: error.message, name: error.name, stack: error.stack, digest: error.digest })
    // A DOM-mutation race or an extension is not a bug report. The same
    // list guards window.onerror; boundaries used to post unfiltered, which
    // is how a known-noise error still paged a human. The recovery UI below
    // still renders and the console still has the full stack.
    // A stale tab after a deploy, not a crash — get it a fresh document.
    if (recoverFromChunkError(error.message, error.stack)) return

    if (isNoiseError(error.message, error.stack)) return

    try {
      fetch("/api/errors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: error.message,
          name: error.name,
          stack: error.stack?.slice(0, 4000),
          digest: error.digest,
          url: typeof window !== "undefined" ? window.location.href : null,
          at: new Date().toISOString(),
        }),
        keepalive: true,
      }).catch(() => {})
    } catch {}
  }, [error])

  return (
    <html lang="en">
      <body style={{
        margin: 0, minHeight: "100vh", display: "flex", alignItems: "center",
        justifyContent: "center", fontFamily: "system-ui, -apple-system, sans-serif",
        backgroundColor: "#0a0a0a", color: "#e5e5e5",
      }}>
        <div style={{ textAlign: "center", maxWidth: 480, padding: "32px 24px" }}>
          <div style={{
            width: 48, height: 48, borderRadius: 12, backgroundColor: "rgba(220,38,38,0.15)",
            display: "flex", alignItems: "center", justifyContent: "center",
            margin: "0 auto 20px", fontSize: 22,
          }}>
            !
          </div>
          <h1 style={{ fontSize: 20, fontWeight: 600, margin: "0 0 8px", color: "#fff" }}>
            Something went wrong
          </h1>
          <p style={{ fontSize: 14, color: "#a1a1aa", margin: "0 0 24px", lineHeight: 1.6 }}>
            We hit an unexpected error. This has been logged and we&apos;re looking into it.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
            <button
              onClick={() => reset()}
              style={{
                padding: "8px 20px", backgroundColor: "#FF7A00", color: "#fff",
                border: "none", borderRadius: 6, fontSize: 13, fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Try Again
            </button>
            <a
              href="/"
              style={{
                padding: "8px 20px", backgroundColor: "transparent", color: "#a1a1aa",
                border: "1px solid #27272a", borderRadius: 6, fontSize: 13, fontWeight: 500,
                textDecoration: "none", display: "inline-flex", alignItems: "center",
              }}
            >
              Go Home
            </a>
          </div>
          {error.digest && (
            <p style={{ fontSize: 11, color: "#52525b", marginTop: 20 }}>
              Error ID: {error.digest}
            </p>
          )}
        </div>
      </body>
    </html>
  )
}
