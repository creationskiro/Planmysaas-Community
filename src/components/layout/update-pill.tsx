"use client"

// "Update available" pill in the top bar. Shows only when the daily telemetry
// reply named a newer release (see src/lib/telemetry/ping.ts). Dismissal is
// remembered per version in this browser.

import { useEffect, useState } from "react"
import { ArrowUpCircle, X } from "lucide-react"

type Update = { version: string; url: string; notes?: string }

const KEY = "pms-ce-update-dismissed"

export function UpdatePill() {
  const [update, setUpdate] = useState<Update | null>(null)

  useEffect(() => {
    let alive = true
    fetch("/api/ce/update")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { update?: Update | null } | null) => {
        const u = d?.update
        if (!alive || !u) return
        let dismissed: string | null = null
        try { dismissed = localStorage.getItem(KEY) } catch { /* storage blocked */ }
        if (dismissed !== u.version) setUpdate(u)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  if (!update) return null

  const dismiss = () => {
    try { localStorage.setItem(KEY, update.version) } catch { /* storage blocked */ }
    setUpdate(null)
  }

  return (
    <div className="hidden items-center gap-1 rounded-full border border-primary/30 px-2.5 py-1 text-xs text-foreground sm:flex">
      <ArrowUpCircle className="size-3.5 text-primary" aria-hidden />
      <a href={update.url} target="_blank" rel="noopener noreferrer" title={update.notes} className="hover:underline">
        Version {update.version} is available
      </a>
      <button type="button" onClick={dismiss} aria-label="Dismiss update notice" className="ml-0.5 text-muted-foreground hover:text-foreground">
        <X className="size-3.5" />
      </button>
    </div>
  )
}
