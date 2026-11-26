"use client"

import { useState, useEffect, useRef } from "react"
import useSWR from "swr"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  LayoutDashboard,
  FolderKanban,
  Settings,
  ChevronDown,
  Plus,
  Check,
  Loader2,
  Building2,
  X,
  HelpCircle,
  UserCircle,
  Bolt,
  Landmark,
  Lightbulb,
} from "lucide-react"
import { SabhaMarkIcon } from "@/components/ui/sabha-mark-icon"
import { setActiveWorkspace as persistWorkspace } from "@/lib/actions/workspace"
import { WORKSPACE_TYPES, type WorkspaceMode } from "@/lib/workspaces/types"
import { useNewProjectModal } from "@/app/app/projects/new-project-button"
import { prewarmRoute } from "@/lib/cache/route-prewarm"
import { CLOUD_URL, REPO_URL } from "@/lib/edition"

// Map the registry's icon-name strings to actual Lucide components. Keeping
// the registry string-based lets it stay framework-agnostic (types.ts never
// imports React). (userflow audit F04/F05)
const WORKSPACE_TYPE_ICONS = {
  UserCircle,
  Bolt,
  Building2,
  Landmark,
} as const

const mainNav: { label: string; href: string; icon: typeof LayoutDashboard | typeof SabhaMarkIcon; badge?: string; external?: boolean }[] = [
  { label: "Dashboard", href: "/app/dashboard", icon: LayoutDashboard },
  { label: "Ideas",     href: "/app/ideas",     icon: Lightbulb },
  { label: "Projects",  href: "/app/projects",  icon: FolderKanban },
  { label: "Settings",  href: "/app/settings/profile", icon: Settings },
  // Sabha (the AI team) is part of PlanMySaaS Cloud, not this edition.
  { label: "Sabha",     href: `${CLOUD_URL}/app/sabha`, icon: SabhaMarkIcon, badge: "Cloud", external: true },
]

const COLLAPSED_W = 60
const EXPANDED_W = 230
const ANIM = "width 0.2s cubic-bezier(.4,0,.2,1), padding 0.2s cubic-bezier(.4,0,.2,1)"

interface Workspace {
  id: string
  name: string
  slug: string
  plan?: string  // surfaced in the switcher dropdown as a chip (F24)
  _count?: { projects: number }
}

interface AppSidebarProps {
  mobileOpen?: boolean
  onMobileClose?: () => void
  pinned?: boolean
  onTogglePinned?: () => void
}

// 401 (no session yet) resolves to null rather than throwing, so the switcher
// shows its placeholder instead of retrying an unauthenticated request.
const sidebarFetcher = (url: string) => fetch(url).then(r => (r.ok ? r.json() : null))

