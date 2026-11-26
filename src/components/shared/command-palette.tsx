"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import {
  Search, FolderKanban, Network, List, Code2, Layout, Milestone,
  Wand2, FileText, Package, Settings, Home, Plus, ArrowRight,
  Lightbulb, BarChart3, Zap, GitBranch, Rocket, Activity,
  Map, Flag, Workflow, BookOpen, ShieldAlert, MessageSquare,
  Bug, Sparkles, GitPullRequest, RefreshCcw, Command,
} from "lucide-react"

const ACCENT = "#FF7A00"

interface CommandItem {
  id: string
  label: string
  description?: string
  icon: any
  action: () => void
  section: string
  keywords?: string[]
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const nav = useCallback((path: string) => {
    setOpen(false)
    router.push(path)
  }, [router])

  // ── Command items ──
  const items: CommandItem[] = [
    // Navigation
    { id: "dashboard", label: "Dashboard", icon: Home, section: "Navigation", action: () => nav("/app/dashboard"), keywords: ["home", "main"] },
    { id: "projects", label: "All Projects", icon: FolderKanban, section: "Navigation", action: () => nav("/app/projects"), keywords: ["list", "browse"] },
    { id: "settings", label: "Settings", icon: Settings, section: "Navigation", action: () => nav("/app/settings"), keywords: ["preferences", "config"] },

    // Actions
    { id: "new-project", label: "Create New Project", icon: Plus, section: "Actions", description: "Start a new SaaS blueprint", action: () => nav("/app/projects/new"), keywords: ["start", "create", "new"] },

    // Project pages (generic — will work from any project context)
    { id: "p-overview", label: "Project Overview", icon: Activity, section: "Project Pages", action: () => {}, keywords: ["summary", "status"] },
    { id: "p-idea", label: "Project Idea", icon: Lightbulb, section: "Project Pages", action: () => {}, keywords: ["problem", "concept"] },
    { id: "p-research", label: "Research", icon: Search, section: "Project Pages", action: () => {}, keywords: ["market", "competitive"] },
    { id: "p-analysis", label: "Analysis", icon: BarChart3, section: "Project Pages", action: () => {}, keywords: ["product", "definition"] },
    { id: "p-arch", label: "Architecture", icon: Network, section: "Project Pages", action: () => {}, keywords: ["system", "modules"] },
    { id: "p-canvas", label: "Canvas", icon: Map, section: "Project Pages", action: () => {}, keywords: ["visual", "diagram"] },
    { id: "p-features", label: "Features", icon: List, section: "Project Pages", action: () => {}, keywords: ["specs", "requirements"] },
    { id: "p-tech", label: "Technical Design", icon: Code2, section: "Project Pages", action: () => {}, keywords: ["database", "api", "schema"] },
    { id: "p-frontend", label: "Frontend Blueprint", icon: Layout, section: "Project Pages", action: () => {}, keywords: ["ui", "components", "pages"] },
    { id: "p-phases", label: "Phases", icon: Milestone, section: "Project Pages", action: () => {}, keywords: ["build", "plan", "timeline"] },
    { id: "p-initiatives", label: "Initiatives", icon: Flag, section: "Project Pages", action: () => {}, keywords: ["epics", "goals"] },
    { id: "p-events", label: "Event Flows", icon: Workflow, section: "Project Pages", action: () => {}, keywords: ["workflows", "triggers"] },
    { id: "p-decisions", label: "Decision Log", icon: BookOpen, section: "Project Pages", action: () => {}, keywords: ["adr", "choices"] },
    { id: "p-risks", label: "Risk Register", icon: ShieldAlert, section: "Project Pages", action: () => {}, keywords: ["threats", "mitigation"] },
    { id: "p-prompts", label: "Prompt Studio", icon: Wand2, section: "Project Pages", action: () => {}, keywords: ["ai", "cursor", "claude"] },
    { id: "p-docs", label: "Documentation", icon: FileText, section: "Project Pages", action: () => {}, keywords: ["prd", "readme"] },
    { id: "p-exports", label: "Exports", icon: Package, section: "Project Pages", action: () => {}, keywords: ["download", "bundle"] },
    { id: "p-versions", label: "Versions", icon: GitBranch, section: "Project Pages", action: () => {}, keywords: ["releases", "history"] },
    { id: "p-feedback", label: "Feedback", icon: MessageSquare, section: "Project Pages", action: () => {}, keywords: ["reviews", "comments"] },
    { id: "p-bugs", label: "Bugs", icon: Bug, section: "Project Pages", action: () => {}, keywords: ["issues", "defects"] },
    { id: "p-improvements", label: "Improvements", icon: Sparkles, section: "Project Pages", action: () => {}, keywords: ["enhancements"] },
    { id: "p-releases", label: "Release Planning", icon: Rocket, section: "Project Pages", action: () => {}, keywords: ["launch", "deploy"] },
  ]

