"use client"

import Link from "next/link"
import useSWR from "swr"
import { usePathname, useParams } from "next/navigation"
import { useState, useEffect } from "react"
import {
  Lightbulb, Search, BarChart3, Network, List, Code2, Layout, Map,
  Milestone, Wand2, FileText, Package, RefreshCcw, GitBranch,
  MessageSquare, Bug, Sparkles, GitPullRequest, Rocket,
  Activity, Settings, ChevronLeft, ChevronDown, Scale, X,
  LayoutGrid, BookOpen, Flag, Workflow, ShieldAlert, CheckSquare, ArrowUpCircle, Eye, ClipboardList,
} from "lucide-react"
import { usePipelineFor } from "@/components/autopilot/pipeline-context"
import { hasGroundingStage } from "@/lib/projects/origin"
import { useIsMobile } from "@/lib/hooks/use-is-mobile"
import { NovaButton } from "@/components/ui/nova-button"

const originFetcher = (url: string) => fetch(url).then(r => (r.ok ? r.json() : null))

type NavItem =
  | { label: string; href: string; icon: any; grounding?: true; validatedOnly?: true }
  | { divider: true; label: string; grounding?: true }

const ACCENT = "#FF7A00"

const projectNav: NavItem[] = [
  { divider: true, label: "COMMAND" },
  { label: "Overview",           href: "overview",           icon: Activity },
  { label: "Checklist",          href: "checklist",          icon: CheckSquare },
  { label: "Artifact Hub",       href: "artifacts",          icon: LayoutGrid },
  // 2026-05-30 — consolidated. The four legacy entries (Idea, Research,
  // Analysis, Idea Validation) collapsed into one canonical "Validation"
  // tab backed by the validated source Idea's sections. Old routes still
  // respond for grandfathered projects but are no longer surfaced in nav.
  // ── Grounding stage — direct projects only ────────────────────────────
  // These carry `grounding` and are filtered out below unless the project's
  // origin says it needs them. A project promoted from a completed validation
  // already holds all three answers in its report, at more depth, and paid for
  // them once; its generators refuse to run, so linking here would offer a
  // button that 409s. Order matches the flow: write the idea, research it,
  // analyse it, then see what /validation makes of the three.
  { divider: true, label: "GROUNDING", grounding: true },
  { label: "Idea",               href: "idea",               icon: Lightbulb, grounding: true },
  { label: "Research",           href: "research",           icon: Search,    grounding: true },
  { label: "Analysis",           href: "analysis",           icon: BarChart3, grounding: true },
  { divider: true, label: "VALIDATION" },
  { label: "Validation",         href: "validation",         icon: Scale },
  // A validated project has no Idea page (its grounding is the report), so
  // the founder's build decisions — platforms, features, market, team,
  // sign-in, brand — are edited here (lib/project-brief).
  { label: "Project brief",      href: "brief",              icon: ClipboardList, validatedOnly: true },
  { divider: true, label: "PLANNING" },
  { label: "Architecture",       href: "architecture",       icon: Network },
  { label: "Features",           href: "features",           icon: List },
  { label: "Technical Design",   href: "technical-design",   icon: Code2 },
  { label: "Frontend Blueprint", href: "frontend-blueprint", icon: Layout },
  { label: "Phases",             href: "phases",             icon: Milestone },
  { divider: true, label: "FRAMEWORKS" },
  { label: "Initiatives",        href: "initiatives",        icon: Flag },
  { label: "Event Flows",        href: "event-flows",        icon: Workflow },
  { label: "Decision Log",       href: "decisions",          icon: BookOpen },
  { label: "Risk Register",      href: "risk-register",      icon: ShieldAlert },
  { divider: true, label: "OUTPUT" },
  { label: "Prompt Studio",      href: "prompts",            icon: Wand2 },
  { label: "Documentation",      href: "documentation",      icon: FileText },
  { label: "Exports",            href: "exports",            icon: Package },
  { divider: true, label: "EVOLUTION" },
  { label: "Versions",           href: "versions",           icon: GitBranch },
  { label: "Upgrade Mode",       href: "upgrade",            icon: ArrowUpCircle },
  { label: "Backlog",             href: "backlog",            icon: MessageSquare },
  // 2026-06-03 — Nova section hidden. The 4 entries (Skills, Tasks,
  // Branches, Pending Changes) are project-specific UI surfaces for a
  // feature we're not surfacing right now. Routes still respond if hit
  // directly so we don't 404 any old links; just absent from nav.
  { divider: true, label: "TOOLS" },
  { label: "Build Tracker",      href: "tracker",            icon: Activity },
  { label: "Recovery",           href: "recovery",           icon: RefreshCcw },
  { label: "Settings",           href: "settings",           icon: Settings },
]

