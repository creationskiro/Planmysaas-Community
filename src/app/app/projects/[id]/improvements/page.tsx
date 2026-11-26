"use client"
import { useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
export default function Redirect() {
  const params = useParams()
  const router = useRouter()
  useEffect(() => { router.replace(`/app/projects/${params?.id}/backlog`) }, [params, router])
  return null
}