  // ── Wire up project page navigation from current URL ──
  useEffect(() => {
    // Determine current project ID from URL
    const match = typeof window !== "undefined" ? window.location.pathname.match(/\/app\/projects\/([^/]+)/) : null
    const projectId = match?.[1]
    if (projectId) {
      const pageMap: Record<string, string> = {
        "p-overview": "overview", "p-idea": "idea", "p-research": "research",
        "p-analysis": "analysis", "p-arch": "architecture", "p-canvas": "canvas",
        "p-features": "features", "p-tech": "technical-design", "p-frontend": "frontend-blueprint",
        "p-phases": "phases", "p-initiatives": "initiatives", "p-events": "event-flows",
        "p-decisions": "decisions", "p-risks": "risk-register", "p-prompts": "prompts",
        "p-docs": "documentation", "p-exports": "exports", "p-versions": "versions",
        "p-feedback": "feedback", "p-bugs": "bugs", "p-improvements": "improvements",
        "p-releases": "release-planning",
      }
      for (const item of items) {
        if (pageMap[item.id]) {
          item.action = () => nav(`/app/projects/${projectId}/${pageMap[item.id]}`)
        }
      }
    }
  })

  // ── Fuzzy search ──
  const filtered = query.trim()
    ? items.filter(item => {
        const q = query.toLowerCase()
        const haystack = [item.label, item.description, item.section, ...(item.keywords ?? [])].join(" ").toLowerCase()
        // Split query into tokens and check all match
        return q.split(/\s+/).every(token => haystack.includes(token))
      })
    : items

  // ── Group by section ──
  const grouped: Record<string, CommandItem[]> = {}
  for (const item of filtered) {
    if (!grouped[item.section]) grouped[item.section] = []
    grouped[item.section].push(item)
  }

  const flatFiltered = filtered

