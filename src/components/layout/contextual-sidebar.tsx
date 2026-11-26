"use client"

/**
 * ContextualSidebar — single dispatcher that picks the right sidebar
 * based on the user's current route context.
 *
 * Pattern:
 *   - Inside `/app/projects/[id]/...` → ProjectSidebarV3 (scoped to project)
 *   - Inside `/app/ideas/[id]/...`    → IdeaSidebar (scoped to idea report)
 *   - Everywhere else (`/app/*`)      → AppSidebar (global navigation)
 *
 * One sidebar visible at any time, scoped to the current context.
 * Single hamburger in the top bar drives whatever is active on mobile.
 * Top-left header button drives the persistent pin/collapse state.
 */

import { createContext, useContext, useState, useEffect, useCallback } from "react"
import { useActiveContext, type ActiveContext } from "@/lib/hooks/use-active-context"
import { AppSidebar } from "./app-sidebar-v3"
import { ProjectSidebarV3 } from "./project-sidebar-v3"
import { IdeaSidebar } from "@/components/idea-validation/v2/idea-sidebar"
import { SettingsSidebar } from "./settings-sidebar"

const SIDEBAR_PINNED_KEY = "pms.sidebar.pinned.v2"

// ── Context for the toggle and pin handles ─────────────────────────────────
interface ContextualSidebarHandle {
  open: boolean
  toggle: () => void
  setOpen: (next: boolean) => void
  pinned: boolean
  togglePinned: () => void
  setPinned: (next: boolean) => void
  /** The currently-rendered sidebar context */
  context: ActiveContext
}

const ContextualSidebarContext = createContext<ContextualSidebarHandle | null>(null)

/**
 * Hook for any UI element (GlobalTopBar's toggle, sidebar pin buttons) that needs
 * to drive the contextual sidebar drawer and its pinned state.
 */
export function useContextualSidebar(): ContextualSidebarHandle | null {
  return useContext(ContextualSidebarContext)
}

// ── Provider ───────────────────────────────────────────────────────────────
export function ContextualSidebarProvider({ children }: { children: React.ReactNode }) {
  const context = useActiveContext()
  const [open, setOpen] = useState(false)
  const [pinned, setPinnedState] = useState<boolean>(true)

  // Hydrate persistent pinned state from localStorage on first mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(SIDEBAR_PINNED_KEY)
      if (stored !== null) {
        setPinnedState(stored === "true")
      }
    } catch {
      // localStorage unavailable or private browsing — default to open
    }
  }, [])

  const setPinned = useCallback((next: boolean) => {
    setPinnedState(next)
    try {
      localStorage.setItem(SIDEBAR_PINNED_KEY, String(next))
      document.cookie = `pms_sidebar_pinned=${next}; path=/; max-age=31536000`
    } catch {
      // non-fatal
    }
  }, [])

  const togglePinned = useCallback(() => {
    setPinnedState(prev => {
      const next = !prev
      try {
        localStorage.setItem(SIDEBAR_PINNED_KEY, String(next))
        document.cookie = `pms_sidebar_pinned=${next}; path=/; max-age=31536000`
      } catch {
        // non-fatal
      }
      return next
    })
  }, [])

  const toggle = useCallback(() => setOpen(o => !o), [])

  const handle: ContextualSidebarHandle = {
    open,
    toggle,
    setOpen,
    pinned,
    togglePinned,
    setPinned,
    context,
  }

  return (
    <ContextualSidebarContext.Provider value={handle}>
      {children}
    </ContextualSidebarContext.Provider>
  )
}

// ── Dispatcher ─────────────────────────────────────────────────────────────
export function ContextualSidebar() {
  const handle = useContext(ContextualSidebarContext)
  if (!handle) {
    return null
  }
  const close = () => handle.setOpen(false)

  if (handle.context === "project") {
    return <ProjectSidebarV3 mobileOpen={handle.open} onMobileClose={close} pinned={handle.pinned} />
  }
  if (handle.context === "idea") {
    return <IdeaSidebar mobileOpen={handle.open} onMobileClose={close} />
  }
  if (handle.context === "settings") {
    return <SettingsSidebar mobileOpen={handle.open} onMobileClose={close} pinned={handle.pinned} />
  }

  // "app" / fallback — AppSidebar with pinned state
  return (
    <AppSidebar
      mobileOpen={handle.open}
      onMobileClose={close}
      pinned={handle.pinned}
      onTogglePinned={handle.togglePinned}
    />
  )
}
