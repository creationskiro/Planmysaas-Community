"use client"

import { useState } from "react"
import { AlertTriangle, Trash2, LogOut, Loader2 } from "lucide-react"
import { toast } from "@/lib/toast"
import type { WorkspaceWithMembership } from "./types"

interface DeleteOrLeaveModalProps {
  workspace: WorkspaceWithMembership | null
  mode: "delete" | "leave"
  onClose: () => void
  onSuccess: () => void
}

export function DeleteOrLeaveModal({
  workspace,
  mode,
  onClose,
  onSuccess,
}: DeleteOrLeaveModalProps) {
  const [confirmName, setConfirmName] = useState("")
  const [busy, setBusy] = useState(false)

  if (!workspace) return null

  const isDelete = mode === "delete"

  const handleAction = async () => {
    if (isDelete && confirmName !== workspace.name) return
    setBusy(true)
    try {
      if (isDelete) {
        const res = await fetch(`/api/workspaces/${workspace.id}`, { method: "DELETE" })
        if (!res.ok) {
          const body = await res.json().catch(() => ({}))
          throw new Error(body.error || "Failed to delete workspace")
        }
        toast({ kind: "success", title: "Workspace deleted" })
      } else {
        const res = await fetch(`/api/workspaces/${workspace.id}/leave`, { method: "POST" })
        if (!res.ok) {
          const body = await res.json().catch(() => ({}))
          throw new Error(body.error || "Failed to leave workspace")
        }
        toast({ kind: "success", title: `Left ${workspace.name}` })
      }
      onSuccess()
      onClose()
      window.location.reload()
    } catch (err: any) {
      toast({ kind: "error", title: err?.message || "Action failed" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      onClick={() => { if (!busy) onClose() }}
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        backgroundColor: "rgba(0,0,0,0.65)", backdropFilter: "blur(4px)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 440, backgroundColor: "var(--card)",
          border: "1px solid var(--border)", borderRadius: 14, padding: 24,
          boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
          fontFamily: "'Inter Tight', sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <div
            style={{
              width: 38, height: 38, borderRadius: 10,
              backgroundColor: "rgba(239,68,68,0.1)",
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}
          >
            <AlertTriangle style={{ width: 20, height: 20, color: "var(--destructive, #ef4444)" }} />
          </div>
          <div>
            <p style={{ fontSize: 15, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
              {isDelete ? "Delete workspace?" : "Leave workspace?"}
            </p>
            <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "2px 0 0" }}>
              {isDelete
                ? "Its projects go with it, for every member."
                : `You lose access to ${workspace.name} and its projects.`}
            </p>
          </div>
        </div>

        <div
          style={{
            padding: "12px 14px", borderRadius: 8,
            backgroundColor: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.15)",
            marginBottom: 16, fontSize: 12, color: "var(--fg)", lineHeight: 1.5,
          }}
        >
          {isDelete ? (
            <span>
              All projects, plans, architectural blueprints, and associated team data in <strong>{workspace.name}</strong> will be permanently wiped.
            </span>
          ) : (
            <span>
              You were assigned by <strong>{workspace.owner?.name || workspace.owner?.email || "the owner"}</strong>. You will no longer be able to collaborate unless re-invited.
            </span>
          )}
        </div>

        {isDelete && (
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: "var(--muted-fg)", display: "block", marginBottom: 6 }}>
              Type <strong style={{ color: "var(--fg)" }}>{workspace.name}</strong> to confirm
            </label>
            <input
              autoFocus
              value={confirmName}
              onChange={e => setConfirmName(e.target.value)}
              placeholder={workspace.name}
              style={{
                width: "100%", padding: "9px 12px", backgroundColor: "var(--bg)",
                border: "1px solid var(--border)", borderRadius: 7, fontSize: 13,
                color: "var(--fg)", outline: "none", boxSizing: "border-box",
              }}
            />
          </div>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            style={{
              padding: "8px 14px", borderRadius: 7, fontSize: 12.5, fontWeight: 600,
              backgroundColor: "transparent", border: "1px solid var(--border)",
              color: "var(--muted-fg)", cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button className="btn-std btn-danger"
            type="button"
            onClick={handleAction}
            disabled={busy || (isDelete && confirmName !== workspace.name)}
            style={{
              padding: "8px 16px", fontSize: 12.5, fontWeight: 700,
              cursor: busy || (isDelete && confirmName !== workspace.name) ? "not-allowed" : "pointer",
              opacity: busy || (isDelete && confirmName !== workspace.name) ? 0.6 : 1,
              display: "flex", alignItems: "center", gap: 6 }}
          >
            {busy ? (
              <Loader2 style={{ width: 13, height: 13, animation: "spin 1s linear infinite" }} />
            ) : isDelete ? (
              <Trash2 style={{ width: 13, height: 13 }} />
            ) : (
              <LogOut style={{ width: 13, height: 13 }} />
            )}
            <span>{busy ? "Processing…" : isDelete ? "Delete permanently" : "Leave workspace"}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
