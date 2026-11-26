"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useTheme } from "next-themes"
import {
  User,
  ShieldCheck,
  Moon,
  Sun,
  Monitor,
  Keyboard,
  Command,
  LogOut,
  Loader2,
} from "lucide-react"
import { showAppShortcuts } from "@/components/shared/keyboard-shortcuts-modal"
import { clearPrivateStorage } from "@/lib/private-storage"

interface UserProfile {
  email: string
  name: string | null
  avatarUrl: string | null
  plan?: string
}

function getInitials(name: string | null, email: string): string {
  const base = name?.trim() || email.split("@")[0] || "?"
  const words = base.split(/\s+/).filter(Boolean)
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
  return base.slice(0, 2).toUpperCase()
}

export function UserAccountDropdown() {
  const router = useRouter()
  const { theme, setTheme } = useTheme()
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [mounted, setMounted] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Fetch identity & subscription plan
  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch("/api/auth/me").then(r => (r.ok ? r.json() : null)),
    ])
      .then(([me]) => {
        if (cancelled || !me?.email) return
        setProfile({
          email: me.email,
          name: me.name || null,
          avatarUrl: me.avatarUrl || null,
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // Close on Escape or click outside
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("mousedown", onClick)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("mousedown", onClick)
    }
  }, [open])

  const handleSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    // Private things kept in this browser (Nova chats, Growth settings) go too.
    clearPrivateStorage()
    try {
      await fetch("/api/auth/logout", { method: "POST" })
    } catch {
      // Proceed to login regardless of network failure
    }
    window.location.href = "/login"
  }

  const openCommandPalette = () => {
    setOpen(false)
    const e = new KeyboardEvent("keydown", { key: "k", metaKey: true, ctrlKey: true, bubbles: true })
    window.dispatchEvent(e)
  }

  const openShortcutsModal = () => {
    setOpen(false)
    showAppShortcuts()
  }

  const displayName = profile?.name?.trim() || profile?.email?.split("@")[0] || "Account"
  const planLabel = "COMMUNITY"

  return (
    <div ref={ref} style={{ position: "relative" }}>
      {/* Trigger button: Compact avatar / icon */}
      <button
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="User account menu"
        style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          width: 34, height: 34, borderRadius: "50%",
          padding: 0, border: `1.5px solid ${open ? "#FF7A00" : "var(--border)"}`,
          background: "transparent", cursor: "pointer",
          transition: "all 0.15s ease",
          boxShadow: open ? "0 0 0 2px rgba(255,122,0,0.2)" : "none",
        }}
      >
        {profile?.avatarUrl ? (
          <img
            src={profile.avatarUrl}
            alt={displayName}
            style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
          />
        ) : (
          <div
            style={{
              width: "100%", height: "100%", borderRadius: "50%",
              background: "linear-gradient(135deg, #FF7A00, #FF9A35)",
              color: "#fff", fontSize: 11, fontWeight: 700,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontFamily: "'Inter Tight', sans-serif",
            }}
          >
            {getInitials(profile?.name ?? null, profile?.email ?? "U")}
          </div>
        )}
      </button>

      {/* Dropdown panel */}
      {open && (
        <div
          role="menu"
          style={{
            position: "absolute", right: 0, top: "calc(100% + 8px)",
            width: 270, backgroundColor: "var(--card)",
            border: "1px solid var(--border)", borderRadius: 12,
            boxShadow: "0 16px 40px rgba(0,0,0,0.2), 0 2px 8px rgba(0,0,0,0.08)",
            padding: 8, zIndex: 1000,
            fontFamily: "'Inter Tight', sans-serif",
            animation: "fade-in 0.1s ease-out",
          }}
        >
          {/* Header identity */}
          <div style={{ padding: "10px 12px 12px", borderBottom: "1px solid var(--border)", marginBottom: 6 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {displayName}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--muted-fg)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {profile?.email ?? "—"}
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{
                fontSize: 9.5, fontWeight: 700, letterSpacing: "0.04em",
                padding: "2px 7px", borderRadius: 4,
                background: "rgba(255,122,0,0.12)", color: "#FF7A00",
              }}>
                {planLabel}
              </span>
              <span style={{
                fontSize: 9.5, fontWeight: 600,
                padding: "2px 7px", borderRadius: 4,
                background: "var(--success-muted, rgba(34,197,94,0.12))",
                color: "var(--success, #22c55e)",
                display: "inline-flex", alignItems: "center", gap: 3.5,
              }}>
                <ShieldCheck style={{ width: 10, height: 10 }} />
                Active
              </span>
            </div>
          </div>

          {/* Theme selector segmented control */}
          <div style={{ padding: "4px 4px 8px" }}>
            <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: "0.08em", color: "var(--muted-fg)", textTransform: "uppercase", padding: "4px 8px 6px" }}>
              Theme
            </div>
            <div style={{ display: "flex", gap: 4 }}>
              {(["light", "dark", "system"] as const).map(t => {
                const active = mounted && theme === t
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTheme(t)}
                    style={{
                      flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
                      padding: "6px 8px", borderRadius: 7,
                      border: `1px solid ${active ? "#FF7A00" : "var(--border)"}`,
                      background: active ? "rgba(255,122,0,0.1)" : "var(--muted)",
                      color: active ? "#FF7A00" : "var(--muted-fg)",
                      fontSize: 11, fontWeight: 600, cursor: "pointer",
                      textTransform: "capitalize", transition: "all 0.12s ease",
                    }}
                  >
                    {t === "light" ? <Sun style={{ width: 12, height: 12 }} /> : t === "dark" ? <Moon style={{ width: 12, height: 12 }} /> : <Monitor style={{ width: 12, height: 12 }} />}
                    <span>{t === "system" ? "Auto" : t}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Settings & Profile links */}
          <div style={{ padding: "4px 4px 6px", borderTop: "1px solid var(--border)" }}>
            <Link
              href="/app/settings/profile"
              onClick={() => setOpen(false)}
              style={menuItemStyle}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = "var(--muted)"}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = "transparent"}
            >
              <User style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />
              <span>Profile Settings</span>
            </Link>


            <Link
              href="/app/settings/security"
              onClick={() => setOpen(false)}
              style={menuItemStyle}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = "var(--muted)"}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = "transparent"}
            >
              <ShieldCheck style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />
              <span>Security</span>
            </Link>
          </div>

          {/* Shortcuts */}
          <div style={{ padding: "4px 4px 6px", borderTop: "1px solid var(--border)" }}>
            <button
              type="button"
              onClick={openCommandPalette}
              style={{ ...menuItemStyle, width: "100%", textAlign: "left", background: "none", border: "none", cursor: "pointer" }}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = "var(--muted)"}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = "transparent"}
            >
              <Command style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />
              <span style={{ flex: 1 }}>Command palette</span>
              <kbd style={kbdBadgeStyle}>⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={openShortcutsModal}
              style={{ ...menuItemStyle, width: "100%", textAlign: "left", background: "none", border: "none", cursor: "pointer" }}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = "var(--muted)"}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = "transparent"}
            >
              <Keyboard style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />
              <span style={{ flex: 1 }}>Keyboard shortcuts</span>
              <kbd style={kbdBadgeStyle}>?</kbd>
            </button>
          </div>

          {/* Sign out */}
          <div style={{ borderTop: "1px solid var(--border)", paddingTop: 4 }}>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              style={{
                ...menuItemStyle,
                width: "100%", textAlign: "left", background: "none", border: "none",
                cursor: signingOut ? "wait" : "pointer",
                color: "var(--destructive, #ef4444)",
              }}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = "rgba(239,68,68,0.08)"}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = "transparent"}
            >
              {signingOut ? (
                <Loader2 style={{ width: 14, height: 14, animation: "spin 1s linear infinite" }} />
              ) : (
                <LogOut style={{ width: 14, height: 14 }} />
              )}
              <span>{signingOut ? "Signing out…" : "Sign out"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

const menuItemStyle: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 10,
  padding: "8px 10px", borderRadius: 8,
  fontSize: 12.5, color: "var(--fg)", textDecoration: "none",
  transition: "background 0.1s ease",
}

const kbdBadgeStyle: React.CSSProperties = {
  fontSize: 10, fontFamily: "monospace",
  padding: "1px 5px", borderRadius: 4,
  background: "var(--muted)", border: "1px solid var(--border)",
  color: "var(--muted-fg)",
}