  // ── Keyboard handler ──
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault()
        setOpen(o => !o)
        setQuery("")
        setActiveIndex(0)
      }
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [])

  // Arrow key navigation
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault()
        setActiveIndex(i => Math.min(i + 1, flatFiltered.length - 1))
      }
      if (e.key === "ArrowUp") {
        e.preventDefault()
        setActiveIndex(i => Math.max(i - 1, 0))
      }
      if (e.key === "Enter") {
        e.preventDefault()
        flatFiltered[activeIndex]?.action()
      }
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [open, activeIndex, flatFiltered])

  // Focus input when opened
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50)
      setActiveIndex(0)
    }
  }, [open])

  // Scroll active into view
  useEffect(() => {
    if (!listRef.current) return
    const el = listRef.current.querySelector(`[data-index="${activeIndex}"]`)
    el?.scrollIntoView({ block: "nearest" })
  }, [activeIndex])

  if (!open) return null

  let flatIndex = -1

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={() => setOpen(false)}
        style={{
          position: "fixed", inset: 0, zIndex: 9998,
          backgroundColor: "rgba(0,0,0,0.5)",
          backdropFilter: "blur(4px)",
        }}
      />

      {/* Palette */}
      <div style={{
        position: "fixed", top: "15%", left: "50%", transform: "translateX(-50%)",
        zIndex: 9999, width: "100%", maxWidth: 520,
        backgroundColor: "var(--card)",
        border: "1px solid var(--border)",
        borderRadius: 14,
        boxShadow: "0 20px 60px rgba(0,0,0,0.2), 0 4px 16px rgba(0,0,0,0.1)",
        overflow: "hidden",
        animation: "fade-in 0.12s ease-out",
      }}>
        {/* Search input */}
        <div style={{
          display: "flex", alignItems: "center", gap: 10,
          padding: "12px 16px",
          borderBottom: "1px solid var(--border)",
        }}>
          <Search style={{ width: 16, height: 16, color: "var(--muted-fg)", flexShrink: 0 }} />
          <input
            ref={inputRef}
            value={query}
            onChange={e => { setQuery(e.target.value); setActiveIndex(0) }}
            placeholder="Type a command or search..."
            style={{
              flex: 1, border: "none", outline: "none",
              fontSize: 14, color: "var(--fg)",
              backgroundColor: "transparent",
              fontFamily: "'Inter Tight', sans-serif",
            }}
          />
          <kbd style={{
            fontSize: 10, fontWeight: 600, padding: "2px 6px",
            borderRadius: 4, backgroundColor: "var(--muted)",
            color: "var(--muted-fg)", fontFamily: "monospace",
            border: "1px solid var(--border)",
          }}>ESC</kbd>
        </div>

        {/* Results */}
        <div ref={listRef} style={{ maxHeight: 380, overflowY: "auto", padding: "6px 0" }}>
          {flatFiltered.length === 0 && (
            <div style={{ padding: "24px 16px", textAlign: "center" }}>
              <p style={{ fontSize: 13, color: "var(--muted-fg)" }}>No results for "{query}"</p>
            </div>
          )}

          {Object.entries(grouped).map(([section, sectionItems]) => (
            <div key={section}>
              <p style={{
                fontSize: 10, fontWeight: 700, textTransform: "uppercase",
                letterSpacing: "0.08em", color: "var(--muted-fg)",
                padding: "8px 16px 4px",
              }}>
                {section}
              </p>
              {sectionItems.map((item) => {
                flatIndex++
                const idx = flatIndex
                const isActive = idx === activeIndex
                const Icon = item.icon
                return (
                  <button
                    key={item.id}
                    data-index={idx}
                    onClick={() => item.action()}
                    onMouseEnter={() => setActiveIndex(idx)}
                    style={{
                      width: "100%", textAlign: "left",
                      display: "flex", alignItems: "center", gap: 10,
                      padding: "8px 16px",
                      border: "none",
                      backgroundColor: isActive ? `${ACCENT}08` : "transparent",
                      cursor: "pointer",
                      transition: "background 0.08s",
                    }}
                  >
                    <div style={{
                      width: 28, height: 28, borderRadius: 7,
                      backgroundColor: isActive ? `${ACCENT}15` : "var(--muted)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      flexShrink: 0, transition: "background 0.1s",
                    }}>
                      <Icon style={{ width: 13, height: 13, color: isActive ? ACCENT : "var(--muted-fg)" }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{
                        fontSize: 13, fontWeight: isActive ? 600 : 400,
                        color: isActive ? ACCENT : "var(--fg)",
                      }}>{item.label}</p>
                      {item.description && (
                        <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 1 }}>{item.description}</p>
                      )}
                    </div>
                    {isActive && <ArrowRight style={{ width: 12, height: 12, color: ACCENT, flexShrink: 0 }} />}
                  </button>
                )
              })}
            </div>
          ))}
        </div>

        {/* Footer */}
        <div style={{
          padding: "8px 16px",
          borderTop: "1px solid var(--border)",
          backgroundColor: "var(--bg)",
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <div style={{ display: "flex", gap: 8 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, color: "var(--muted-fg)" }}>
              <kbd style={{ padding: "1px 4px", borderRadius: 3, fontSize: 9, backgroundColor: "var(--muted)", border: "1px solid var(--border)", fontFamily: "monospace" }}>↑</kbd>
              <kbd style={{ padding: "1px 4px", borderRadius: 3, fontSize: 9, backgroundColor: "var(--muted)", border: "1px solid var(--border)", fontFamily: "monospace" }}>↓</kbd>
              navigate
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, color: "var(--muted-fg)" }}>
              <kbd style={{ padding: "1px 4px", borderRadius: 3, fontSize: 9, backgroundColor: "var(--muted)", border: "1px solid var(--border)", fontFamily: "monospace" }}>↵</kbd>
              select
            </span>
          </div>
          <span style={{ fontSize: 10, color: "var(--muted-fg)" }}>{flatFiltered.length} commands</span>
        </div>
      </div>
    </>
  )
}
