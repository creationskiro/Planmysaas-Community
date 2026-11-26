/**
 * Route skeleton for /app — Fallback for any /app route without a closer skeleton.
 *
 * Next.js shows this the moment the user navigates, before the server has
 * finished, so the shell never blanks out between screens.
 */

import { RouteSkeleton, SkeletonHeader, SkeletonStatRow, SkeletonCardGrid } from "@/components/shared/route-skeleton"

export default function Loading() {
  return (
    <RouteSkeleton label="the workspace">
      <SkeletonHeader />
      <SkeletonStatRow />
      <SkeletonCardGrid count={6} />
    </RouteSkeleton>
  )
}
