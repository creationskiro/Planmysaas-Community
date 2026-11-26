"use client"
// Audit fix #7.2: was a useless redirect to /phases that landed on the
// default "summary" tab (the user clicked "Release Planning" expecting
// the releases view). Now redirects with ?tab=releases — phases page
// (audit fix #7.1) reads this and lands on the Releases tab directly.
//
// Long-term, this should become a real standalone page; for now the
// redirect is preserved so the sidebar link keeps working.
import { useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
export default function Redirect() {
  const params = useParams()
  const router = useRouter()
  useEffect(() => {
    router.replace(`/app/projects/${params?.id}/phases?tab=releases`)
  }, [params, router])
  return null
}
