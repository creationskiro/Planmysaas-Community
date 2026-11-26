/**
 * Route skeleton for /app/dashboard — Header, the credit and usage tiles, then the project cards.
 *
 * Next.js shows this the moment the user navigates, before the server has
 * finished, so the shell never blanks out between screens.
 */

import { RouteSkeleton, SkeletonHeader, SkeletonStatRow, SkeletonCardGrid } from "@/components/shared/route-skeleton"

export default function Loading() {
  return (
    <RouteSkeleton label="your dashboard">
      <SkeletonHeader />
      <SkeletonStatRow count={4} />
      <SkeletonCardGrid count={6} />
    </RouteSkeleton>
  )
}
