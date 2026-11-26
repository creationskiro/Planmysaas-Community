"use client"

/**
 * IdeaCardMenu — three-dot actions menu on each card in /app/ideas.
 * ───────────────────────────────────────────────────────────────────────────
 * Mirrors the project-card-menu pattern (location, three-dot trigger,
 * dropdown, type-to-confirm destructive). Idea-specific scope:
 *
 *   - Open                  — push /app/ideas/[id]
 *   - Copy ID               — copies the idea ID to clipboard
 *   - Archive / Restore     — DELETE /api/ideas/[id] = soft-delete (sets
 *                             deletedAt + status="abandoned"). Same endpoint
 *                             for both archive + restore (toggles state).
 *
 * Why not Rename / Duplicate / Move-to-workspace:
 *   PATCH/POST endpoints for those don't exist on /api/ideas/[id] yet (only
 *   GET + DELETE). Shipping a menu item that 404s would be worse than not
 *   shipping it. Add them when the APIs land.
 *
 * Type-to-confirm: archived deletion is soft (recoverable for 30 days via
 * cron purge), so a single-click confirm is enough — not the full safety-OTP
 * gate that hard-deletes need (per catastrophic-action protocol memory).
 */

import { useState, useRef, useEffect } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import {
  MoreHorizontal, Trash2, Archive, ArchiveRestore, Download, RefreshCw,
  Link as LinkIcon,
  ExternalLink, Loader2, Check, Copy, Sparkles, Pencil,
} from "lucide-react"
import { toast } from "@/lib/toast"
import { ContextEditor, type ContextEditorInitial } from "./[id]/context-editor"

interface IdeaCardMenuProps {
  ideaId: string
  ideaTitle: string
  isArchived: boolean
  /** "new" or "upgrade" — controls which fields the ContextEditor shows. */
  kind?: "new" | "upgrade"
  /** Initial context values for the editor (read from server). */
  contextInitial?: ContextEditorInitial
  /** Whether Edit context is allowed (false when run is in progress). */
  canEditContext?: boolean
  /**
   * Whether a finished report exists. Share, Export and Re-validate are only
   * offered when there is something to share, export or re-run — a menu item
   * that fails because the thing it acts on does not exist yet is worse than
   * one that is not there.
   */
  hasReport?: boolean
}

