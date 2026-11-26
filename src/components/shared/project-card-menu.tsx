"use client"

import { mutate as refreshCache } from "swr"
import { useState, useRef, useEffect } from "react"
import { useRouter } from "next/navigation"
import {
  MoreHorizontal, Trash2, Copy, FolderInput, Archive,
  Pencil, ExternalLink, Loader2, Plus, ArrowRight, Check,
} from "lucide-react"
import { toast } from "@/lib/toast"

interface ProjectCardMenuProps {
  projectId: string
  projectName: string
}

type MenuView = "main" | "workspace-picker"

interface Workspace {
  id: string
  name: string
  _count: { projects: number }
}

export function ProjectCardMenu({ projectId, projectName }: ProjectCardMenuProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<MenuView>("main")
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [renameMode, setRenameMode] = useState(false)
  const [newName, setNewName] = useState(projectName)
  const [loading, setLoading] = useState<string | null>(null)

  // Workspace picker state
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [wsLoading, setWsLoading] = useState(false)
  const [moveAction, setMoveAction] = useState<"move" | "copy">("move")
  const [newWsName, setNewWsName] = useState("")
  const [creatingWs, setCreatingWs] = useState(false)

  const menuRef = useRef<HTMLDivElement>(null)

  // Close on outside click
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeMenu()
      }
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open])

  const closeMenu = () => {
    setOpen(false)
    setView("main")
    setConfirmDelete(false)
    setRenameMode(false)
    setNewWsName("")
    setCreatingWs(false)
  }

  const fetchWorkspaces = async () => {
    setWsLoading(true)
    try {
      const res = await fetch("/api/workspaces")
      if (res.ok) setWorkspaces(await res.json())
    } finally {
      setWsLoading(false)
    }
  }

  const openWorkspacePicker = (action: "move" | "copy") => {
    setMoveAction(action)
    setView("workspace-picker")
    fetchWorkspaces()
  }

  const handleMoveToWorkspace = async (targetWorkspaceId: string) => {
    setLoading(`ws-${targetWorkspaceId}`)
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: moveAction,
          targetWorkspaceId,
        }),
      })
      if (res.ok) {
        const wsName = workspaces.find(w => w.id === targetWorkspaceId)?.name ?? "workspace"
        toast({ kind: "success", title: moveAction === "move" ? "Project moved" : "Project copied", message: `"${projectName}" ${moveAction === "move" ? "moved to" : "copied to"} ${wsName}` })
        closeMenu()
        router.refresh()
      } else {
        toast({ kind: "error", title: "Action failed", message: "Could not complete the operation" })
      }
    } finally {
      setLoading(null)
    }
  }

  const handleCreateWorkspace = async () => {
    if (!newWsName.trim()) return
    setCreatingWs(true)
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newWsName.trim() }),
      })
      if (res.ok) {
        const ws = await res.json()
        // Auto-move/copy to the new workspace
        await handleMoveToWorkspace(ws.id)
      }
    } finally {
      setCreatingWs(false)
    }
  }

  const handleAction = async (action: string) => {
    if (action === "open") {
      router.push(`/app/projects/${projectId}/overview`)
      closeMenu()
      return
    }

    if (action === "delete") {
      if (!confirmDelete) { setConfirmDelete(true); return }
      setLoading("delete")
      try {
        const res = await fetch(`/api/projects/${projectId}`, { method: "DELETE" })
        if (res.ok) { toast({ kind: "success", title: "Project deleted", message: `"${projectName}" can be recovered for 30 days` }); closeMenu(); void refreshCache("/api/workspaces"); router.refresh() }
        else toast({ kind: "error", title: "Delete failed" })
      } finally { setLoading(null); setConfirmDelete(false) }
      return
    }

    if (action === "duplicate") {
      setLoading("duplicate")
      try {
        const res = await fetch(`/api/projects/${projectId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "duplicate" }),
        })
        if (res.ok) { toast({ kind: "success", title: "Project duplicated", message: `"${projectName}" has been copied` }); closeMenu(); router.refresh() }
        else toast({ kind: "error", title: "Duplicate failed" })
      } finally { setLoading(null) }
      return
    }

    if (action === "archive") {
      setLoading("archive")
      try {
        const res = await fetch(`/api/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "archived" }),
        })
        if (res.ok) { toast({ kind: "success", title: "Project archived", message: `"${projectName}" moved to archive` }); closeMenu(); router.refresh() }
        else toast({ kind: "error", title: "Archive failed" })
      } finally { setLoading(null) }
      return
    }

    if (action === "rename") {
      if (!renameMode) { setRenameMode(true); return }
      if (!newName.trim()) return
      setLoading("rename")
      try {
        const res = await fetch(`/api/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: newName.trim() }),
        })
        if (res.ok) { toast({ kind: "success", title: "Project renamed", message: `Renamed to "${newName.trim()}"` }); closeMenu(); router.refresh() }
        else toast({ kind: "error", title: "Rename failed" })
      } finally { setLoading(null) }
      return
    }

    if (action === "copyId") {
      navigator.clipboard?.writeText(projectId)
      toast({ kind: "info", title: "Copied", message: "Project ID copied to clipboard" })
      closeMenu()
      return
    }

    if (action === "moveTo") { openWorkspacePicker("move"); return }
    if (action === "copyTo") { openWorkspacePicker("copy"); return }
  }

  const menuItems = [
    { key: "open",      label: "Open Project",          icon: ExternalLink, color: "var(--fg)" },
    { key: "rename",    label: "Rename",                icon: Pencil,       color: "var(--fg)" },
    { key: "duplicate", label: "Duplicate",             icon: Copy,         color: "var(--fg)" },
    { key: "moveTo",    label: "Move to Workspace",     icon: FolderInput,  color: "var(--fg)" },
    { key: "copyTo",    label: "Copy to Workspace",     icon: Copy,         color: "var(--fg)" },
    { key: "copyId",    label: "Copy Project ID",       icon: Check,        color: "var(--fg)" },
    { key: "archive",   label: "Archive",               icon: Archive,      color: "#d97706" },
    { key: "divider",   label: "",                      icon: null,         color: "" },
    { key: "delete",    label: "Delete Project",        icon: Trash2,       color: "#dc2626" },
  ]

  const btnStyle = (hoverBg: string, color: string): React.CSSProperties => ({
    width: "100%", display: "flex", alignItems: "center", gap: 10,
    padding: "9px 14px", border: "none", cursor: loading ? "wait" : "pointer",
    backgroundColor: "transparent", color, fontSize: 12, fontWeight: 500,
    transition: "background 0.1s", textAlign: "left",
  })

  return (
    <div ref={menuRef} style={{ position: "relative", zIndex: 10 }}>
      {/* Three-dot button */}
      <button
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(v => !v); setView("main"); setConfirmDelete(false); setRenameMode(false) }}
        style={{
          width: 28, height: 28, borderRadius: 7,
          border: `1px solid ${open ? "#FF7A00" : "var(--border)"}`,
          backgroundColor: open ? "rgba(255,122,0,0.06)" : "var(--card)",
          cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
          transition: "all 0.12s", color: open ? "#FF7A00" : "var(--muted-fg)",
        }}
        aria-label="Project actions"
      >
        <MoreHorizontal style={{ width: 14, height: 14 }} />
      </button>

      {/* Dropdown */}
      {open && (
        <div
          onClick={(e) => { e.preventDefault(); e.stopPropagation() }}
          style={{
            position: "absolute", top: "calc(100% + 6px)", right: 0,
            width: 240, backgroundColor: "var(--card)",
            border: "1px solid var(--border)", borderRadius: 10,
            boxShadow: "0 8px 30px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.06)",
            overflow: "hidden", zIndex: 50,
          }}
        >
          {/* ── Main menu ── */}
          {view === "main" && (
            <>
              {/* Rename input */}
              {renameMode && (
                <div style={{ padding: "10px 12px", borderBottom: "1px solid var(--border)" }}>
                  <input
                    autoFocus value={newName} onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleAction("rename") }}
                    placeholder="Project name"
                    style={{
                      width: "100%", padding: "6px 10px", fontSize: 12,
                      border: "1px solid var(--border)", borderRadius: 6,
                      backgroundColor: "var(--bg)", color: "var(--fg)", outline: "none",
                    }}
                  />
                  <button className="btn-std" onClick={() => handleAction("rename")} disabled={loading === "rename"}
                    style={{
                      marginTop: 6, width: "100%", padding: "5px 0", fontSize: 11,
                      fontWeight: 600 }}
                  >
                    {loading === "rename" ? "Saving…" : "Save"}
                  </button>
                </div>
              )}

              {menuItems.map((item) => {
                if (item.key === "divider") return <div key="divider" style={{ height: 1, backgroundColor: "var(--border)", margin: "4px 0" }} />
                const Icon = item.icon!
                const isLoading = loading === item.key
                const isDeleteConfirm = item.key === "delete" && confirmDelete

                return (
                  <button
                    key={item.key} onClick={() => handleAction(item.key)} disabled={!!loading}
                    style={{ ...btnStyle("", item.color), backgroundColor: isDeleteConfirm ? "#fff5f5" : "transparent" }}
                    onMouseEnter={(e) => { if (!loading) e.currentTarget.style.backgroundColor = item.key === "delete" ? "#fff5f5" : "var(--muted)" }}
                    onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = isDeleteConfirm ? "#fff5f5" : "transparent" }}
                  >
                    {isLoading ? <Loader2 style={{ width: 14, height: 14, flexShrink: 0 }} className="animate-spin" /> : <Icon style={{ width: 14, height: 14, flexShrink: 0, color: item.color }} />}
                    <span style={{ flex: 1 }}>{isDeleteConfirm ? "Click again to confirm" : item.label}</span>
                    {(item.key === "moveTo" || item.key === "copyTo") && <ArrowRight style={{ width: 12, height: 12, color: "var(--muted-fg)" }} />}
                  </button>
                )
              })}
            </>
          )}

          {/* ── Workspace picker ── */}
          {view === "workspace-picker" && (
            <>
              {/* Header */}
              <div style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "10px 14px", borderBottom: "1px solid var(--border)",
              }}>
                <button
                  onClick={() => setView("main")}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "center",
                    width: 24, height: 24, borderRadius: 5, border: "1px solid var(--border)",
                    backgroundColor: "var(--card)", cursor: "pointer", color: "var(--fg)", fontSize: 14,
                  }}
                >
                  ←
                </button>
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)" }}>
                  {moveAction === "move" ? "Move" : "Copy"} to Workspace
                </span>
              </div>

              {/* Workspace list */}
              <div style={{ maxHeight: 240, overflowY: "auto" }}>
                {wsLoading ? (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
                    <Loader2 style={{ width: 16, height: 16, color: "#FF7A00" }} className="animate-spin" />
                  </div>
                ) : workspaces.length === 0 ? (
                  <p style={{ padding: "16px 14px", fontSize: 12, color: "var(--muted-fg)", textAlign: "center" }}>No workspaces found</p>
                ) : (
                  workspaces.map((ws) => (
                    <button
                      key={ws.id}
                      onClick={() => handleMoveToWorkspace(ws.id)}
                      disabled={!!loading}
                      style={{
                        width: "100%", display: "flex", alignItems: "center", gap: 10,
                        padding: "10px 14px", border: "none", cursor: loading ? "wait" : "pointer",
                        backgroundColor: "transparent", textAlign: "left",
                        transition: "background 0.1s",
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = "var(--muted)" }}
                      onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = "transparent" }}
                    >
                      <div style={{
                        width: 28, height: 28, borderRadius: 7,
                        backgroundColor: "rgba(255,122,0,0.08)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        flexShrink: 0,
                      }}>
                        <FolderInput style={{ width: 13, height: 13, color: "#FF7A00" }} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 12, fontWeight: 500, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {ws.name}
                        </p>
                        <p style={{ fontSize: 10, color: "var(--muted-fg)" }}>
                          {ws._count.projects} project{ws._count.projects !== 1 ? "s" : ""}
                        </p>
                      </div>
                      {loading === `ws-${ws.id}` && <Loader2 style={{ width: 14, height: 14, flexShrink: 0 }} className="animate-spin" />}
                    </button>
                  ))
                )}
              </div>

              {/* Create new workspace */}
              <div style={{ borderTop: "1px solid var(--border)", padding: "10px 12px" }}>
                <p style={{ fontSize: 10, fontWeight: 600, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>
                  Or create new
                </p>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    value={newWsName} onChange={(e) => setNewWsName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleCreateWorkspace() }}
                    placeholder="Workspace name"
                    style={{
                      flex: 1, padding: "6px 10px", fontSize: 12,
                      border: "1px solid var(--border)", borderRadius: 6,
                      backgroundColor: "var(--bg)", color: "var(--fg)", outline: "none",
                    }}
                  />
                  <button
                    onClick={handleCreateWorkspace}
                    disabled={creatingWs || !newWsName.trim()}
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "center",
                      width: 32, height: 32, borderRadius: 6, border: "none",
                      backgroundColor: newWsName.trim() ? "#FF7A00" : "var(--muted)",
                      color: "#fff", cursor: newWsName.trim() ? "pointer" : "default",
                    }}
                  >
                    {creatingWs ? <Loader2 style={{ width: 14, height: 14 }} className="animate-spin" /> : <Plus style={{ width: 14, height: 14 }} />}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
