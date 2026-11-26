"use client"

import { useState, useRef, useEffect } from "react"
import { GitBranch, ChevronDown, Check } from "lucide-react"
import { StatusPill } from "@/components/shared/badges"

interface Version {
  id: string
  versionTag?: string
  title?: string
  status?: string
  [key: string]: any
}

interface VersionDropdownProps {
  versions: Version[]
  selected: Version | null
  onSelect: (version: Version) => void
  /** Extra info to show below version tag, e.g. "12 modules" */
  subtitle?: (version: Version) => string
}

const ACCENT = "#FF7A00"

export function VersionDropdown({ versions, selected, onSelect, subtitle }: VersionDropdownProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  if (versions.length === 0) return null

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          display: "flex", alignItems: "center", gap: 6,
          padding: "5px 12px", borderRadius: 8,
          border: `1px solid ${open ? ACCENT : "var(--border)"}`,
          backgroundColor: open ? "rgba(255,122,0,0.06)" : "var(--card)",
          cursor: "pointer", fontSize: 12, fontWeight: 500,
          color: open ? ACCENT : "var(--fg)",
          transition: "all 0.15s",
          fontFamily: "monospace",
        }}
      >
        <GitBranch style={{ width: 13, height: 13, color: open ? ACCENT : "var(--muted-fg)" }} />
        {selected?.versionTag ?? selected?.title ?? "Version 1"}
        <ChevronDown style={{
          width: 11, height: 11,
          color: open ? ACCENT : "var(--muted-fg)",
          transform: open ? "rotate(180deg)" : "none",
          transition: "transform 0.15s",
        }} />
      </button>

      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 100,
          width: 240, 
          backgroundColor: "var(--card)", border: "1px solid var(--border)",
          borderRadius: 12, overflow: "hidden",
          boxShadow: "0 8px 28px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.06)",
        }}>
          <div style={{
            padding: "8px 12px 6px", borderBottom: "1px solid var(--border)",
          }}>
            <p style={{
              fontSize: 10, fontWeight: 700, letterSpacing: "0.08em",
              color: "var(--muted-fg)", textTransform: "uppercase",
            }}>
              Versions ({versions.length})
            </p>
          </div>
          <div style={{ maxHeight: 280, overflowY: "auto" }}>
            {versions.map((v) => {
              const isActive = selected?.id === v.id
              return (
                <button
                  key={v.id}
                  onClick={() => { onSelect(v); setOpen(false) }}
                  style={{
                    width: "100%", textAlign: "left",
                    padding: "9px 12px",
                    border: "none",
                    borderBottom: "1px solid var(--border)",
                    backgroundColor: isActive ? "rgba(255,122,0,0.06)" : "transparent",
                    cursor: "pointer",
                    display: "flex", alignItems: "center", gap: 8,
                    transition: "background 0.1s",
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                      <span style={{
                        fontSize: 12, fontWeight: 600,
                        color: isActive ? ACCENT : "var(--fg)",
                        fontFamily: "monospace",
                      }}>
                        {v.versionTag ?? v.title ?? `Version ${versions.indexOf(v) + 1}`}
                      </span>
                      {v.status && <StatusPill status={v.status === "active" || v.status === "complete" ? "active" : "draft"} />}
                    </div>
                    {subtitle && (
                      <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>
                        {subtitle(v)}
                      </span>
                    )}
                  </div>
                  {isActive && (
                    <Check style={{ width: 13, height: 13, color: ACCENT, flexShrink: 0 }} />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
