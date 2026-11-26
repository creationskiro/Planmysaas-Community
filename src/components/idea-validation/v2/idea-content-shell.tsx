"use client"

import React from "react"

/**
 * IdeaContentShell — single layout primitive for every idea validation page.
 *
 * Structure:
 *   app-page-body (flex column, overflow hidden, fills parent)
 *   ├── top bar  (56px, never scrolls, always visible)
 *   └── scroll area (flex: 1, overflowY: auto)
 *        └── content wrapper (maxWidth 900, centered, standard padding)
 *             └── {children}
 *
 * Rules:
 *  - All idea validation pages MUST use this shell.
 *  - Never add overflow / height / padding to app-page-body inline — the
 *    shell already handles all of that.
 *  - Put page-level elements (title, nav buttons, status pills) in `header`.
 *  - Put page content in `children`.
 */

interface IdeaContentShellProps {
  header: React.ReactNode
  children: React.ReactNode
  /** Default 900. All idea validation pages use 900 for consistency. */
  maxWidth?: number
}

export function IdeaContentShell({
  header,
  children,
  maxWidth = 900,
}: IdeaContentShellProps) {
  return (
    <div
      className="app-page-body iv-surface"
      style={{ padding: 0, gap: 0, height: "100%", overflow: "hidden" }}
    >
      {/* ── Top bar — fixed height, never enters the scroll container ── */}
      <div
        style={{
          height: 56,
          paddingInline: 24,
          borderBottom: "1px solid var(--border)",
          backgroundColor: "var(--bg)",
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        {header}
      </div>

      {/* ── Scroll area — the only element that scrolls ── */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        <div
          style={{
            maxWidth,
            width: "100%",
            margin: "0 auto",
            padding: "28px 24px 60px",
            display: "flex",
            flexDirection: "column",
            gap: 24,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

/** Standard pill / action button used in every idea page top bar. */
export function TopBarButton({
  onClick,
  children,
  accent,
}: {
  onClick?: () => void
  children: React.ReactNode
  accent?: boolean
}) {
  const ACCENT = "#FF7A00"
  return (
    <button
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontSize: 12,
        fontWeight: 600,
        padding: "5px 12px",
        borderRadius: 99,
        border: accent ? `1px solid ${ACCENT}60` : "1px solid var(--border)",
        backgroundColor: accent ? `${ACCENT}10` : "var(--card)",
        color: accent ? ACCENT : "var(--muted-fg)",
        cursor: "pointer",
        transition: "all 0.15s ease",
        flexShrink: 0,
      }}
      onMouseEnter={(e) => {
        const el = e.currentTarget
        el.style.borderColor = `${ACCENT}40`
        el.style.color = ACCENT
      }}
      onMouseLeave={(e) => {
        const el = e.currentTarget
        el.style.borderColor = accent ? `${ACCENT}60` : "var(--border)"
        el.style.color = accent ? ACCENT : "var(--muted-fg)"
      }}
    >
      {children}
    </button>
  )
}