export function AppSidebar({
  mobileOpen = false,
  onMobileClose,
  pinned: propPinned,
  onTogglePinned,
}: AppSidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { openModal: openNewProjectModal } = useNewProjectModal()

  // Sidebar state
  const [localPinned] = useState(true)
  const pinned = propPinned !== undefined ? propPinned : localPinned
  const [hovered, setHovered] = useState(false)

  // Mobile detection (must be before isExpanded)
  const [isMobile, setIsMobile] = useState(false)
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  // The sidebar is visually expanded when pinned, hovered, OR on mobile (always show labels)
  const isExpanded = isMobile || pinned || hovered

  // Workspace state
  // Workspaces + active id come from the same SWR keys the Workspace settings
  // page uses, so creating, renaming, deleting or leaving a workspace there
  // refreshes this switcher too. It used to fetch once per session and keep
  // showing a deleted workspace (and its stale project count) until a reload.
  const { data: wsData, mutate: mutateWorkspaces } = useSWR<Workspace[] | null>(
    "/api/workspaces", sidebarFetcher, { revalidateOnFocus: true, dedupingInterval: 30000 },
  )
  const { data: activeData, mutate: mutateActive } = useSWR<{ id: string | null } | null>(
    "/api/workspaces/active", sidebarFetcher, { revalidateOnFocus: true, dedupingInterval: 30000 },
  )
  const workspaces: Workspace[] = Array.isArray(wsData) ? wsData : []
  // An optimistic pick (switch / create) shows at once; otherwise the server's
  // active workspace if it still exists; otherwise the first one.
  const [picked, setActiveWorkspace] = useState<Workspace | null>(null)
  const serverActive = activeData?.id ? workspaces.find(w => w.id === activeData.id) ?? null : null
  const activeWorkspace: Workspace | null =
    (picked && workspaces.find(w => w.id === picked.id)) || serverActive || workspaces[0] || null
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newName, setNewName] = useState("")
  const [newMode, setNewMode] = useState<WorkspaceMode>("solo")
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState("")

  const dropdownRef = useRef<HTMLDivElement>(null)

  // The server's active workspace is gone (deleted, or you left it): make the
  // fallback the real active workspace too, so pages and switcher agree.
  useEffect(() => {
    if (!wsData || activeData === undefined || workspaces.length === 0 || serverActive) return
    void persistWorkspace(workspaces[0].id).then(() => mutateActive())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsData, activeData])

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setDropdownOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  const switchWorkspace = async (ws: Workspace) => {
    setActiveWorkspace(ws)
    setDropdownOpen(false)
    await persistWorkspace(ws.id)
    void mutateActive()
    router.refresh()
  }

  const createWorkspace = async () => {
    if (!newName.trim()) { setError("Name is required"); return }
    setCreating(true); setError("")
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST", headers: { "Content-Type": "application/json" },
        // Pass `mode` alongside name — matches onboarding Step 2's shape
        // and prevents the "every sidebar-created workspace defaults to
        // solo" bug (userflow audit F05/F06).
        body: JSON.stringify({ name: newName.trim(), mode: newMode }),
      })
      if (!res.ok) { const b = await res.json(); throw new Error(b.error) }
      const ws: Workspace = await res.json()
      setActiveWorkspace(ws)
      await persistWorkspace(ws.id)
      void mutateWorkspaces()
      void mutateActive()
      setShowCreateModal(false)
      setNewName("")
      setNewMode("solo")
      router.refresh()
    } catch (err: any) {
      setError(err.message ?? "Failed to create workspace")
    } finally {
      setCreating(false)
    }
  }


  const wsColor = (id: string) => {
    const colors = ["#FF7A00", "#10b981", "#f59e0b", "#ef4444", "#FF9A35", "#3b82f6"]
    return colors[parseInt(id.slice(-2), 16) % colors.length]
  }
  const initials = (name: string) => name.slice(0, 2).toUpperCase()

  // Current width
  const currentWidth = isMobile ? EXPANDED_W : (isExpanded ? EXPANDED_W : COLLAPSED_W)

  const sidebarStyle: React.CSSProperties = isMobile ? {
    position: "fixed", top: 0, left: 0, height: "100vh", width: EXPANDED_W,
    zIndex: 40, display: "flex", flexDirection: "column", overflow: "hidden",
    backgroundColor: "var(--card)", borderRight: "1px solid var(--border)",
    transform: mobileOpen ? "translateX(0)" : "translateX(-100%)",
    transition: "transform 0.25s ease",
    boxShadow: mobileOpen ? "4px 0 24px rgba(0,0,0,0.15)" : "none",
  } : {
    width: currentWidth, flexShrink: 0, display: "flex", flexDirection: "column",
    height: "100%", backgroundColor: "var(--card)", borderRight: "1px solid var(--border)",
    overflow: "visible", transition: ANIM, position: "relative", zIndex: 30,
  }

  return (
    <>
      <style>{`
        .sb-nav-link {
          display: flex; align-items: center; gap: 10px;
          padding: 7px 10px; border-radius: 8;
          font-size: 13px; text-decoration: none;
          color: var(--muted-fg); font-weight: 400;
          transition: background 0.12s, color 0.12s;
          background: transparent; white-space: nowrap;
          overflow: hidden;
        }
        .sb-nav-link:hover {
          background: var(--muted); color: var(--fg);
        }
        .sb-nav-link--active {
          background: rgba(255,122,0,0.1) !important;
          color: #FF7A00 !important; font-weight: 500;
        }
        .sb-ws-btn {
          width: 100%; display: flex; align-items: center; gap: 8px;
          padding: 6px 8px; border-radius: 7px;
          background: none; border: none; cursor: pointer;
          transition: background 0.12s;
        }
        .sb-ws-btn:hover { background: var(--muted); }
        .sb-user-link {
          display: flex; align-items: center; gap: 8px;
          padding: 7px 8px; border-radius: 7px;
          font-size: 12px; color: var(--muted-fg);
          text-decoration: none; transition: background 0.12s;
        }
        .sb-user-link:hover { background: var(--muted); color: var(--fg); }
        .sb-user-btn {
          width: 100%; display: flex; align-items: center; gap: 8px;
          padding: 7px 8px; border-radius: 7px;
          background: none; border: none; cursor: pointer;
          font-size: 12px; transition: background 0.12s;
        }
        .sb-user-btn:hover { background: var(--destructive-muted); }
        /* All padding lives on the class via data-expanded selector so the
           JSX inline style stays free of shorthand padding which triggers
           a React 19 + Next 16 hydration mismatch (the browser expands
           shorthand to longhand in CSSOM, then the comparator flags it).
           Fix landed 2026-06-01. */
        .sb-new-project {
          display: flex; align-items: center; justify-content: center;
          gap: 7px; border-radius: 999px;
          padding-top: 8px; padding-bottom: 8px;
          padding-left: 0; padding-right: 0;
          width: 100%;
          font-size: 12px; font-weight: 600; letter-spacing: -0.005em;
          background: transparent;
          color: #FF7A00; text-decoration: none;
          border: 1px solid rgba(255,122,0,0.32);
          cursor: pointer;
          transition: background 0.18s ease, border-color 0.18s ease, transform 0.12s ease, box-shadow 0.18s ease;
          white-space: nowrap; overflow: hidden;
        }
        .sb-new-project[data-expanded="true"] {
          padding-left: 10px; padding-right: 10px;
        }
        .sb-new-project:hover {
          background: rgba(255,122,0,0.12);
          border-color: rgba(255,122,0,0.55);
          transform: translateY(-1px);
        }
        .sb-new-project:active { transform: translateY(0); }
        .sb-pin-btn {
          width: 26px; height: 26px; border-radius: 6px;
          display: flex; align-items: center; justify-content: center;
          background: none; border: 1px solid var(--border);
          cursor: pointer; color: var(--muted-fg);
          transition: all 0.15s; flex-shrink: 0;
        }
        .sb-pin-btn:hover {
          background: var(--muted); color: var(--fg);
          border-color: transparent;
        }
        .sb-pin-btn--active {
          background: rgba(255,122,0,0.1) !important;
          border-color: rgba(255,122,0,0.3) !important;
          color: #FF7A00 !important;
        }
        .sb-tooltip {
          position: absolute; left: calc(100% + 8px); top: 50%;
          transform: translateY(-50%);
          padding: 4px 10px; border-radius: 6px;
          background: var(--fg); color: var(--bg);
          font-size: 11px; font-weight: 500;
          white-space: nowrap; pointer-events: none;
          opacity: 0; transition: opacity 0.15s;
          z-index: 100;
        }
        .sb-nav-item:hover .sb-tooltip { opacity: 1; }
      `}</style>

      <aside
        style={sidebarStyle}
        onMouseEnter={() => { if (!isMobile && !pinned) setHovered(true) }}
        onMouseLeave={() => { if (!isMobile && !pinned) { setHovered(false); setDropdownOpen(false) } }}
      >
        {/* ── Logo + Pin ── */}
        <div style={{
          height: 52, display: "flex", alignItems: "center",
          padding: isExpanded ? "0 14px" : "0 0 0 0",
          justifyContent: isExpanded ? "space-between" : "center",
          borderBottom: "1px solid var(--border)", flexShrink: 0,
          transition: "padding 0.2s",
        }}>
          <Link href="/app/dashboard" style={{
            display: "flex", alignItems: "center", gap: 10, textDecoration: "none",
            overflow: "hidden",
          }}>
            <div style={{
              width: 30, height: 30, borderRadius: "50%",
              backgroundColor: "var(--muted)", border: "1px solid var(--accent-muted)",
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
                <rect x="3" y="3" width="7" height="10" rx="1" fill="#FF7A00"/>
                <rect x="3" y="3" width="9" height="5" rx="1" fill="#FF7A00"/>
                <circle cx="10" cy="5.5" r="2.5" fill="#FF9A35"/>
              </svg>
            </div>
            {isExpanded && (
              <span style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", fontFamily: "'Inter Tight', sans-serif", letterSpacing: "-0.01em", whiteSpace: "nowrap" }}>
                Plan My SaaS
              </span>
            )}
          </Link>

          {/* Close button — mobile only */}
          {isMobile && (
            <button
              onClick={onMobileClose}
              style={{
                width: 30, height: 30, borderRadius: 7,
                display: "flex", alignItems: "center", justifyContent: "center",
                background: "var(--muted)", border: "none", cursor: "pointer",
                color: "var(--muted-fg)", flexShrink: 0,
              }}
              aria-label="Close menu"
            >
              <X style={{ width: 16, height: 16 }} />
            </button>
          )}
        </div>

        {/* ── Workspace Selector ── */}
        <div ref={dropdownRef} style={{
          padding: isExpanded ? "8px 10px" : "8px 6px",
          borderBottom: "1px solid var(--border)", flexShrink: 0,
          position: "relative", transition: "padding 0.2s",
        }}>
          <button onClick={() => isExpanded && setDropdownOpen(o => !o)} style={{
            width: "100%", display: "flex", alignItems: "center",
            gap: 8, padding: isExpanded ? "6px 8px" : "6px 0",
            borderRadius: 7, background: "none", border: "none", cursor: "pointer",
            justifyContent: isExpanded ? "flex-start" : "center",
          }}>
            <div style={{
              width: 26, height: 26, borderRadius: 6, flexShrink: 0,
              backgroundColor: activeWorkspace ? `${wsColor(activeWorkspace.id)}18` : "rgba(255,122,0,0.1)",
              border: `1.5px solid ${activeWorkspace ? `${wsColor(activeWorkspace.id)}40` : "rgba(255,122,0,0.25)"}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 10, fontWeight: 700, color: activeWorkspace ? wsColor(activeWorkspace.id) : "#FF7A00",
            }}>
              {activeWorkspace ? initials(activeWorkspace.name) : "W"}
            </div>
            {isExpanded && (
              <>
                <span style={{ fontSize: 12, fontWeight: 500, color: "var(--fg)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "left" }}>
                  {activeWorkspace?.name ?? "Workspace"}
                </span>
                <ChevronDown style={{ width: 12, height: 12, color: "var(--muted-fg)", flexShrink: 0, transform: dropdownOpen ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
              </>
            )}
          </button>

          {/* Workspace Dropdown */}
          {dropdownOpen && isExpanded && (
            <div style={{
              position: "absolute", top: "calc(100% + 4px)", left: 8, right: 8, zIndex: 50,
              backgroundColor: "var(--card)", border: "1px solid var(--border)",
              borderRadius: 10, overflow: "hidden", boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
            }}>
              <div style={{ padding: "6px 6px 4px", maxHeight: 200, overflowY: "auto" }}>
                <p style={{ fontSize: 10, fontWeight: 600, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.06em", padding: "4px 8px 6px" }}>Workspaces</p>
                {workspaces.map(ws => (
                  <button key={ws.id} onClick={() => switchWorkspace(ws)} className="sb-ws-btn">
                    <div style={{ width: 20, height: 20, borderRadius: 5, flexShrink: 0, backgroundColor: `${wsColor(ws.id)}18`, border: `1px solid ${wsColor(ws.id)}40`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, fontWeight: 700, color: wsColor(ws.id) }}>
                      {initials(ws.name)}
                    </div>
                    <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                      <p style={{ fontSize: 12, fontWeight: 500, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ws.name}</p>
                      <p style={{ fontSize: 10, color: "var(--muted-fg)" }}>{ws._count?.projects ?? 0} projects</p>
                    </div>
                    {/* Plan chip per workspace (userflow audit F24) — users with
                        Pro + Free workspaces can tell which is which without
                        switching first. */}
                    {ws.plan && ws.plan !== "free" && (
                      <span style={{
                        flexShrink: 0,
                        fontSize: 9, fontWeight: 700, letterSpacing: 0.3,
                        padding: "1px 6px", borderRadius: 999,
                        backgroundColor: "rgba(255,122,0,0.1)",
                        color: "#FF7A00",
                        border: "1px solid rgba(255,122,0,0.25)",
                        textTransform: "uppercase",
                      }}>{ws.plan}</span>
                    )}
                    {activeWorkspace?.id === ws.id && <Check style={{ width: 12, height: 12, color: "#FF7A00", flexShrink: 0 }} />}
                  </button>
                ))}
              </div>
              <div style={{ borderTop: "1px solid var(--border)", padding: "4px 6px" }}>
                <button onClick={() => { setDropdownOpen(false); setShowCreateModal(true) }} style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "7px 8px", borderRadius: 6, background: "none", border: "none", cursor: "pointer", color: "#FF7A00", fontSize: 12, fontWeight: 500 }}>
                  <Plus style={{ width: 13, height: 13 }} /> New Workspace
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Navigation ── */}
        <nav style={{ flex: 1, overflowY: "auto", padding: isExpanded ? "8px 8px" : "8px 6px", display: "flex", flexDirection: "column", gap: 2, transition: "padding 0.2s" }}>
          {mainNav.map(({ label, href, icon: Icon, badge, external }) => {
            const isActive = !external && pathname.startsWith(href)
            return (
              <div key={href} className="sb-nav-item" style={{ position: "relative" }}>
                <Link
                  href={href}
                  prefetch={!external}
                  target={external ? "_blank" : undefined}
                  rel={external ? "noopener noreferrer" : undefined}
                  onPointerEnter={() => { if (!external) prewarmRoute(href, router) }}
                  onFocus={() => { if (!external) prewarmRoute(href, router) }}
                  onClick={() => onMobileClose?.()}
                  className={`sb-nav-link${isActive ? " sb-nav-link--active" : ""}`}
                  style={{
                    justifyContent: isExpanded ? "flex-start" : "center",
                    padding: isExpanded ? "7px 10px" : "7px 0",
                    borderRadius: 8, gap: isExpanded ? 10 : 0,
                  }}
                >
                  <Icon style={{ width: 16, height: 16, flexShrink: 0 }} />
                  {isExpanded && <span>{label}</span>}
                  {isExpanded && badge && (
                    <span className="ml-auto rounded-full border border-primary/30 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-primary">
                      {badge}
                    </span>
                  )}
                </Link>
                {/* Tooltip for collapsed state */}
                {!isExpanded && <span className="sb-tooltip">{badge ? `${label} (${badge})` : label}</span>}
              </div>
            )
          })}
        </nav>

        {/* ── Help Widget (RoboPandit-style footer card) ── */}
        <div style={{ padding: isExpanded ? "8px 10px 10px" : "8px 6px 10px", flexShrink: 0, transition: "padding 0.2s" }}>
          {isExpanded ? (
            <div
              style={{
                backgroundColor: "var(--card)",
                border: "1px solid rgba(255,122,0,0.18)",
                borderRadius: 12,
                padding: "12px 14px 13px",
                background: "linear-gradient(145deg, rgba(255,122,0,0.07) 0%, rgba(255,122,0,0.02) 60%, var(--card) 100%)",
                boxShadow: "0 2px 10px rgba(0,0,0,0.04)",
              }}
            >
              <p style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", margin: 0, fontFamily: "'Inter Tight', sans-serif" }}>
                Need help?
              </p>
              <p style={{ fontSize: 11, color: "var(--muted-fg)", lineHeight: 1.45, margin: "4px 0 11px", fontFamily: "'Inter Tight', sans-serif" }}>
                Setup guide, docs and issues on GitHub.
              </p>
              <Link
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onMobileClose?.()}
                style={{
                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                  width: "100%", boxSizing: "border-box",
                  padding: "7.5px 12px", borderRadius: 8,
                  backgroundColor: "transparent",
                  border: "1px solid rgba(255,122,0,0.45)",
                  color: "#FF7A00",
                  fontSize: 12, fontWeight: 600, textDecoration: "none",
                  fontFamily: "'Inter Tight', sans-serif",
                  transition: "all 0.15s ease",
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.backgroundColor = "rgba(255,122,0,0.12)"
                  e.currentTarget.style.borderColor = "rgba(255,122,0,0.7)"
                  e.currentTarget.style.transform = "translateY(-1px)"
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.backgroundColor = "transparent"
                  e.currentTarget.style.borderColor = "rgba(255,122,0,0.45)"
                  e.currentTarget.style.transform = "none"
                }}
              >
                <HelpCircle style={{ width: 14, height: 14, flexShrink: 0 }} />
                <span>Documentation</span>
              </Link>
            </div>
          ) : (
            <Link
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="Documentation"
              onClick={() => onMobileClose?.()}
              style={{
                display: "flex", alignItems: "center", justifyContent: "center",
                width: 36, height: 36, borderRadius: 8, margin: "0 auto",
                backgroundColor: "transparent",
                border: "1px solid rgba(255,122,0,0.35)",
                color: "#FF7A00",
                textDecoration: "none", transition: "all 0.15s ease",
              }}
              onMouseEnter={e => {
                e.currentTarget.style.backgroundColor = "rgba(255,122,0,0.12)"
                e.currentTarget.style.borderColor = "rgba(255,122,0,0.7)"
              }}
              onMouseLeave={e => {
                e.currentTarget.style.backgroundColor = "transparent"
                e.currentTarget.style.borderColor = "rgba(255,122,0,0.35)"
              }}
            >
              <HelpCircle style={{ width: 16, height: 16 }} />
            </Link>
          )}
        </div>

      </aside>

      {/* ── Create Workspace Modal ── */}
      {showCreateModal && (
        <div style={{ position: "fixed", inset: 0, zIndex: 100, backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center" }} onClick={e => e.target === e.currentTarget && setShowCreateModal(false)}>
          <div style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14, padding: 24, width: 380, boxShadow: "0 24px 64px rgba(0,0,0,0.15)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Building2 style={{ width: 15, height: 15, color: "#fff" }} />
                </div>
                <div>
                  <p style={{ fontSize: 14, fontWeight: 600, color: "var(--fg)" }}>New Workspace</p>
                  <p style={{ fontSize: 11, color: "var(--muted-fg)" }}>Organise projects separately</p>
                </div>
              </div>
              <button onClick={() => setShowCreateModal(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)" }}>
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>
            <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", marginBottom: 6 }}>Workspace Name</label>
            <input autoFocus value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => e.key === "Enter" && createWorkspace()} placeholder="e.g. My Startup Projects"
              style={{ width: "100%", padding: "9px 12px", backgroundColor: "var(--muted)", border: error ? "1px solid #ef4444" : "1px solid var(--border)", borderRadius: 7, fontSize: 13, color: "var(--fg)", outline: "none", boxSizing: "border-box" }} />

            {/* Workspace type selector — parity with onboarding Step 2
                (userflow audit F05). Same 4 options, same Lucide icons. */}
            <label style={{ fontSize: 12, fontWeight: 500, color: "var(--muted-fg)", display: "block", margin: "14px 0 6px" }}>Workspace Type</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              {WORKSPACE_TYPES.map(({ mode, label, icon }) => {
                const Icon = WORKSPACE_TYPE_ICONS[icon as keyof typeof WORKSPACE_TYPE_ICONS]
                const selected = newMode === mode
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setNewMode(mode)}
                    style={{
                      display: "flex", alignItems: "center", gap: 7,
                      padding: "8px 10px",
                      backgroundColor: selected ? "rgba(255,122,0,0.08)" : "var(--muted)",
                      border: selected ? "1px solid #FF7A00" : "1px solid var(--border)",
                      borderRadius: 7,
                      fontSize: 12, fontWeight: selected ? 600 : 500,
                      color: selected ? "#FF7A00" : "var(--muted-fg)",
                      cursor: "pointer", textAlign: "left",
                    }}
                  >
                    <Icon style={{ width: 13, height: 13, flexShrink: 0 }} />
                    <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
                  </button>
                )
              })}
            </div>

            {error && <p style={{ fontSize: 11, color: "#ef4444", marginTop: 8 }}>{error}</p>}
            <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
              <button onClick={() => setShowCreateModal(false)} style={{ flex: 1, padding: "8px", backgroundColor: "var(--muted)", border: "1px solid var(--border)", borderRadius: 7, fontSize: 13, color: "var(--muted-fg)", cursor: "pointer" }}>Cancel</button>
              <button onClick={createWorkspace} disabled={creating} style={{ flex: 1, padding: "8px", backgroundColor: "var(--muted)", border: "none", borderRadius: 7, fontSize: 13, fontWeight: 600, color: "#fff", cursor: creating ? "not-allowed" : "pointer", opacity: creating ? 0.7 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                {creating ? <><Loader2 style={{ width: 13, height: 13 }} /> Creating…</> : "Create Workspace"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