/* ── Sidebar content ── */
// Sections that are collapsed by default (less-used areas)
const DEFAULT_COLLAPSED = new Set(["FRAMEWORKS", "EVOLUTION", "TOOLS"])

function SidebarContent({
  projectName,
  projectId,
  pathname,
  onNavClick,
}: {
  projectName?: string
  projectId: string
  pathname: string
  onNavClick?: () => void
}) {
  const { state: pipelineState, progressPct, startPipeline, cancelPipeline, currentStepLabel } = usePipelineFor(projectId)
  const runningAll = pipelineState === "running"
  const onRunAll = () => startPipeline(projectId)

  // Which stages this project has depends on how it was created. Read through
  // the same helper the pages and the generation endpoints use, so the nav can
  // never offer a link whose route redirects away, or hide one that works.
  const { data: originProject } = useSWR(
    projectId ? `/api/projects/${projectId}` : null,
    originFetcher,
    { revalidateOnFocus: false, dedupingInterval: 30000 },
  )
  const nav = hasGroundingStage(originProject?.origin)
    ? projectNav
    : projectNav.filter(item => !("grounding" in item && item.grounding))
  // Direct projects keep these decisions on their Idea page.
  const navItems = hasGroundingStage(originProject?.origin)
    ? nav.filter(item => !("validatedOnly" in item && item.validatedOnly))
    : nav

  // Track collapsed sections — auto-expand section containing active link
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    const initial = new Set(DEFAULT_COLLAPSED)
    // Find which section the active page is in and ensure it's expanded
    let currentSection = ""
    for (const item of projectNav) {
      if ("divider" in item) { currentSection = item.label; continue }
      const href = `/app/projects/${projectId}/${item.href}`
      if (pathname === href || pathname.startsWith(`${href}/`)) {
        initial.delete(currentSection)
        break
      }
    }
    return initial
  })

  const toggleSection = (label: string) => {
    setCollapsed(prev => {
      const next = new Set(prev)
      next.has(label) ? next.delete(label) : next.add(label)
      return next
    })
  }
  return (
    <>
      {/* Back link */}
      <div style={{
        height: 44, display: "flex", alignItems: "center", padding: "0 14px",
        borderBottom: "1px solid var(--border)", flexShrink: 0,
      }}>
        <Link href="/app/projects" style={{
          display: "flex", alignItems: "center", gap: 4,
          color: "var(--muted-fg)", textDecoration: "none", fontSize: 12, fontWeight: 500,
          transition: "color 0.12s",
        }}>
          <ChevronLeft style={{ width: 14, height: 14 }} />
          Projects
        </Link>
      </div>

      {/* Project name */}
      {projectName && (
        <div style={{
          padding: "10px 16px 8px", borderBottom: "1px solid var(--border)", flexShrink: 0,
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <p style={{
              fontSize: 13, fontWeight: 700, color: "var(--fg)",
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1,
            }}>
              {projectName}
            </p>
            {originProject?.currentUserRole === "viewer" && (
              <span style={{
                fontSize: 10, fontWeight: 600, padding: "2px 6px", borderRadius: 4,
                backgroundColor: "var(--muted)", color: "var(--muted-fg)",
                border: "1px solid var(--border)", textTransform: "uppercase", letterSpacing: "0.04em",
              }}>
                Viewer
              </span>
            )}
          </div>
          <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 2 }}>
            {originProject?.currentUserRole === "viewer" ? "Read-only access" : "SaaS Blueprint"}
          </p>
        </div>
      )}

      {/* Generate All or Viewer Read-Only Notice */}
      <div style={{ padding: "8px 10px 6px", borderBottom: "1px solid var(--border)", flexShrink: 0, display: "flex", gap: 4, position: "relative" }}>
        {originProject?.canRunAI === false ? (
          <div style={{
            flex: 1, display: "flex", alignItems: "center", gap: 6,
            padding: "7px 10px", borderRadius: 6,
            backgroundColor: "rgba(255,255,255,0.03)", border: "1px solid var(--border)",
            fontSize: 11, color: "var(--muted-fg)", fontWeight: 500,
          }}>
            <Eye style={{ width: 13, height: 13, flexShrink: 0, color: "var(--muted-fg)" }} />
            <span>Viewing mode · Read only</span>
          </div>
        ) : (
          <div style={{ flex: 1, position: "relative" }}>
            {runningAll && (
              <div style={{
                position: "absolute", left: 0, top: 0, bottom: 0,
                width: `${progressPct}%`,
                background: `${ACCENT}1a`,
                borderRadius: 999,
                transition: "width 0.5s ease",
                pointerEvents: "none",
                zIndex: 0,
              }} />
            )}
            <NovaButton
              onClick={onRunAll}
              disabled={runningAll}
              loading={runningAll}
              loadingLabel={currentStepLabel ? `${currentStepLabel} · ${progressPct}%` : `Running… ${progressPct}%`}
              variant="outline"
              size="sm"
              icon={Sparkles}
              block
              style={{ position: "relative", zIndex: 1 }}
            >
              Generate All
            </NovaButton>
          </div>
        )}
        {runningAll && (
          <NovaButton
            onClick={cancelPipeline}
            title="Cancel generation"
            ariaLabel="Cancel generation"
            variant="ghost"
            size="sm"
            icon={X}
          >
            <span style={{ position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0,0,0,0)", whiteSpace: "nowrap", border: 0 }}>Cancel</span>
          </NovaButton>
        )}
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, overflowY: "auto", padding: "6px 8px 16px" }}>
        {(() => {
          let currentSection = ""
          return navItems.map((item, i) => {
            if ("divider" in item) {
              currentSection = item.label
              const isCollapsed = collapsed.has(item.label)
              return (
                <div
                  key={i}
                  onClick={() => toggleSection(item.label)}
                  style={{ padding: "10px 8px 3px", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", userSelect: "none" }}
                >
                  <span style={{
                    fontSize: 9, fontWeight: 700, letterSpacing: "0.1em",
                    color: "var(--muted-fg)", textTransform: "uppercase",
                  }}>
                    {item.label}
                  </span>
                  {isCollapsed
                    ? <ChevronLeft style={{ width: 10, height: 10, color: "var(--muted-fg)", transform: "rotate(-90deg)", transition: "transform 0.15s" }} />
                    : <ChevronDown style={{ width: 10, height: 10, color: "var(--muted-fg)", transition: "transform 0.15s" }} />}
                </div>
              )
            }

            // Hide items in collapsed sections
            if (collapsed.has(currentSection)) return null

            const href = `/app/projects/${projectId}/${item.href}`
            const isActive = pathname === href || pathname.startsWith(`${href}/`)
            const Icon = item.icon

            return (
              <Link
                key={item.href}
                href={href}
                onClick={onNavClick}
                style={{
                  display: "flex", alignItems: "center", gap: 8,
                  padding: "5px 10px", borderRadius: 7, textDecoration: "none",
                  fontSize: 12, fontWeight: isActive ? 600 : 400,
                  color: isActive ? ACCENT : "var(--muted-fg)",
                  backgroundColor: isActive ? "rgba(255,122,0,0.1)" : "transparent",
                  margin: "1px 0",
                  transition: "all 0.12s",
                }}
              >
                <Icon style={{ width: 14, height: 14, flexShrink: 0, color: isActive ? ACCENT : "var(--muted-fg)" }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.label}</span>
                {isActive && (
                  <div style={{ width: 5, height: 5, borderRadius: "50%", backgroundColor: ACCENT, marginLeft: "auto", flexShrink: 0 }} />
                )}
              </Link>
            )
          })
        })()}
      </nav>
    </>
  )
}

