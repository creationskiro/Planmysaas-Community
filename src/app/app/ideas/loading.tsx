/**
 * Route skeleton for /app/ideas — The validation runs list.
 *
 * Next.js shows this the moment the user navigates, before the server has
 * finished, so the shell never blanks out between screens.
 */

import { RouteSkeleton, SkeletonHeader, SkeletonTable } from "@/components/shared/route-skeleton"

export default function Loading() {
  return (
    <RouteSkeleton label="your ideas">
      <SkeletonHeader />
      <SkeletonTable rows={8} columns={4} />
    </RouteSkeleton>
  )
}
