/**
 * Route skeleton for /app/projects — A grid of project cards behind the page header.
 *
 * Next.js shows this the moment the user navigates, before the server has
 * finished, so the shell never blanks out between screens.
 */

import { RouteSkeleton, SkeletonHeader, SkeletonCardGrid } from "@/components/shared/route-skeleton"

export default function Loading() {
  return (
    <RouteSkeleton label="your projects">
      <SkeletonHeader />
      <SkeletonCardGrid count={9} lines={2} />
    </RouteSkeleton>
  )
}
