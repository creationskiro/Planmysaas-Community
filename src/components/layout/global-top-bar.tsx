"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import {
  Search,
  Bell,
  X,
  Command,
  CheckCheck,
  Trash2,
  Menu,
  CheckCircle2,
  AlertCircle,
  Info,
  Sparkles,
  Zap,
  Settings,
  Loader2,
  LayoutDashboard,
  FolderKanban,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react"
import { AiCommandPanel } from "./ai-command-panel"
import { useContextualSidebar } from "./contextual-sidebar"
import { UserAccountDropdown } from "./user-account-dropdown"
import { UpdatePill } from "./update-pill"

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
interface Notif {
  id: string
  type: string
  title: string
  body?: string
  read: boolean
  createdAt: string
}

interface SearchResult {
  id: string
  type: "project" | "page"
  title: string
  subtitle?: string
  href: string
  Icon: any
  color?: string
}

const QUICK_LINKS: SearchResult[] = [
  { id: "dash",     type: "page", title: "Dashboard",            subtitle: "App dashboard",          href: "/app/dashboard",              Icon: LayoutDashboard, color: "#FF7A00" },
  { id: "proj",     type: "page", title: "Projects",             subtitle: "All your projects",       href: "/app/projects",               Icon: FolderKanban,    color: "#E86E00" },
  { id: "settings", type: "page", title: "Settings",             subtitle: "Profile & workspace",     href: "/app/settings/profile",       Icon: Settings,        color: "#71717a" },
  { id: "notifset", type: "page", title: "Notification Settings",subtitle: "Manage alerts",           href: "/app/settings/notifications", Icon: Bell,            color: "#dc2626" },
]


// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function notifMeta(type: string) {
  if (type.includes("success") || type.includes("complete") || type.includes("generated"))
    return { icon: CheckCircle2, color: "var(--success)", bg: "var(--success-muted)" }
  if (type.includes("error") || type.includes("fail"))
    return { icon: AlertCircle, color: "var(--destructive)", bg: "var(--destructive-muted)" }
  if (type.includes("prompt") || type.includes("pack"))
    return { icon: Sparkles, color: "var(--accent)", bg: "var(--accent-muted)" }
  if (type.includes("billing") || type.includes("subscription"))
    return { icon: Zap, color: "var(--warning)", bg: "var(--warning-muted)" }
  return { icon: Info, color: "var(--accent)", bg: "var(--info-muted)" }
}

