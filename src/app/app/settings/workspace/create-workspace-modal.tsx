"use client"

import { useState } from "react"
import { Building2, X, Loader2, Sparkles } from "lucide-react"
import { WORKSPACE_TYPES, type WorkspaceMode } from "@/lib/workspaces/types"
import { setActiveWorkspace } from "@/lib/actions/workspace"
import { toast } from "@/lib/toast"

interface CreateWorkspaceModalProps {
  open: boolean
  onClose: () => void
  onCreated: () => void
}

export function CreateWorkspaceModal({ open, onClose, onCreated }: CreateWorkspaceModalProps) {
  const [name, setName] = useState("")
  const [mode, setMode] = useState<WorkspaceMode>("solo")
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState("")

  if (!open) return null

  const handleCreate = async () => {
    if (!name.trim()) {
      setError("Please provide a workspace name")
      return
    }
    setCreating(true)
    setError("")
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), mode }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || "Failed to create workspace")
      }
      const newWs = await res.json()
      await setActiveWorkspace(newWs.id)
      toast({ kind: "success", title: "Workspace created successfully!" })
      onCreated()
      onClose()
      setName("")
    } catch (err: any) {
      setError(err?.message || "Failed to create workspace")
    } finally {
      setCreating(false)
    }
  }

  return (
    <div
      onClick={e => { if (e.target === e.currentTarget && !creating) onClose() }}
      style={{
        position: "fixed", inset: 0, zIndex: 1000,
        backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}
    >
      <div
        style={{
          width: "100%", maxWidth: 440, backgroundColor: "var(--card)",
          border: "1px solid var(--border)", borderRadius: 14, padding: 24,
          boxShadow: "0 20px 50px rgba(0,0,0,0.3)",
          fontFamily: "'Inter Tight', sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: 9, backgroundColor: "rgba(255,122,0,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Building2 style={{ width: 17, height: 17, color: "#FF7A00" }} />
            </div>
            <div>
              <p style={{ fontSize: 15, fontWeight: 700, color: "var(--fg)", margin: 0 }}>New Workspace</p>
              <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "2px 0 0" }}>Organize apps & teams in isolated spaces</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={creating}
            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", padding: 4 }}
          >
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)", display: "block", marginBottom: 6 }}>
              Workspace Name
            </label>
            <input
              autoFocus
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleCreate()}
              placeholder="e.g. Acme Studio, Beta Ventures"
              style={{
                width: "100%", padding: "9px 12px", backgroundColor: "var(--bg)",
                border: error ? "1px solid var(--destructive, #ef4444)" : "1px solid var(--border)",
                borderRadius: 8, fontSize: 13, color: "var(--fg)", outline: "none", boxSizing: "border-box",
              }}
            />
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)", display: "block", marginBottom: 6 }}>
              Workspace Type
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {WORKSPACE_TYPES.map(({ mode: m, label, hint }) => {
                const selected = mode === m
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    style={{
                      display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 3,
                      padding: "9px 10px", borderRadius: 8, cursor: "pointer", textAlign: "left",
                      backgroundColor: selected ? "rgba(255,122,0,0.08)" : "var(--bg)",
                      border: selected ? "1px solid #FF7A00" : "1px solid var(--border)",
                      transition: "all 0.12s ease",
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: selected ? 700 : 600, color: selected ? "#FF7A00" : "var(--fg)" }}>
                      {label}
                    </span>
                    <span style={{ fontSize: 10, color: "var(--muted-fg)", lineHeight: 1.3 }}>
                      {hint}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {error && (
            <p style={{ fontSize: 11.5, color: "var(--destructive, #ef4444)", margin: 0 }}>
              {error}
            </p>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 8, justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={onClose}
              disabled={creating}
              style={{
                padding: "8px 14px", borderRadius: 8, fontSize: 12.5, fontWeight: 600,
                border: "1px solid var(--border)", backgroundColor: "transparent",
                color: "var(--muted-fg)", cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button className="btn-std"
              type="button"
              onClick={handleCreate}
              disabled={creating || !name.trim()}
              style={{
                padding: "8px 16px", fontSize: 12.5, fontWeight: 700,
                cursor: creating || !name.trim() ? "not-allowed" : "pointer",
                opacity: creating || !name.trim() ? 0.65 : 1,
                display: "flex", alignItems: "center", gap: 6 }}
            >
              {creating ? <Loader2 style={{ width: 13, height: 13, animation: "spin 1s linear infinite" }} /> : <Sparkles style={{ width: 13, height: 13 }} />}
              <span>{creating ? "Creating…" : "Create Workspace"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
