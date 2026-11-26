/**
 * Route skeleton for /app/ideas/[id] — Section rail beside the report body.
 *
 * Next.js shows this the moment the user navigates, before the server has
 * finished, so the shell never blanks out between screens.
 */

import { RouteSkeleton, SkeletonHeader, SkeletonDetail } from "@/components/shared/route-skeleton"

export default function Loading() {
  return (
    <RouteSkeleton label="this idea">
      <SkeletonHeader action={false} />
      <SkeletonDetail railItems={8} bodyBlocks={3} />
    </RouteSkeleton>
  )
}
