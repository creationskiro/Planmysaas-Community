"use client"

import { mutate as refreshCache } from "swr"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { Archive, ChevronDown, ChevronRight, RotateCcw, Trash2, Loader2 } from "lucide-react"
import { toast } from "@/lib/toast"
import { confirmAction } from "@/components/shared/confirm-dialog"

interface ArchivedProject {
  id: string
  name: string
  category: string | null
  projectType: string | null
  updatedAt: string
}

export function ArchivedProjectsSection({ projects }: { projects: ArchivedProject[] }) {
  const router = useRouter()
  const [expanded, setExpanded] = useState(false)
  const [loading, setLoading] = useState<string | null>(null)

  const handleRestore = async (id: string) => {
    setLoading(`restore-${id}`)
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "active" }),
      })
      if (res.ok) {
        toast({ kind: "success", title: "Project restored", message: "Project moved back to active" })
        router.refresh()
      } else {
        toast({ kind: "error", title: "Restore failed" })
      }
    } finally {
      setLoading(null)
    }
  }

  const handleDelete = async (id: string) => {
    setLoading(`delete-${id}`)
    try {
      const res = await fetch(`/api/projects/${id}`, { method: "DELETE" })
      if (res.ok) {
        // Not "permanently" any more: the delete tombstones the row and the
        // purge cron removes it after 30 days. Saying permanent would be a
        // promise the system no longer keeps, in the one direction where
        // over-promising costs the founder their work.
        toast({ kind: "success", title: "Project deleted", message: "Recoverable for 30 days, then removed for good" })
        void refreshCache("/api/workspaces")  // workspace project counts (sidebar + settings)
        router.refresh()
      } else {
        toast({ kind: "error", title: "Delete failed" })
      }
    } finally {
      setLoading(null)
    }
  }

  function timeAgo(dateStr: string) {
    const diff = (Date.now() - new Date(dateStr).getTime()) / 1000
    if (diff < 60) return "just now"
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
    return `${Math.floor(diff / 86400)}d ago`
  }

  return (
    <div style={{ marginTop: 32 }}>
      {/* Archive header — toggle */}
      <button
        onClick={() => setExpanded(v => !v)}
        style={{
          display: "flex", alignItems: "center", gap: 8,
          padding: "10px 0", width: "100%", border: "none",
          background: "none", cursor: "pointer", textAlign: "left",
        }}
      >
        {expanded
          ? <ChevronDown style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />
          : <ChevronRight style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />
        }
        <Archive style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
          Archive
        </span>
        <span style={{
          fontSize: 11, fontWeight: 600, color: "var(--muted-fg)",
          backgroundColor: "var(--muted)", padding: "1px 8px",
          borderRadius: 10, marginLeft: 2,
        }}>
          {projects.length}
        </span>
      </button>

      {/* Archived projects list */}
      {expanded && (
        <div style={{
          backgroundColor: "var(--card)", border: "1px solid var(--border)",
          borderRadius: 10, overflow: "hidden", marginTop: 4,
        }}>
          {projects.map((p, i) => (
            <div
              key={p.id}
              style={{
                display: "flex", alignItems: "center", gap: 12,
                padding: "12px 16px",
                borderBottom: i < projects.length - 1 ? "1px solid var(--border)" : "none",
                opacity: 0.75,
              }}
            >
              <Archive style={{ width: 14, height: 14, color: "var(--muted-fg)", flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{
                  fontSize: 13, fontWeight: 500, color: "var(--fg)",
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}>
                  {p.name}
                </p>
                <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 1 }}>
                  {p.category ?? "SaaS"} · Archived {timeAgo(p.updatedAt)}
                </p>
              </div>

              {/* Restore button */}
              <button
                onClick={() => handleRestore(p.id)}
                disabled={!!loading}
                title="Restore to active"
                style={{
                  display: "flex", alignItems: "center", gap: 5,
                  padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: 500,
                  border: "1px solid var(--border)", backgroundColor: "var(--card)",
                  color: "var(--success)", cursor: loading ? "wait" : "pointer",
                  transition: "all 0.1s",
                }}
              >
                {loading === `restore-${p.id}`
                  ? <Loader2 style={{ width: 12, height: 12 }} className="animate-spin" />
                  : <RotateCcw style={{ width: 12, height: 12 }} />
                }
                Restore
              </button>

              {/* Permanently delete button */}
              <button
                onClick={async () => {
                  const { confirmed } = await confirmAction({
                    title: `Permanently delete "${p.name}"?`,
                    description: "The project and everything generated inside it are removed.",
                    details: ["Blueprints, prompts and exports for this project go with it."],
                    confirmLabel: "Delete permanently",
                    tone: "danger",
                    typeToConfirm: p.name,
                  })
                  if (confirmed) handleDelete(p.id)
                }}
                disabled={!!loading}
                title="Delete permanently"
                style={{
                  display: "flex", alignItems: "center", justifyContent: "center",
                  width: 30, height: 30, borderRadius: 6,
                  border: "1px solid var(--border)", backgroundColor: "var(--card)",
                  color: "var(--destructive)", cursor: loading ? "wait" : "pointer",
                  transition: "all 0.1s",
                }}
              >
                {loading === `delete-${p.id}`
                  ? <Loader2 style={{ width: 12, height: 12 }} className="animate-spin" />
                  : <Trash2 style={{ width: 12, height: 12 }} />
                }
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
