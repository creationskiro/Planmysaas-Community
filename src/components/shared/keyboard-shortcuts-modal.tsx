"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { X, Keyboard } from "lucide-react"

interface Shortcut {
  keys: string[]
  label: string
}

const SECTIONS: { title: string; items: Shortcut[] }[] = [
  {
    title: "Navigation",
    items: [
      { keys: ["⌘", "K"], label: "Open command palette" },
      { keys: ["G", "then", "D"], label: "Go to Dashboard" },
      { keys: ["G", "then", "P"], label: "Go to Projects" },
      { keys: ["G", "then", "S"], label: "Go to Settings" },
      { keys: ["G", "then", "B"], label: "Go to Billing" },
    ],
  },
  {
    title: "General Actions",
    items: [
      { keys: ["Esc"], label: "Close modal / drawer / menu" },
      { keys: ["?"], label: "Show keyboard shortcuts" },
    ],
  },
]

const openListeners = new Set<() => void>()
export function showAppShortcuts() {
  for (const l of openListeners) l()
}

export function AppKeyboardShortcutsModal() {
  const [open, setOpen] = useState(false)
  const router = useRouter()

  useEffect(() => {
    const openFn = () => setOpen(true)
    openListeners.add(openFn)
    return () => { openListeners.delete(openFn) }
  }, [])

  // Global key listener
  useEffect(() => {
    let lastKey = ""
    let lastKeyTime = 0

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        e.preventDefault()
        setOpen(false)
        return
      }

      const target = e.target as HTMLElement
      const tag = target?.tagName?.toLowerCase()
      const typing = tag === "input" || tag === "textarea" || target?.isContentEditable
      if (typing) return

      if (e.key === "?" && !open) {
        e.preventDefault()
        setOpen(true)
        return
      }

      // "G then X" sequence navigation
      const now = Date.now()
      if (e.key.toLowerCase() === "g" && !e.metaKey && !e.ctrlKey) {
        lastKey = "g"
        lastKeyTime = now
        return
      }

      if (lastKey === "g" && now - lastKeyTime < 1000) {
        const k = e.key.toLowerCase()
        if (k === "d") { router.push("/app/dashboard"); lastKey = "" }
        else if (k === "p") { router.push("/app/projects"); lastKey = "" }
        else if (k === "s") { router.push("/app/settings/profile"); lastKey = "" }
        else if (k === "b") { router.push("/app/settings/billing"); lastKey = "" }
      }
    }

    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, router])

  if (!open) return null

  return (
    <div
      onClick={() => setOpen(false)}
      style={{
        position: "fixed", inset: 0, zIndex: 9999,
        background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        role="dialog"
        aria-label="Keyboard shortcuts"
        onClick={e => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 520, maxHeight: "85vh",
          display: "flex", flexDirection: "column",
          background: "var(--card)", border: "1px solid var(--border)",
          borderRadius: 14, overflow: "hidden",
          boxShadow: "0 24px 80px rgba(0,0,0,0.35)",
          fontFamily: "'Inter Tight', sans-serif",
        }}
      >
        <div style={{
          display: "flex", alignItems: "center", gap: 10,
          padding: "14px 18px", borderBottom: "1px solid var(--border)",
        }}>
          <Keyboard style={{ width: 16, height: 16, color: "var(--muted-fg)" }} />
          <div style={{ flex: 1, fontSize: 14, fontWeight: 700, color: "var(--fg)" }}>
            Keyboard Shortcuts
          </div>
          <button
            onClick={() => setOpen(false)}
            aria-label="Close"
            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)", padding: 4 }}
          >
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px 18px 20px" }}>
          {SECTIONS.map(section => (
            <div key={section.title} style={{ marginBottom: 18 }}>
              <div style={{
                fontSize: 10, fontWeight: 700, letterSpacing: "0.08em",
                textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 8,
              }}>
                {section.title}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {section.items.map((item, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "space-between",
                      padding: "8px 10px", borderRadius: 8,
                      background: "var(--muted)", border: "1px solid var(--border)",
                    }}
                  >
                    <span style={{ fontSize: 13, color: "var(--fg)" }}>{item.label}</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      {item.keys.map((k, ki) => k === "then" ? (
                        <span key={ki} style={{ fontSize: 10, color: "var(--muted-fg)" }}>then</span>
                      ) : (
                        <kbd
                          key={ki}
                          style={{
                            display: "inline-flex", alignItems: "center", justifyContent: "center",
                            minWidth: 22, height: 22, padding: "0 6px", borderRadius: 4,
                            background: "var(--card)", color: "var(--fg)",
                            border: "1px solid var(--border)", fontSize: 11, fontWeight: 700,
                            fontFamily: "monospace",
                          }}
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
