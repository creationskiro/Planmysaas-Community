"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  User,
  Building2,
  Bell,
  ShieldCheck,
  Bot,
  ChevronLeft,
  X,
  Plug,
} from "lucide-react"
import { prewarmRoute } from "@/lib/cache/route-prewarm"

const ACCENT = "#FF7A00"

const SETTINGS_NAV = [
  {
    title: "Account",
    items: [
      { href: "/app/settings/profile", label: "Profile", icon: User },
      { href: "/app/settings/workspace", label: "Workspace", icon: Building2 },
    ],
  },
  {
    title: "Preferences",
    items: [
      { href: "/app/settings/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    title: "Security & Access",
    items: [
      { href: "/app/settings/ai-key", label: "Your AI", icon: Bot },
      { href: "/app/settings/agents", label: "Agents (MCP)", icon: Plug },
      { href: "/app/settings/security", label: "Security & 2FA", icon: ShieldCheck },
    ],
  },
]

interface SettingsSidebarProps {
  mobileOpen?: boolean
  onMobileClose?: () => void
  pinned?: boolean
}

export function SettingsSidebar({ mobileOpen = false, onMobileClose, pinned = true }: SettingsSidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [isMobile, setIsMobile] = useState(false)
  const [hovered, setHovered] = useState(false)

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768)
    check()
    window.addEventListener("resize", check)
    return () => window.removeEventListener("resize", check)
  }, [])

  const isExpanded = isMobile || pinned || hovered
  const currentWidth = isExpanded ? 230 : 60

  const sidebarContent = (
    <div style={{
      display: "flex", flexDirection: "column", height: "100%",
      width: currentWidth, backgroundColor: "var(--card)",
      transition: "width 0.2s cubic-bezier(.4,0,.2,1)", overflow: "hidden",
    }}>
      {/* Top bar: Back to Dashboard */}
      <div style={{
        height: 52, display: "flex", alignItems: "center",
        justifyContent: isExpanded ? "space-between" : "center",
        padding: isExpanded ? "0 14px" : "0", borderBottom: "1px solid var(--border)", flexShrink: 0,
      }}>
        <Link
          href="/app/dashboard"
          prefetch={true}
          title="Back to Dashboard"
          onPointerEnter={() => prewarmRoute("/app/dashboard", router)}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            color: "var(--muted-fg)", textDecoration: "none",
            fontSize: 12, fontWeight: 500, fontFamily: "'Inter Tight', sans-serif",
            transition: "color 0.12s",
          }}
          onMouseEnter={e => { e.currentTarget.style.color = "var(--fg)" }}
          onMouseLeave={e => { e.currentTarget.style.color = "var(--muted-fg)" }}
        >
          <ChevronLeft style={{ width: 15, height: 15, flexShrink: 0 }} />
          {isExpanded && <span>Dashboard</span>}
        </Link>

        {isMobile && onMobileClose && (
          <button
            onClick={onMobileClose}
            style={{
              width: 28, height: 28, borderRadius: 6,
              display: "flex", alignItems: "center", justifyContent: "center",
              background: "var(--muted)", border: "none", cursor: "pointer",
              color: "var(--muted-fg)",
            }}
            aria-label="Close settings menu"
          >
            <X style={{ width: 15, height: 15 }} />
          </button>
        )}
      </div>

      {/* Settings Title Header */}
      {isExpanded && (
        <div style={{ padding: "12px 14px 10px", borderBottom: "1px solid var(--border)", flexShrink: 0 }}>
          <p style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)", margin: 0, fontFamily: "'Inter Tight', sans-serif" }}>
            Settings
          </p>
          <p style={{ fontSize: 11, color: "var(--muted-fg)", margin: "2px 0 0", fontFamily: "'Inter Tight', sans-serif" }}>
            Workspace &amp; Account
          </p>
        </div>
      )}

      {/* Navigation Sections */}
      <nav style={{
        flex: 1, overflowY: "auto", overflowX: "hidden",
        padding: isExpanded ? "12px 8px" : "12px 6px",
        display: "flex", flexDirection: "column", gap: isExpanded ? 14 : 8,
      }}>
        {SETTINGS_NAV.map(section => (
          <div key={section.title}>
            {isExpanded && (
              <div style={{ padding: "0 8px 6px" }}>
                <span style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: "0.08em",
                  textTransform: "uppercase", color: "var(--muted-fg)",
                  fontFamily: "'Inter Tight', sans-serif",
                }}>
                  {section.title}
                </span>
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {section.items.map(({ href, label, icon: Icon }) => {
                const active = pathname === href || pathname.startsWith(href + "/")
                return (
                  <Link
                    key={href}
                    href={href}
                    prefetch={true}
                    title={label}
                    onPointerEnter={() => prewarmRoute(href, router)}
                    onFocus={() => prewarmRoute(href, router)}
                    onClick={() => onMobileClose?.()}
                    style={{
                      display: "flex", alignItems: "center",
                      justifyContent: isExpanded ? "flex-start" : "center",
                      gap: 9,
                      padding: isExpanded ? "7px 10px" : "8px 0",
                      borderRadius: 8,
                      textDecoration: "none",
                      backgroundColor: active ? "rgba(255,122,0,0.08)" : "transparent",
                      border: `1px solid ${active ? "rgba(255,122,0,0.22)" : "transparent"}`,
                      color: active ? ACCENT : "var(--muted-fg)",
                      fontSize: 12.5,
                      fontWeight: active ? 600 : 500,
                      fontFamily: "'Inter Tight', sans-serif",
                      transition: "all 0.12s ease",
                    }}
                  >
                    <Icon style={{ width: 16, height: 16, flexShrink: 0, color: active ? ACCENT : "var(--muted-fg)" }} />
                    {isExpanded && (
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                        {label}
                      </span>
                    )}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  )

  if (isMobile) {
    if (!mobileOpen) return null
    return (
      <div
        style={{
          position: "fixed", inset: 0, zIndex: 120,
          display: "flex",
        }}
      >
        <div
          onClick={onMobileClose}
          style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(2px)" }}
        />
        <aside style={{ position: "relative", zIndex: 121, height: "100%", borderRight: "1px solid var(--border)", boxShadow: "0 0 32px rgba(0,0,0,0.3)" }}>
          {sidebarContent}
        </aside>
      </div>
    )
  }

  return (
    <aside
      aria-label="Settings navigation"
      onMouseEnter={() => { if (!isMobile && !pinned) setHovered(true) }}
      onMouseLeave={() => { if (!isMobile && !pinned) setHovered(false) }}
      style={{
        width: currentWidth, flexShrink: 0, height: "100%",
        borderRight: "1px solid var(--border)",
        backgroundColor: "var(--card)",
        transition: "width 0.2s cubic-bezier(.4,0,.2,1)",
        overflow: "hidden",
      }}
    >
      {sidebarContent}
    </aside>
  )
}
