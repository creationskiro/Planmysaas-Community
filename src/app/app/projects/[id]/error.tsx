"use client"

/**
 * Error boundary for /app/projects/[id].
 * The screen, the reporting and the recovery actions live in one shared
 * component so every boundary behaves the same — see components/shared/route-error.
 */

import { RouteError } from "@/components/shared/route-error"

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError error={error} reset={reset} area="this project" backHref="/app/projects" backLabel="All projects" />
}
