"use client"

import { useEffect } from "react"
import { useParams, useRouter } from "next/navigation"

/**
 * Canvas page now lives inside Architecture as a tab.
 * This page redirects for backwards compatibility.
 */
export default function CanvasRedirect() {
  const params = useParams()
  const router = useRouter()
  const projectId = params?.id as string

  useEffect(() => {
    router.replace(`/app/projects/${projectId}/architecture?view=canvas`)
  }, [projectId, router])

  return null
}