export function IdeaCardMenu({
  ideaId, ideaTitle, isArchived,
  kind = "new",
  contextInitial,
  canEditContext = false,
  hasReport = false,
}: IdeaCardMenuProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Set after the server refuses once because the idea is built into a
  // project; the next click carries the acknowledgement.
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false)
  const [loading, setLoading] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [renameMode, setRenameMode] = useState(false)
  const [newName, setNewName] = useState(ideaTitle)
  const menuRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const dropRef = useRef<HTMLDivElement>(null)
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      const t = e.target as Node
      // Dropdown is portaled to <body>, so it's outside menuRef — check it too.
      if (menuRef.current?.contains(t)) return
      if (dropRef.current?.contains(t)) return
      closeMenu()
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open])

  function closeMenu() {
    setOpen(false)
    setConfirmArchive(false)
    setConfirmDelete(false)
    setDeleteAcknowledged(false)
    setRenameMode(false)
  }

  type MenuAction =
    | "open" | "copyId" | "editContext" | "rename"
    | "archive" | "restore" | "delete"
    | "share" | "pdf" | "revalidate"

  async function handleAction(action: MenuAction) {
    if (action === "open") {
      router.push(`/app/ideas/${ideaId}`)
      closeMenu()
      return
    }

    if (action === "editContext") {
      setOpen(false)
      setEditorOpen(true)
      return
    }

    if (action === "rename") {
      // First click: enter inline-rename mode. Second click (with text):
      // PATCH the new title.
      if (!renameMode) {
        setRenameMode(true)
        return
      }
      const trimmed = newName.trim()
      if (!trimmed) return
      if (trimmed === ideaTitle) {
        setRenameMode(false)
        return
      }
      setLoading("rename")
      try {
        const res = await fetch(`/api/ideas/${ideaId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: trimmed }),
        })
        const body = await res.json().catch(() => ({}))
        if (res.ok) {
          toast({ kind: "success", title: "Idea renamed", message: `Renamed to "${trimmed.slice(0, 60)}"` })
          closeMenu()
          router.refresh()
        } else {
          toast({ kind: "error", title: "Rename failed", message: body?.error ?? `HTTP ${res.status}` })
        }
      } catch (e) {
        toast({ kind: "error", title: "Network error", message: (e as Error)?.message ?? "Try again" })
      } finally {
        setLoading(null)
      }
      return
    }

    if (action === "copyId") {
      try {
        await navigator.clipboard?.writeText(ideaId)
        toast({ kind: "info", title: "Copied", message: "Idea ID copied to clipboard" })
      } catch {
        toast({ kind: "error", title: "Copy failed", message: "Clipboard access blocked" })
      }
      closeMenu()
      return
    }

    if (action === "archive") {
      if (!confirmArchive) {
        setConfirmArchive(true)
        return
      }
      setLoading("archive")
      try {
        // Its own endpoint now. This used to call DELETE /api/ideas/[id],
        // which set `deletedAt` — the tombstone the purge cron collects — so
        // "archiving" put the idea on a 30-day countdown AND hid it from the
        // archived view, because every read through `db` filters tombstoned
        // rows out. The archive could never show anything it had swallowed.
        const res = await fetch(`/api/ideas/${ideaId}/archive`, { method: "POST" })
        if (res.ok) {
          toast({
            kind: "success",
            title: "Idea archived",
            message: `"${ideaTitle.slice(0, 60)}" is on the shelf — restore it any time`,
          })
          closeMenu()
          router.refresh()
        } else {
          const body = await res.json().catch(() => ({}))
          toast({
            kind: "error",
            title: "Archive failed",
            message: body?.error ?? `HTTP ${res.status}`,
          })
        }
      } catch (e) {
        toast({ kind: "error", title: "Network error", message: (e as Error)?.message ?? "Try again" })
      } finally {
        setLoading(null)
        setConfirmArchive(false)
      }
      return
    }

    if (action === "restore") {
      setLoading("restore")
      try {
        const res = await fetch(`/api/ideas/${ideaId}/archive`, { method: "DELETE" })
        if (res.ok) {
          toast({ kind: "success", title: "Idea restored", message: `"${ideaTitle.slice(0, 60)}" is back in your ideas` })
          closeMenu()
          router.refresh()
        } else {
          const body = await res.json().catch(() => ({}))
          toast({ kind: "error", title: "Restore failed", message: body?.error ?? `HTTP ${res.status}` })
        }
      } catch (e) {
        toast({ kind: "error", title: "Network error", message: (e as Error)?.message ?? "Try again" })
      } finally {
        setLoading(null)
      }
      return
    }

    if (action === "delete") {
      if (!confirmDelete) { setConfirmDelete(true); return }
      setLoading("delete")
      try {
        // A promoted idea is refused once, with what deleting it costs the
        // project, and allowed on the next click. The confirm row stays open
        // so that click is already in reach.
        const res = await fetch(
          `/api/ideas/${ideaId}${deleteAcknowledged ? "?confirm=1" : ""}`,
          { method: "DELETE" },
        )
        if (res.ok) {
          toast({ kind: "success", title: "Idea deleted", message: "Recoverable for 30 days, then removed for good" })
          closeMenu()
          router.refresh()
        } else {
          const body = await res.json().catch(() => ({}))
          if (body?.code === "promoted_idea") {
            setDeleteAcknowledged(true)
            toast({ kind: "error", title: "This idea is built into a project", message: body.error })
          } else {
            toast({ kind: "error", title: "Delete failed", message: body?.error ?? `HTTP ${res.status}` })
            setConfirmDelete(false)
          }
        }
      } catch (e) {
        toast({ kind: "error", title: "Network error", message: (e as Error)?.message ?? "Try again" })
      } finally {
        setLoading(null)
      }
      return
    }

    if (action === "share") {
      setLoading("share")
      try {
        const res = await fetch(`/api/ideas/${ideaId}/share`, { method: "POST" })
        const body = await res.json().catch(() => null)
        const token = body?.shareToken ?? body?.idea?.shareToken
        if (res.ok && token) {
          const link = `${window.location.origin}/r/${token}`
          await navigator.clipboard.writeText(link).catch(() => {})
          toast({ kind: "success", title: "Share link copied", message: "Anyone with the link can read this report" })
          closeMenu()
        } else {
          toast({ kind: "error", title: "Couldn't create a link", message: body?.error ?? `HTTP ${res.status}` })
        }
      } catch (e) {
        toast({ kind: "error", title: "Network error", message: (e as Error)?.message ?? "Try again" })
      } finally {
        setLoading(null)
      }
      return
    }

    if (action === "pdf") {
      window.open(`/api/ideas/${ideaId}/pdf`, "_blank", "noopener")
      closeMenu()
      return
    }

    if (action === "revalidate") {
      setLoading("revalidate")
      try {
        const res = await fetch(`/api/ideas/${ideaId}/re-run`, { method: "POST" })
        if (res.ok) {
          toast({ kind: "success", title: "Re-validation started", message: "Opening the report so you can watch it run" })
          closeMenu()
          router.push(`/app/ideas/${ideaId}`)
        } else {
          const body = await res.json().catch(() => ({}))
          toast({ kind: "error", title: "Couldn't re-validate", message: body?.error ?? `HTTP ${res.status}` })
        }
      } catch (e) {
        toast({ kind: "error", title: "Network error", message: (e as Error)?.message ?? "Try again" })
      } finally {
        setLoading(null)
      }
      return
    }
  }

  // Build menu items based on archive state. Edit context only appears when
  // canEditContext is true (i.e. the idea isn't currently running) AND the
  // parent provided initial values for the form.
  // Rename gates on canEditContext too — server PATCH requires done/intake_complete.
  const items: Array<
    | { key: MenuAction; label: string; icon: typeof ExternalLink; color: string; danger?: boolean }
    | { key: "divider" }
  > = isArchived
    ? [
      { key: "open",     label: "Open idea",            icon: ExternalLink,   color: "var(--fg)" },
      ...(hasReport ? [
        { key: "pdf" as const,   label: "Export as PDF", icon: Download,      color: "var(--fg)" },
        { key: "share" as const, label: "Copy share link", icon: LinkIcon,    color: "var(--fg)" },
      ] : []),
      { key: "copyId",   label: "Copy idea ID",         icon: Copy,           color: "var(--fg)" },
      { key: "divider" },
      { key: "restore",  label: "Restore from archive", icon: ArchiveRestore, color: "#16a34a" },
      { key: "delete",   label: "Delete",               icon: Trash2,         color: "#dc2626", danger: true },
    ]
    : [
      { key: "open",     label: "Open idea",            icon: ExternalLink,   color: "var(--fg)" },
      ...(canEditContext ? [
        { key: "rename" as const, label: "Rename",      icon: Pencil,         color: "var(--fg)" },
      ] : []),
      ...(canEditContext && contextInitial ? [
        { key: "editContext" as const, label: "Edit context", icon: Sparkles,  color: "var(--fg)" },
      ] : []),
      ...(hasReport ? [
        { key: "divider" as const },
        { key: "share" as const,      label: "Copy share link", icon: LinkIcon, color: "var(--fg)" },
        { key: "pdf" as const,        label: "Export as PDF",   icon: Download, color: "var(--fg)" },
        { key: "revalidate" as const, label: "Re-validate",     icon: RefreshCw, color: "var(--fg)" },
      ] : []),
      { key: "divider" as const },
      { key: "copyId",   label: "Copy idea ID",         icon: Copy,           color: "var(--fg)" },
      { key: "divider" as const },
      // Archive shelves it and keeps everything. Delete tombstones it and the
      // purge cron takes it in 30 days. They used to be the same call, which
      // is why an "archived" idea was on a countdown and invisible.
      { key: "archive",  label: "Archive",              icon: Archive,        color: "#d97706" },
      { key: "delete",   label: "Delete",               icon: Trash2,         color: "#dc2626", danger: true },
    ]

  return (
    <div
      ref={menuRef}
      style={{ position: "relative", zIndex: 10 }}
      onClick={(e) => { e.preventDefault(); e.stopPropagation() }}
    >
      {/* Three-dot trigger */}
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (open) { setOpen(false); return }
          const r = btnRef.current?.getBoundingClientRect()
          if (r) setMenuPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) })
          setOpen(true)
          setConfirmArchive(false)
        }}
        aria-label="Idea actions"
        style={{
          width: 28, height: 28, borderRadius: 7,
          border: `1px solid ${open ? "#FF7A00" : "var(--border)"}`,
          backgroundColor: open ? "rgba(255,122,0,0.06)" : "var(--card)",
          cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
          transition: "all 0.12s ease",
          color: open ? "#FF7A00" : "var(--muted-fg)",
          flexShrink: 0,
        }}
      >
        <MoreHorizontal style={{ width: 14, height: 14 }} />
      </button>

      {/* Dropdown — portaled to <body> so the card's overflow:hidden can't clip it */}
      {open && menuPos && createPortal(
        <div
          ref={dropRef}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            top: menuPos.top,
            right: menuPos.right,
            width: 240,
            backgroundColor: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            boxShadow: "0 8px 30px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.08)",
            overflow: "hidden",
            zIndex: 1001,
          }}
        >
          {/* Inline rename input — only when the user has clicked Rename */}
          {renameMode && (
            <div style={{ padding: "10px 12px", borderBottom: "1px solid var(--border)", background: "var(--bg)" }}>
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAction("rename")
                  if (e.key === "Escape") { setRenameMode(false); setNewName(ideaTitle) }
                }}
                placeholder="Idea name"
                maxLength={200}
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  fontSize: 12.5,
                  border: "1px solid var(--border)",
                  borderRadius: 7,
                  background: "var(--card)",
                  color: "var(--fg)",
                  outline: "none",
                }}
              />
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => { setRenameMode(false); setNewName(ideaTitle) }}
                  disabled={loading === "rename"}
                  style={{
                    flex: 1,
                    padding: "6px 0",
                    fontSize: 11,
                    fontWeight: 600,
                    borderRadius: 6,
                    border: "1px solid var(--border)",
                    background: "transparent",
                    color: "var(--muted-fg)",
                    cursor: loading === "rename" ? "not-allowed" : "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleAction("rename")}
                  disabled={loading === "rename" || !newName.trim() || newName.trim() === ideaTitle}
                  style={{
                    flex: 1,
                    padding: "6px 0",
                    fontSize: 11,
                    fontWeight: 700,
                    borderRadius: 6,
                    border: "none",
                    background: newName.trim() && newName.trim() !== ideaTitle ? "#FF7A00" : "var(--muted)",
                    color: newName.trim() && newName.trim() !== ideaTitle ? "#fff" : "var(--muted-fg)",
                    cursor: loading === "rename" || !newName.trim() || newName.trim() === ideaTitle ? "not-allowed" : "pointer",
                  }}
                >
                  {loading === "rename" ? "Saving…" : "Save"}
                </button>
              </div>
            </div>
          )}

          {items.map((item, i) => {
            if (item.key === "divider") {
              return (
                <div
                  key={`divider-${i}`}
                  style={{ height: 1, backgroundColor: "var(--border)", margin: "4px 0" }}
                />
              )
            }
            const Icon = item.icon
            const isLoading = loading === item.key
            const isArchiveConfirm = item.key === "archive" && confirmArchive
            const isDeleteConfirm = item.key === "delete" && confirmDelete
            const isConfirming = isArchiveConfirm || isDeleteConfirm
            const confirmTint = isDeleteConfirm ? "rgba(220,38,38,0.10)" : "rgba(217,119,6,0.10)"
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleAction(item.key)}
                disabled={!!loading}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 14px",
                  border: "none",
                  cursor: loading ? "wait" : "pointer",
                  backgroundColor: isConfirming ? confirmTint : "transparent",
                  color: item.color,
                  fontSize: 12,
                  fontWeight: 500,
                  textAlign: "left",
                  transition: "background 0.12s ease",
                }}
                onMouseEnter={(e) => {
                  if (loading) return
                  e.currentTarget.style.backgroundColor = item.danger
                    ? "rgba(220,38,38,0.10)"
                    : "var(--muted)"
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = isConfirming ? confirmTint : "transparent"
                }}
              >
                {isLoading ? (
                  <Loader2 style={{ width: 14, height: 14, flexShrink: 0 }} className="animate-spin" />
                ) : (
                  <Icon style={{ width: 14, height: 14, flexShrink: 0, color: item.color }} />
                )}
                <span style={{ flex: 1 }}>
                  {isArchiveConfirm
                    ? "Click again to archive"
                    : isDeleteConfirm
                      ? (deleteAcknowledged ? "Click again to delete anyway" : "Click again to delete")
                      : item.label}
                </span>
                {item.key === "copyId" && (
                  <Check style={{ width: 11, height: 11, color: "var(--muted-fg)", opacity: 0 }} />
                )}
              </button>
            )
          })}

          {/* Soft-delete reassurance footer (only on archive flow) */}
          {!isArchived && (
            <div
              style={{
                padding: "8px 14px",
                borderTop: "1px solid var(--border)",
                fontSize: 10.5,
                color: "var(--muted-fg)",
                lineHeight: 1.45,
                background: "var(--bg)",
              }}
            >
              <Trash2 style={{ width: 9, height: 9, display: "inline", marginRight: 4, opacity: 0.6 }} />
              Archive is recoverable for 30 days before permanent removal.
            </div>
          )}
        </div>,
        document.body
      )}

      {/* Context-edit modal — minimal 4-field form. Renders outside the
          dropdown so it survives the menu close + occupies full-screen overlay. */}
      {editorOpen && contextInitial && (
        <ContextEditor
          ideaId={ideaId}
          kind={kind}
          initial={contextInitial}
          onClose={() => setEditorOpen(false)}
        />
      )}
    </div>
  )
}
