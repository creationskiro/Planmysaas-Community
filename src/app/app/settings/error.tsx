"use client"

/**
 * Error boundary for /app/settings. Keeps the failure inside this segment:
 * the sidebar, top bar and toasts stay alive while this area recovers.
 */

import { RouteError } from "@/components/shared/route-error"

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError error={error} reset={reset} area="your settings" backHref="/app/settings" backLabel="Back to settings" />
}
