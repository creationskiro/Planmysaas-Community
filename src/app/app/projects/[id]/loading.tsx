/**
 * Route skeleton for /app/projects/[id] — Section rail on the left, generated blueprint blocks on the right.
 *
 * Next.js shows this the moment the user navigates, before the server has
 * finished, so the shell never blanks out between screens.
 */

import { RouteSkeleton, SkeletonHeader, SkeletonDetail } from "@/components/shared/route-skeleton"

export default function Loading() {
  return (
    <RouteSkeleton label="this project">
      <SkeletonHeader action={false} />
      <SkeletonDetail railItems={9} bodyBlocks={3} />
    </RouteSkeleton>
  )
}
