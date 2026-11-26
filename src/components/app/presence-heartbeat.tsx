"use client"

/**
 * Keeps the signed-in user's "online" status fresh for the admin panel while a
 * tab is open and visible. Pauses in background tabs (no pings, so the user
 * drops offline after ONLINE_WINDOW_MS) and pings at once when the tab comes
 * back. See src/lib/presence.ts.
 */
import { useEffect } from "react"
import { HEARTBEAT_MS } from "@/lib/presence"

export function PresenceHeartbeat() {
  useEffect(() => {
    const beat = () => {
      if (document.visibilityState !== "visible") return
      void fetch("/api/presence", { method: "POST", keepalive: true }).catch(() => {})
    }
    beat()
    const timer = window.setInterval(beat, HEARTBEAT_MS)
    document.addEventListener("visibilitychange", beat)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", beat)
    }
  }, [])
  return null
}
