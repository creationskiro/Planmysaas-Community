"use client"

/**
 * IdeasFilterBar — sort + archive controls for /app/ideas.
 * ───────────────────────────────────────────────────────────────────────────
 * Two layouts driven by viewport width:
 *   - ≥ 720px (desktop/tablet): inline premium card with sort tabs + archive
 *                                toggle (the existing look)
 *   - <  720px (mobile):        single icon button (SlidersHorizontal) that
 *                                opens a dropdown with the same controls —
 *                                no wasted horizontal space on phones
 *
 * The component takes pre-computed `sortOptions` (key + label + href) and
 * `archiveHref` from the server page so the URL-building logic stays in one
 * place. Click-outside and Esc close the mobile dropdown.
 */

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowUpDown, Archive, SlidersHorizontal, X } from "lucide-react"

const ACCENT = "#FF7A00"

export type IdeasSortKey = "updated" | "score" | "created" | "title"

interface IdeasFilterBarProps {
  sort: IdeasSortKey
  isArchived: boolean
  archivedCount: number
  /** Pre-built hrefs for each sort option (server passes them in). */
  sortOptions: { key: IdeasSortKey; label: string; href: string }[]
  /** Pre-built href that toggles the archived state. */
  archiveHref: string
}

export function IdeasFilterBar(props: IdeasFilterBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const mobileRef = useRef<HTMLDivElement>(null)

  // Close on outside click + Esc.
  useEffect(() => {
    if (!mobileOpen) return
    function onClick(e: MouseEvent) {
      if (mobileRef.current && !mobileRef.current.contains(e.target as Node)) {
        setMobileOpen(false)
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileOpen(false)
    }
    document.addEventListener("mousedown", onClick)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onClick)
      document.removeEventListener("keydown", onKey)
    }
  }, [mobileOpen])

  const activeSortLabel = props.sortOptions.find((o) => o.key === props.sort)?.label ?? "Sort"
  const archiveLabel = props.isArchived
    ? "Hide archived"
    : props.archivedCount > 0
      ? `Show archived (${props.archivedCount})`
      : "Show archived"

  return (
    <>
      {/* Desktop bar (default, hidden on mobile via CSS) */}
      <div
        className="iv-filter-bar-desktop"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          padding: "10px 14px",
          borderRadius: 12,
          background: "var(--card)",
          border: "1px solid var(--border)",
          boxShadow: "var(--shadow-xs)",
          fontSize: 12,
          color: "var(--muted-fg)",
        }}
      >
        <span style={{
          display: "inline-flex", alignItems: "center", gap: 6,
          fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em",
          textTransform: "uppercase", color: "var(--muted-fg)",
          paddingRight: 10,
          borderRight: "1px solid var(--border)",
        }}>
          <ArrowUpDown style={{ width: 11, height: 11 }} />
          Sort
        </span>
        <div style={{ display: "inline-flex", gap: 2 }}>
          {props.sortOptions.map((opt) => {
            const active = props.sort === opt.key
            return (
              <Link
                key={opt.key}
                href={opt.href}
                style={{
                  padding: "5px 12px",
                  borderRadius: 7,
                  fontSize: 12,
                  fontWeight: active ? 700 : 500,
                  color: active ? ACCENT : "var(--muted-fg)",
                  background: active ? `${ACCENT}15` : "transparent",
                  textDecoration: "none",
                  border: `1px solid ${active ? ACCENT + "40" : "transparent"}`,
                  transition: "all 0.12s ease",
                }}
              >
                {opt.label}
              </Link>
            )
          })}
        </div>

        <div style={{ flex: 1 }} />

        <Link
          href={props.archiveHref}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "6px 12px",
            borderRadius: 8,
            fontSize: 12,
            fontWeight: props.isArchived ? 700 : 600,
            color: props.isArchived ? ACCENT : "var(--muted-fg)",
            background: props.isArchived ? `${ACCENT}15` : "transparent",
            textDecoration: "none",
            border: `1px solid ${props.isArchived ? ACCENT + "40" : "var(--border)"}`,
            transition: "all 0.12s ease",
          }}
        >
          <Archive style={{ width: 12, height: 12 }} />
          {archiveLabel}
        </Link>
      </div>

      {/* Mobile compact trigger + dropdown */}
      <div
        ref={mobileRef}
        className="iv-filter-bar-mobile"
        style={{ display: "none", position: "relative" }}
      >
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Sort and filter ideas"
          aria-expanded={mobileOpen}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 14px",
            borderRadius: 10,
            background: mobileOpen ? `${ACCENT}10` : "var(--card)",
            border: `1px solid ${mobileOpen ? `${ACCENT}55` : "var(--border)"}`,
            color: mobileOpen ? ACCENT : "var(--fg)",
            fontSize: 12.5,
            fontWeight: 600,
            cursor: "pointer",
            transition: "all 0.12s ease",
          }}
        >
          <SlidersHorizontal style={{ width: 13, height: 13 }} />
          <span style={{ whiteSpace: "nowrap" }}>{activeSortLabel}</span>
          {props.isArchived && (
            <span
              style={{
                marginLeft: 4,
                padding: "1px 6px",
                borderRadius: 99,
                background: `${ACCENT}25`,
                color: ACCENT,
                fontSize: 10,
                fontWeight: 700,
                lineHeight: 1.4,
              }}
            >
              Archived
            </span>
          )}
        </button>

        {mobileOpen && (
          <div
            role="menu"
            style={{
              position: "absolute",
              top: "calc(100% + 6px)",
              left: 0,
              right: 0,
              minWidth: 220,
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: 10,
              boxShadow: "0 12px 32px rgba(0,0,0,0.20), 0 4px 12px rgba(0,0,0,0.08)",
              overflow: "hidden",
              zIndex: 30,
            }}
          >
            {/* Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "10px 14px",
                borderBottom: "1px solid var(--border)",
                fontSize: 10.5,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "var(--muted-fg)",
              }}
            >
              Sort by
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close"
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--muted-fg)",
                  padding: 4,
                  borderRadius: 6,
                }}
              >
                <X style={{ width: 12, height: 12 }} />
              </button>
            </div>

            {/* Sort options */}
            <div>
              {props.sortOptions.map((opt) => {
                const active = props.sort === opt.key
                return (
                  <Link
                    key={opt.key}
                    href={opt.href}
                    onClick={() => setMobileOpen(false)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "10px 14px",
                      fontSize: 13,
                      fontWeight: active ? 700 : 500,
                      color: active ? ACCENT : "var(--fg)",
                      background: active ? `${ACCENT}10` : "transparent",
                      textDecoration: "none",
                    }}
                  >
                    {opt.label}
                    {active && (
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 999,
                          background: ACCENT,
                        }}
                      />
                    )}
                  </Link>
                )
              })}
            </div>

            {/* Archive toggle */}
            <div style={{ borderTop: "1px solid var(--border)" }}>
              <Link
                href={props.archiveHref}
                onClick={() => setMobileOpen(false)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "12px 14px",
                  fontSize: 13,
                  fontWeight: props.isArchived ? 700 : 500,
                  color: props.isArchived ? ACCENT : "var(--fg)",
                  textDecoration: "none",
                }}
              >
                <Archive style={{ width: 13, height: 13, color: props.isArchived ? ACCENT : "var(--muted-fg)" }} />
                {archiveLabel}
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Responsive switch */}
      <style>{`
        @media (max-width: 720px) {
          .iv-filter-bar-desktop { display: none !important; }
          .iv-filter-bar-mobile  { display: inline-block !important; }
        }
      `}</style>
    </>
  )
}
