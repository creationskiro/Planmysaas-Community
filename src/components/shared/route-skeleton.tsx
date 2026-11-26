/**
 * components/shared/route-skeleton.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * The pieces a route-level `loading.tsx` is built from.
 *
 * Why shaped skeletons rather than a spinner: a spinner says "wait" and
 * nothing else, so the page appears to jump into existence when it arrives. A
 * skeleton in the shape of the real screen keeps the layout still, tells the
 * user which screen is coming, and makes a slow route feel like it is already
 * half there. Next.js renders these instantly on navigation, before the server
 * has finished the page.
 *
 * Rules these follow:
 *   • Same paddings and radii as the real surfaces, so nothing shifts when the
 *     content lands.
 *   • One live region per route, not per block — a screen reader should hear
 *     "Loading dashboard", once.
 *   • The pulse animation is Tailwind's `animate-pulse`, which browsers stop
 *     for users who ask for reduced motion.
 */

import { Skeleton } from "@/components/ui/skeleton"

/** Wraps a route skeleton: page padding, the live region, and the label. */
export function RouteSkeleton({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="flex h-full w-full flex-col gap-6 overflow-hidden p-6 md:p-8"
    >
      <span className="sr-only">Loading {label}</span>
      {children}
    </div>
  )
}

/** Page title, subtitle and the action button that usually sits opposite. */
export function SkeletonHeader({ action = true }: { action?: boolean }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-3.5 w-80 max-w-full" />
      </div>
      {action && <Skeleton className="h-9 w-32 rounded-[var(--radius)]" />}
    </div>
  )
}

/** A row of summary tiles. */
export function SkeletonStatRow({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-[var(--radius)] border border-border bg-card p-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-6 w-16" />
        </div>
      ))}
    </div>
  )
}

/** Cards in a responsive grid — project lists, channel lists, template pickers. */
export function SkeletonCardGrid({ count = 6, lines = 3 }: { count?: number; lines?: number }) {
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-[var(--radius)] border border-border bg-card p-5">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-[var(--radius)]" />
            <Skeleton className="h-4 w-32" />
          </div>
          {Array.from({ length: lines }).map((_, j) => (
            <Skeleton key={j} className="h-3" style={{ width: `${92 - j * 18}%` }} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** A table or a list of rows with a leading avatar-ish block. */
export function SkeletonTable({ rows = 8, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div className="overflow-hidden rounded-[var(--radius)] border border-border">
      <div className="flex items-center gap-4 border-b border-border bg-muted/40 px-4 py-3">
        {Array.from({ length: columns }).map((_, i) => (
          <Skeleton key={i} className="h-3" style={{ width: i === 0 ? "28%" : `${Math.round(60 / (columns - 1))}%` }} />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 border-b border-border/60 px-4 py-3 last:border-b-0">
          {Array.from({ length: columns }).map((_, i) => (
            <Skeleton key={i} className="h-3.5" style={{ width: i === 0 ? "28%" : `${Math.round(60 / (columns - 1))}%` }} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Detail layout: a narrow rail of sections beside the main body. */
export function SkeletonDetail({ railItems = 7, bodyBlocks = 4 }: { railItems?: number; bodyBlocks?: number }) {
  return (
    <div className="flex min-h-0 flex-1 gap-6">
      <div className="hidden w-56 shrink-0 flex-col gap-2.5 md:flex">
        {Array.from({ length: railItems }).map((_, i) => (
          <Skeleton key={i} className="h-8 rounded-[var(--radius)]" style={{ width: `${100 - (i % 3) * 12}%` }} />
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {Array.from({ length: bodyBlocks }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2.5 rounded-[var(--radius)] border border-border bg-card p-5">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="h-3 w-8/12" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Form-shaped skeleton for settings screens. */
export function SkeletonForm({ fields = 5 }: { fields?: number }) {
  return (
    <div className="flex max-w-2xl flex-col gap-5 rounded-[var(--radius)] border border-border bg-card p-6">
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-9 w-full rounded-[var(--radius)]" />
        </div>
      ))}
      <Skeleton className="h-9 w-28 rounded-[var(--radius)]" />
    </div>
  )
}
