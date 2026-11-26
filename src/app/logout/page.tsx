"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { clearPrivateStorage } from "@/lib/private-storage"

export default function LogoutPage() {
  const router = useRouter()
  const [done, setDone] = useState(false)

  useEffect(() => {
    // Private things kept in this browser (Nova chats, Growth settings) go too.
    clearPrivateStorage()
    fetch("/api/auth/logout", { method: "POST" })
      .then(() => {
        setDone(true)
        setTimeout(() => router.push("/login"), 1500)
      })
      .catch(() => {
        setDone(true)
        setTimeout(() => router.push("/login"), 1500)
      })
  }, [router])

  return (
    <div style={{
      minHeight: "100vh", backgroundColor: "var(--bg)",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontFamily: "Inter, system-ui, sans-serif",
    }}>
      <div style={{ textAlign: "center" }}>
        {done ? (
          <>
            <div style={{ fontSize: 20, fontWeight: 700, color: "var(--fg)", marginBottom: 8 }}>
              Signed out successfully
            </div>
            <div style={{ fontSize: 13, color: "var(--muted-fg)" }}>
              Redirecting to login…
            </div>
          </>
        ) : (
          <>
            <Loader2 style={{ width: 24, height: 24, color: "#FF7A00", animation: "spin 1s linear infinite", marginBottom: 12 }} />
            <div style={{ fontSize: 14, color: "var(--muted-fg)" }}>Signing you out…</div>
            <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
          </>
        )}
      </div>
    </div>
  )
}