/* ── Main export — Project sidebar V3 ── */
//
// Differences vs the v1 ProjectSidebar in `project-sidebar.tsx`:
//   1. NO floating toggle button at top:10/right:16 — the GlobalTopBar's
//      hamburger drives the drawer via ContextualSidebar's context handle.
//      That fixes the "two competing toggle buttons" issue called out in
//      the 2026-04-30 mobile audit.
//   2. Drawer state is OWNED by the parent (ContextualSidebar) and
//      received via `mobileOpen` / `onMobileClose` props — same contract
//      as AppSidebar. No internal `sidebarOpen` state.
//   3. Mobile drawer header now shows a "← Back to App" link so the user
//      can escape the project context without hunting for it. Closes the
//      drawer + navigates to /app/dashboard.
//   4. Uses the shared `useIsMobile()` hook instead of bespoke
//      window.innerWidth listener.
export function ProjectSidebarV3({
  projectName,
  mobileOpen = false,
  onMobileClose,
  pinned = true,
}: {
  projectName?: string
  mobileOpen?: boolean
  onMobileClose?: () => void
  pinned?: boolean
}) {
  const pathname = usePathname()
  const params = useParams()
  const projectId = params?.id as string
  const isMobile = useIsMobile()

  // Auto-close drawer when the user navigates inside the project. Keeps
  // the same "click a nav link → drawer dismisses" feel as v1.
  useEffect(() => {
    if (mobileOpen && onMobileClose) onMobileClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  const sharedProps = { projectName, projectId, pathname }

  if (isMobile) {
    return (
      <>
        {/* Backdrop — driven by parent's mobileOpen state */}
        {mobileOpen && (
          <div
            onClick={onMobileClose}
            style={{
              position: "fixed", inset: 0, zIndex: 48,
              backgroundColor: "var(--backdrop)",
              backdropFilter: "blur(2px)",
            }}
          />
        )}

        {/* Slide-over */}
        <aside
          aria-label="Project navigation"
          aria-hidden={!mobileOpen}
          style={{
            position: "fixed", top: 0, left: 0, zIndex: 49,
            width: 280, maxWidth: "85vw", height: "100vh",
            backgroundColor: "var(--card)",
            borderRight: "1px solid var(--border)",
            display: "flex", flexDirection: "column",
            overflow: "hidden",
            transform: mobileOpen ? "translateX(0)" : "translateX(-100%)",
            transition: "transform 0.25s ease",
            boxShadow: mobileOpen ? "4px 0 24px rgba(0,0,0,0.14)" : "none",
          }}
        >
          {/* Drawer header — "← Back to App" + label.
              Mobile-only escape hatch so users always have a path out of
              the project-scoped nav back to the main app shell. Tapping
              it closes the drawer + routes to the dashboard. */}
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "10px 14px", borderBottom: "1px solid var(--border)",
            flexShrink: 0, gap: 10,
          }}>
            <Link
              href="/app/dashboard"
              onClick={onMobileClose}
              style={{
                display: "flex", alignItems: "center", gap: 4,
                fontSize: 12, fontWeight: 500, color: "var(--muted-fg)",
                textDecoration: "none", padding: "4px 0",
              }}
            >
              <ChevronLeft style={{ width: 14, height: 14 }} />
              Back to App
            </Link>
            <span style={{
              fontSize: 10, fontWeight: 700, letterSpacing: "0.08em",
              textTransform: "uppercase", color: "var(--muted-fg)",
            }}>
              Project
            </span>
          </div>
          <SidebarContent {...sharedProps} onNavClick={onMobileClose} />
        </aside>
      </>
    )
  }

  /* Desktop — unchanged from v1 (always-visible 220px sidebar) */
  return (
    <aside style={{
      width: 220, flexShrink: 0, display: "flex", flexDirection: "column",
      height: "100%", backgroundColor: "var(--card)",
      borderRight: "1px solid var(--border)", overflow: "hidden",
    }}>
      <SidebarContent {...sharedProps} />
    </aside>
  )
}
