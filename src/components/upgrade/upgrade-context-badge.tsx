"use client"

// UpgradeContextBadge — small "Using scan from X" pill that renders next
// to the Generate button on upgrade-aware stages (architecture, features,
// prompts, research). Tells the user the upcoming generation will be
// upgrade-mode-aware (using their scanned existing app as ground truth)
// instead of greenfield-default.
//
// Renders NOTHING when the project has no scan — safe to drop anywhere.
// Click → navigates to the project's /upgrade page so the user can see
// the underlying scan data.

import { useEffect, useState } from "react"
import Link from "next/link"
import { Shield, AlertTriangle } from "lucide-react"

interface ScanRunSummary {
  id:         string
  status:     "ok" | "partial" | "failed"
  finishedAt: string
}

export function UpgradeContextBadge({ projectId }: { projectId: string }) {
  const [latest, setLatest] = useState<ScanRunSummary | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(`/api/projects/${projectId}/upgrade/runs`)
      .then(r => r.ok ? r.json() : [])
      .then((rows: any[]) => {
        if (cancelled) return
        const ok = (rows ?? []).find(r => r.status === "ok" || r.status === "partial")
        setLatest(ok ?? null)
        setLoaded(true)
      })
      .catch(() => { if (!cancelled) setLoaded(true) })
    return () => { cancelled = true }
  }, [projectId])

  if (!loaded || !latest) return null

  const days = Math.max(0, Math.round((Date.now() - new Date(latest.finishedAt).getTime()) / 86400000))
  const isStale = days > 30
  const Icon = isStale ? AlertTriangle : Shield
  const color = isStale ? "var(--warning)" : "var(--success)"

  return (
    <Link
      href={`/app/projects/${projectId}/upgrade/scans/${latest.id}`}
      title={isStale
        ? `Scan is ${days} days old — re-run to refresh upgrade context`
        : `This generation will respect your scanned existing app (${days}d ago)`}
      style={{
        display:        "inline-flex",
        alignItems:     "center",
        gap:            5,
        padding:        "4px 9px",
        fontSize:       11,
        fontWeight:     600,
        color,
        backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)`,
        border:         `1px solid color-mix(in srgb, ${color} 30%, transparent)`,
        borderRadius:   99,
        textDecoration: "none",
        whiteSpace:     "nowrap",
      }}
    >
      <Icon size={11} />
      {isStale ? `Scan ${days}d old · refresh` : `Using scan · ${days}d ago`}
    </Link>
  )
}