function relativeTime(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  if (diff < 60) return "just now"
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

// ─────────────────────────────────────────────────────────────────────────────
// Search Bar (⌘K)
// ─────────────────────────────────────────────────────────────────────────────
function SearchBar() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<SearchResult[]>(QUICK_LINKS)
  const [projects, setProjects] = useState<any[]>([])
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // Only fetch projects when search opens (not on every page load)
  const projectsFetched = useRef(false)
  useEffect(() => {
    if (!open || projectsFetched.current) return
    projectsFetched.current = true
    fetch("/api/projects").then(r => r.ok ? r.json() : []).then(d => {
      if (Array.isArray(d)) setProjects(d)
    }).catch(() => {})
  }, [open])

  // Recent projects: last 3 by updatedAt
  const recentProjects: SearchResult[] = projects
    .sort((a: any, b: any) => new Date(b.updatedAt ?? b.createdAt).getTime() - new Date(a.updatedAt ?? a.createdAt).getTime())
    .slice(0, 3)
    .map((p: any) => ({ id: p.id, type: "project" as const, title: p.name, subtitle: p.description ?? "Project", href: `/app/projects/${p.id}/overview`, Icon: FolderKanban, color: "#E86E00" }))

  useEffect(() => {
    if (!query.trim()) { setResults([...recentProjects, ...QUICK_LINKS]); setActiveIdx(0); return }
    const q = query.toLowerCase()
    const proj: SearchResult[] = projects
      .filter(p => p.name?.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q))
      .slice(0, 5)
      .map(p => ({ id: p.id, type: "project" as const, title: p.name, subtitle: p.description ?? "Project", href: `/app/projects/${p.id}/overview`, Icon: FolderKanban, color: "#E86E00" }))
    const pages = QUICK_LINKS.filter(l => l.title.toLowerCase().includes(q) || (l.subtitle ?? "").toLowerCase().includes(q))
    setResults([...proj, ...pages].slice(0, 8))
    setActiveIdx(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, projects])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); setOpen(true); setTimeout(() => inputRef.current?.focus(), 50) }
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [])

  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener("mousedown", h)
    return () => document.removeEventListener("mousedown", h)
  }, [open])

  const navigate = (href: string) => { setOpen(false); setQuery(""); router.push(href) }

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, results.length - 1)) }
    if (e.key === "ArrowUp")   { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, 0)) }
    if (e.key === "Enter" && results[activeIdx]) navigate(results[activeIdx].href)
  }

  return (
    <div style={{ position: "relative" }} ref={panelRef}>
      <button
        onClick={() => { setOpen(true); setTimeout(() => inputRef.current?.focus(), 50) }}
        className="search-trigger-btn"
        style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", borderRadius: 8, cursor: "pointer", backgroundColor: "var(--muted)", border: "1px solid var(--border)", color: "var(--muted-fg)", fontSize: 13, transition: "all 0.15s" }}
      >
        <Search style={{ width: 14, height: 14, flexShrink: 0 }} />
        <span className="search-trigger-text" style={{ flex: 1, textAlign: "left" }}>Search…</span>
        <span className="search-trigger-kbd" style={{ display: "flex", alignItems: "center", gap: 2, fontSize: 10, color: "var(--muted-fg)", border: "1px solid var(--border)", borderRadius: 4, padding: "1px 5px", backgroundColor: "var(--card)", flexShrink: 0 }}>
          <Command style={{ width: 10, height: 10 }} />K
        </span>
      </button>

      {open && (
        <>
          <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 998, backgroundColor: "var(--backdrop)" }} onClick={() => setOpen(false)} />
          {/* Search panel — desktop: floating dropdown anchored to the input.
              Mobile: full-width bottom sheet (slides up from the bottom)
              so the soft keyboard pushes the panel up, never obscures it.
              Pre-audit: dropdown was `position: absolute, top: 100%` which
              on mobile with keyboard up rendered partially off-screen. */}
          <div onClick={e => e.stopPropagation()} className="pms-topbar-search-panel" style={{ position: "absolute", top: "100%", left: 0, marginTop: 6, zIndex: 1000, width: "min(380px, calc(100vw - 32px))", backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14, boxShadow: "var(--shadow-lg)", overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: "1px solid var(--border)" }}>
              <Search style={{ width: 15, height: 15, color: "var(--muted-fg)", flexShrink: 0 }} />
              <input ref={inputRef} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={handleKey}
                placeholder="Search projects, pages…"
                style={{ flex: 1, border: "none", outline: "none", fontSize: 13, color: "var(--fg)", backgroundColor: "transparent" }} />
              {query && <button onClick={() => setQuery("")} aria-label="Clear search" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", padding: 6, display: "flex", alignItems: "center", justifyContent: "center", minWidth: 28, minHeight: 28 }}><X style={{ width: 13, height: 13 }} /></button>}
            </div>
            <div style={{ maxHeight: 320, overflowY: "auto" }}>
              {results.length === 0
                ? <div style={{ padding: "20px 16px", textAlign: "center", color: "var(--muted-fg)", fontSize: 13 }}>No results for &quot;{query}&quot;</div>
                : <>
                    {!query && recentProjects.length > 0 && <div style={{ padding: "8px 14px 4px", fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted-fg)" }}>Recent Projects</div>}
                    {!query && results.slice(0, recentProjects.length).map((r, i) => (
                      <button key={r.id} onClick={() => navigate(r.href)}
                        style={{ width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 10, padding: "9px 14px", border: "none", cursor: "pointer", backgroundColor: activeIdx === i ? "var(--muted)" : "transparent", transition: "background 0.1s" }}
                        onMouseEnter={() => setActiveIdx(i)}>
                        <div style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: activeIdx === i ? "var(--border)" : "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "background 0.1s" }}>
                          <r.Icon style={{ width: 14, height: 14, color: activeIdx === i ? "#FF7A00" : (r.color ?? "var(--muted-fg)") }} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 13, fontWeight: activeIdx === i ? 600 : 400, color: activeIdx === i ? "#FF7A00" : "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.title}</p>
                          {r.subtitle && <p style={{ fontSize: 11, color: "var(--muted-fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.subtitle}</p>}
                        </div>
                        {activeIdx === i && <span style={{ fontSize: 10, color: "#FF7A00", flexShrink: 0 }}>↵</span>}
                      </button>
                    ))}
                    {!query && <div style={{ padding: "8px 14px 4px", fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted-fg)" }}>Quick Links</div>}
                    {(query ? results : results.slice(recentProjects.length)).map((r, rawI) => {
                      const i = query ? rawI : rawI + recentProjects.length
                      return (
                        <button key={r.id} onClick={() => navigate(r.href)}
                          style={{ width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 10, padding: "9px 14px", border: "none", cursor: "pointer", backgroundColor: activeIdx === i ? "var(--muted)" : "transparent", transition: "background 0.1s" }}
                          onMouseEnter={() => setActiveIdx(i)}>
                          <div style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: activeIdx === i ? "var(--border)" : "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "background 0.1s" }}>
                            <r.Icon style={{ width: 14, height: 14, color: activeIdx === i ? "#FF7A00" : (r.color ?? "var(--muted-fg)") }} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ fontSize: 13, fontWeight: activeIdx === i ? 600 : 400, color: activeIdx === i ? "#FF7A00" : "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.title}</p>
                            {r.subtitle && <p style={{ fontSize: 11, color: "var(--muted-fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.subtitle}</p>}
                          </div>
                          {activeIdx === i && <span style={{ fontSize: 10, color: "#FF7A00", flexShrink: 0 }}>↵</span>}
                        </button>
                      )
                    })}
                  </>
              }
            </div>
            <div style={{ padding: "6px 14px", borderTop: "1px solid var(--border)", display: "flex", gap: 12, flexWrap: "wrap" }}>
              <span style={{ fontSize: 10, color: "var(--muted-fg)" }}>↑↓ navigate</span>
              <span style={{ fontSize: 10, color: "var(--muted-fg)" }}>↵ open</span>
              <span style={{ fontSize: 10, color: "var(--muted-fg)" }}>Esc close</span>
              <span style={{ fontSize: 10, color: "var(--muted-fg)", marginLeft: "auto" }}>⌘K search · ⇧⌘R mark read</span>
            </div>
          </div>
          <style>{`
            @media (max-width: 768px) {
              /* Search panel becomes a bottom-sheet on mobile so the soft
                 keyboard pushes it up rather than covering it. Full-width,
                 anchored to viewport edges, scrolls internally. */
              .pms-topbar-search-panel {
                position: fixed !important;
                top: auto !important;
                left: 0 !important;
                right: 0 !important;
                bottom: 0 !important;
                margin-top: 0 !important;
                width: 100% !important;
                max-height: 70vh;
                border-radius: 14px 14px 0 0 !important;
                border-bottom: none !important;
                box-shadow: 0 -8px 32px rgba(0,0,0,0.18) !important;
              }
            }
          `}</style>
        </>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Notification Bell with dropdown popup
// ─────────────────────────────────────────────────────────────────────────────
function NotificationBell() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [notifs, setNotifs] = useState<Notif[]>([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState<"all" | "unread">("all")
  const panelRef = useRef<HTMLDivElement>(null)

  const fetchNotifs = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/notifications?filter=all")
      if (res.ok) {
        const d = await res.json()
        setNotifs(d.notifications ?? [])
        setUnread(d.unreadCount ?? 0)
      }
    } finally { setLoading(false) }
  }, [])

  // Poll unread count — defer initial by 2s to not block page render, then every 60s
  useEffect(() => {
    const pollCount = () => {
      fetch("/api/notifications?filter=unread")
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d) setUnread(d.unreadCount ?? 0) })
        .catch(() => {})
    }
    const init = setTimeout(pollCount, 2000)
    const t = setInterval(pollCount, 60000)
    return () => { clearTimeout(init); clearInterval(t) }
  }, [])

  // Fetch full list when popup opens — only if not already loaded
  const notifsFetched = useRef(false)
  useEffect(() => {
    if (open && !notifsFetched.current) {
      notifsFetched.current = true
      fetchNotifs()
    }
  }, [open, fetchNotifs])

  // Close on outside click
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener("mousedown", h)
    return () => document.removeEventListener("mousedown", h)
  }, [open])

  // Keyboard shortcut: Shift+Cmd+R to mark all as read
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "r") {
        e.preventDefault()
        if (unread > 0) markAllRead()
      }
    }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [unread]) // eslint-disable-line react-hooks/exhaustive-deps

  const markRead = async (ids: string[]) => {
    await fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) })
    setNotifs(prev => prev.map(n => ids.includes(n.id) ? { ...n, read: true } : n))
    setUnread(prev => Math.max(0, prev - ids.length))
  }

  const markAllRead = async () => {
    await fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) })
    setNotifs(prev => prev.map(n => ({ ...n, read: true })))
    setUnread(0)
  }

  const deleteNotif = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    await fetch("/api/notifications", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) })
    setNotifs(prev => prev.filter(n => n.id !== id))
    setUnread(prev => {
      const wasUnread = notifs.find(n => n.id === id && !n.read)
      return wasUnread ? Math.max(0, prev - 1) : prev
    })
  }

  const clearAll = async () => {
    await fetch("/api/notifications", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) })
    setNotifs([])
    setUnread(0)
  }

  const visible = filter === "unread" ? notifs.filter(n => !n.read) : notifs

  return (
    <div style={{ position: "relative" }} ref={panelRef}>
      {/* Bell button */}
      <button
        onClick={() => setOpen(!open)}
        title="Notifications"
        style={{ position: "relative", width: 36, height: 36, borderRadius: 9, border: `1px solid ${open ? "#FF7A00" : "var(--border)"}`, backgroundColor: open ? "#FF7A0012" : "var(--card)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.15s" }}
      >
        <Bell style={{ width: 16, height: 16, color: open ? "#FF7A00" : "var(--fg)" }} />
        {unread > 0 && (
          <span style={{ position: "absolute", top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 99, backgroundColor: "#FF7A00", color: "#fff", fontSize: 9, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 3px", border: "2px solid var(--card)", lineHeight: 1 }}>
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {/* Popup panel */}
      {open && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 999, backgroundColor: "rgba(0,0,0,0.2)" }} onClick={() => setOpen(false)}>
          <div onClick={e => e.stopPropagation()} style={{ position: "absolute", top: 56, right: 16, zIndex: 1000, width: "min(380px, calc(100vw - 32px))", backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14, boxShadow: "var(--shadow-lg)", overflow: "hidden" }}>

            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)" }}>Notifications</p>
                {unread > 0 && (
                  <span style={{ fontSize: 10, fontWeight: 700, minWidth: 18, height: 18, backgroundColor: "#FF7A00", color: "#fff", borderRadius: 99, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 5px" }}>{unread}</span>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {unread > 0 && (
                  <button onClick={markAllRead}
                    title="Mark all read"
                    style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 10px", borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: "pointer", border: "1px solid var(--border)", backgroundColor: "transparent", color: "var(--muted-fg)" }}>
                    <CheckCheck style={{ width: 12, height: 12 }} />Mark all read
                  </button>
                )}
                {notifs.length > 0 && (
                  <button onClick={clearAll}
                    title="Clear all"
                    style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 10px", borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: "pointer", border: "1px solid var(--border)", backgroundColor: "var(--destructive-muted)", color: "var(--destructive)" }}>
                    <Trash2 style={{ width: 12, height: 12 }} />Clear all
                  </button>
                )}
              </div>
            </div>

            {/* Filter pills */}
            <div style={{ display: "flex", gap: 6, padding: "8px 16px", borderBottom: "1px solid var(--border)" }}>
              {(["all", "unread"] as const).map(f => (
                <button key={f} onClick={() => setFilter(f)}
                  style={{ padding: "3px 12px", borderRadius: 99, fontSize: 11, fontWeight: 600, cursor: "pointer", border: `1px solid ${filter === f ? "#FF7A00" : "var(--border)"}`, backgroundColor: filter === f ? "#FF7A0012" : "transparent", color: filter === f ? "#FF7A00" : "var(--muted-fg)", transition: "all 0.12s" }}>
                  {f === "all" ? "All" : `Unread${unread > 0 ? ` (${unread})` : ""}`}
                </button>
              ))}
            </div>

            {/* Notification list */}
            <div style={{ maxHeight: 340, overflowY: "auto" }}>
              {loading ? (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 28 }}>
                  <Loader2 style={{ width: 18, height: 18, color: "#a1a1aa" }} className="animate-spin" />
                </div>
              ) : visible.length === 0 ? (
                <div style={{ padding: "28px 16px", textAlign: "center" }}>
                  <Bell style={{ width: 24, height: 24, color: "#d4d4d8", margin: "0 auto 8px" }} />
                  <p style={{ fontSize: 13, color: "#71717a", fontWeight: 500 }}>
                    {filter === "unread" ? "All caught up!" : "No notifications yet"}
                  </p>
                  {filter === "unread" && (
                    <button onClick={() => setFilter("all")} style={{ marginTop: 8, fontSize: 12, color: "#FF7A00", background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>View all</button>
                  )}
                </div>
              ) : (
                (() => {
                  let lastGroup = ""
                  return visible.map(n => {
                    const d = new Date(n.createdAt)
                    const now = new Date()
                    const isToday = d.toDateString() === now.toDateString()
                    const isYesterday = d.toDateString() === new Date(now.getTime() - 86400000).toDateString()
                    const group = isToday ? "Today" : isYesterday ? "Yesterday" : "Earlier"
                    const showHeader = group !== lastGroup
                    lastGroup = group
                    const meta = notifMeta(n.type)
                    const Icon = meta.icon
                    return (
                      <div key={n.id}>
                        {showHeader && (
                          <div style={{ padding: "6px 16px 2px", fontSize: 10, fontWeight: 700, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.06em", backgroundColor: "var(--card)" }}>{group}</div>
                        )}
                        <div
                          onClick={() => { if (!n.read) markRead([n.id]) }}
                          style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "11px 16px", borderBottom: "1px solid var(--border)", backgroundColor: n.read ? "var(--card)" : "var(--bg)", borderLeft: n.read ? "2px solid transparent" : "2px solid #FF7A00", cursor: "pointer", transition: "background 0.1s" }}>
                          <div style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0, backgroundColor: `${meta.color}15`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <Icon style={{ width: 14, height: 14, color: meta.color }} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ fontSize: 12, fontWeight: n.read ? 500 : 700, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.title}</p>
                            {n.body && <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.body}</p>}
                            <p style={{ fontSize: 10, color: "var(--muted-fg)", marginTop: 2 }}>{relativeTime(n.createdAt)}</p>
                          </div>
                          <button onClick={e => deleteNotif(n.id, e)}
                            style={{ flexShrink: 0, background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", padding: 2, borderRadius: 4 }}>
                            <X style={{ width: 12, height: 12 }} />
                          </button>
                        </div>
                      </div>
                    )
                  })
                })()
              )}
            </div>

            {/* Footer */}
            <div style={{ padding: "10px 16px", borderTop: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
              <button
                onClick={() => { setOpen(false); router.push("/app/settings/notifications") }}
                style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 600, color: "var(--muted-fg)", background: "none", border: "none", cursor: "pointer" }}>
                <Settings style={{ width: 12, height: 12 }} />Notification settings
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Global Top Bar
// ─────────────────────────────────────────────────────────────────────────────
export function GlobalTopBar({
  onMenuClick,
  sidebarPinned,
  onToggleSidebar,
}: {
  onMenuClick?: () => void
  /** Lifted sidebar pinned state — drives the collapse toggle icon. */
  sidebarPinned?: boolean
  /** Toggles sidebar pinned-open ↔ collapsed-hover state. */
  onToggleSidebar?: () => void
}) {
  const [isMobile, setIsMobile] = useState(false)

  // Hamburger handle dispatch:
  //   v3 (sidebar redesign behind feature flag): a ContextualSidebar provider
  //     wraps the shell, so the hamburger toggles whichever sidebar matches
  //     the current route context (project / app / etc.).
  //   v1 (legacy): no provider mounted → falls back to the parent-supplied
  //     `onMenuClick` prop, preserving today's behavior 1:1.
  // Both paths coexist; flipping the feature flag is the only switch.
  const ctxSidebar = useContextualSidebar()
  const handleMenu = ctxSidebar ? ctxSidebar.toggle : onMenuClick
  const isPinned = ctxSidebar ? ctxSidebar.pinned : (sidebarPinned ?? true)
  const handleToggle = ctxSidebar ? ctxSidebar.togglePinned : (onToggleSidebar ?? (() => {}))

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  return (
    <div className="app-topbar">
      {/* ── Left: Sidebar toggle (desktop) + Hamburger (mobile) + Search ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
        {/* Desktop sidebar toggle & pin button — persists user choice across sessions */}
        {!isMobile && (
          <button
            type="button"
            onClick={handleToggle}
            aria-label={isPinned ? "Close sidebar" : "Open sidebar"}
            aria-pressed={isPinned}
            title={isPinned ? "Close sidebar" : "Open sidebar"}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 32,
              height: 32,
              borderRadius: 8,
              background: isPinned ? "rgba(255,122,0,0.10)" : "transparent",
              border: `1px solid ${isPinned ? "rgba(255,122,0,0.30)" : "var(--border)"}`,
              cursor: "pointer",
              color: isPinned ? "#FF7A00" : "var(--muted-fg)",
              transition: "all 0.15s ease",
              flexShrink: 0,
            }}
            onMouseEnter={(e) => {
              if (!isPinned) {
                e.currentTarget.style.background = "var(--muted)"
                e.currentTarget.style.color = "var(--fg)"
              }
            }}
            onMouseLeave={(e) => {
              if (!isPinned) {
                e.currentTarget.style.background = "transparent"
                e.currentTarget.style.color = "var(--muted-fg)"
              }
            }}
          >
            {isPinned
              ? <PanelLeftClose style={{ width: 16, height: 16 }} />
              : <PanelLeftOpen style={{ width: 16, height: 16 }} />}
          </button>
        )}

        {/* Hamburger — only rendered + visible on mobile.
            aria-label switches to "Project menu" when inside a project so
            screen readers announce the contextual scope. */}
        {isMobile && (
          <button
            onClick={handleMenu}
            aria-label={
              ctxSidebar?.context === "project" ? "Open project menu" :
              ctxSidebar?.context === "settings"? "Open settings menu":
              "Open menu"
            }
            aria-expanded={ctxSidebar?.open ?? undefined}
            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", padding: 4, display: "flex", alignItems: "center", flexShrink: 0 }}
          >
            <Menu style={{ width: 22, height: 22 }} />
          </button>
        )}
        {/* Search — always available (overlay is now responsive) */}
        <SearchBar />
      </div>

      {/* ── Right: AI + Bell + User Account ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <UpdatePill />
        <AiCommandPanel />
        <NotificationBell />
        <UserAccountDropdown />
      </div>
    </div>
  )
}
