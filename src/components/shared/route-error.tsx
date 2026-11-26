"use client"

/**
 * components/shared/route-error.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * The body of every `error.tsx` under /app.
 *
 * One component rather than a copy per segment, because an error screen has to
 * do four things consistently and each copy drifts:
 *   1. Say which part failed, in the user's words, and that their data is safe.
 *   2. Offer the two useful actions — try again (React re-renders the segment)
 *      and a way out of the broken screen.
 *   3. Give support something to work with: a reference, and one click to copy
 *      the details rather than asking for a screenshot of a stack trace.
 *   4. Report itself, once, skipping the known browser-extension noise that
 *      would otherwise page a human.
 *
 * Errors thrown in a nested segment are caught by that segment's boundary, so
 * the rest of the shell — sidebar, top bar, toasts — keeps working while one
 * panel shows this.
 */

import Link from "next/link"
import { useEffect, useState } from "react"
import { AlertTriangle, RotateCcw, Copy, Check } from "lucide-react"

import { isNoiseError } from "@/lib/observability/noise"
import { recoverFromChunkError } from "@/lib/observability/chunk-recovery"
import { Button } from "@/components/ui/button"

export interface RouteErrorProps {
  error: Error & { digest?: string }
  reset: () => void
  /** What failed, in the user's words: "the outreach campaign", "your billing page". */
  area?: string
  /** Where "Go back" should lead when this screen cannot recover. */
  backHref?: string
  backLabel?: string
}

export function RouteError({
  error,
  reset,
  area = "this page",
  backHref = "/app/dashboard",
  backLabel = "Back to dashboard",
}: RouteErrorProps) {
  const [showDetails, setShowDetails] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    // Full detail in the console for anyone with devtools open.
    // eslint-disable-next-line no-console
    console.error("[route-error]", {
      area,
      message: error.message,
      name: error.name,
      stack: error.stack,
      digest: error.digest,
      url: typeof window !== "undefined" ? window.location.href : null,
    })

    // A tab that missed a deploy asks for a chunk that no longer exists.
    // Reload it instead of showing this screen — the reader gets the page
    // they asked for, and /admin/errors stops collecting deploy timing.
    if (recoverFromChunkError(error.message, error.stack)) return

    // A DOM-mutation race or a browser extension is not a bug report.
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
          area,
          url: typeof window !== "undefined" ? window.location.href : null,
          at: new Date().toISOString(),
        }),
        keepalive: true,
      }).catch(() => {})
    } catch {}
  }, [error, area])

  async function copyDetails() {
    const payload = [
      `Area: ${area}`,
      `Message: ${error.message}`,
      error.digest ? `Reference: ${error.digest}` : null,
      typeof window !== "undefined" ? `URL: ${window.location.href}` : null,
      `When: ${new Date().toISOString()}`,
      error.stack ? `\n${error.stack}` : null,
    ].filter(Boolean).join("\n")
    try {
      await navigator.clipboard.writeText(payload)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setShowDetails(true)
    }
  }

  return (
    <div className="flex h-full min-h-[360px] w-full items-center justify-center p-6 md:p-8">
      <div className="w-full max-w-lg">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius)] bg-destructive/12 text-destructive"
          >
            <AlertTriangle className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">
              We could not load {area}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Nothing you have saved is affected. Trying again usually works — if it does not,
              copy the details and send them to support.
            </p>
          </div>
        </div>

        {error.message && (
          <p className="mt-4 break-words rounded-[var(--radius)] border border-destructive/25 bg-destructive/6 px-3 py-2 font-mono text-xs text-destructive">
            {error.message}
          </p>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => reset()}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Try again
          </Button>
          <Button variant="outline" asChild>
            <Link href={backHref}>{backLabel}</Link>
          </Button>
          <Button variant="ghost" onClick={copyDetails}>
            {copied ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy details"}
          </Button>
          {error.stack && (
            <Button variant="ghost" onClick={() => setShowDetails(v => !v)} aria-expanded={showDetails}>
              {showDetails ? "Hide technical detail" : "Technical detail"}
            </Button>
          )}
        </div>

        {showDetails && error.stack && (
          <pre className="mt-4 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius)] bg-muted p-3 font-mono text-[10.5px] leading-relaxed text-muted-foreground">
            {error.stack}
          </pre>
        )}

        {error.digest && (
          <p className="mt-4 font-mono text-[10.5px] text-muted-foreground/70">
            Reference {error.digest}
          </p>
        )}
      </div>
    </div>
  )
}

export default RouteError
