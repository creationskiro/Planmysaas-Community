/**
 * Skeleton — animated placeholder for loading states.
 * ───────────────────────────────────────────────────────────────────────────
 * Uses the existing `--skeleton-from` / `--skeleton-to` CSS vars from
 * globals.css so the shimmer matches the rest of the UI in both themes
 * (slightly darker tones for dark mode were already defined).
 */

import * as React from "react"
import { cn } from "@/lib/utils"

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-md",
        className,
      )}
      style={{
        background:
          "linear-gradient(90deg, var(--skeleton-from), var(--skeleton-to), var(--skeleton-from))",
        backgroundSize: "200% 100%",
      }}
      {...props}
    />
  )
}

export { Skeleton }
