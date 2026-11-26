"use client"

/**
 * AppShellV3 — same chrome as AppShell, but the sidebar slot is replaced
 * with `<ContextualSidebar>`. Outcomes vs v1:
 *
 *   1. Inside `/app/projects/[id]/...` the user gets ProjectSidebarV3 as
 *      the active drawer (instead of AppSidebar). Single drawer — no
 *      competing toggle buttons.
 *   2. Drawer state lives inside ContextualSidebar (via React context).
 *      GlobalTopBar's hamburger reads that context and toggles the
 *      currently-active drawer.
 *   3. Backdrop + slide-over rendering is delegated to each sub-sidebar;
 *      this shell doesn't render a wrapper backdrop anymore (the
 *      sub-sidebars draw their own with the new --backdrop token).
 *
 * Wired in via the NEXT_PUBLIC_SIDEBAR_V3 feature flag at /app/layout.tsx
 * — flip the env var to "1" and AppShellV3 takes over. Off by default
 * during rollout, no production impact until the flag flips.
 */

import { useState, useEffect } from "react"
import { WifiOff } from "lucide-react"
import { cn } from "@/lib/utils"
import { ContextualSidebar, ContextualSidebarProvider } from "./contextual-sidebar"
import { ToastContainer } from "@/components/shared/toast-container"
import { ConfirmDialogHost } from "@/components/shared/confirm-dialog"
import { CommandPalette } from "@/components/shared/command-palette"
import { AppKeyboardShortcutsModal } from "@/components/shared/keyboard-shortcuts-modal"
import { GlobalTopBar } from "./global-top-bar"
import type { WorkspaceAccess } from "@/lib/subscription"

function OfflineBanner() {
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    const goOff = () => setOffline(true)
    const goOn = () => setOffline(false)
    window.addEventListener("offline", goOff)
    window.addEventListener("online", goOn)
    setOffline(!navigator.onLine)
    return () => { window.removeEventListener("offline", goOff); window.removeEventListener("online", goOn) }
  }, [])
  if (!offline) return null
  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, zIndex: 200,
      padding: "6px 16px", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
      backgroundColor: "var(--destructive)", color: "#fff", fontSize: 12, fontWeight: 600,
    }}>
      <WifiOff style={{ width: 13, height: 13 }} />
      You&apos;re offline — changes won&apos;t save until connection is restored.
    </div>
  )
}

interface AppShellProps {
  children: React.ReactNode
  className?: string
  /** Legacy prop from the trial era — no longer read. Kept so the layout
   *  call-site doesn't need a simultaneous edit. */
  access?: WorkspaceAccess
}

export function AppShell({ children, className }: AppShellProps) {
  return (
    // ContextualSidebarProvider wraps the WHOLE shell so GlobalTopBar
    // (a sibling of ContextualSidebar, not a descendant) can call the
    // toggle handle via useContextualSidebar().
    <ContextualSidebarProvider>
      {/* First tab stop: jump past the sidebar and top bar. */}
      <a href="#main-content" className="skip-to-content">Skip to content</a>
      <div style={{ display: "flex", height: "100vh", width: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
        <OfflineBanner />

        {/* Renders the right sub-sidebar for the current route. Owns
            backdrop + slide-over CSS internally per sub-sidebar; this
            shell doesn't render its own backdrop anymore. */}
        <ContextualSidebar />

        {/* Right pane: top bar + content */}
        <div style={{
          flex: 1, display: "flex", flexDirection: "column",
          overflow: "hidden", minWidth: 0,
          transition: "margin-left 0.2s cubic-bezier(.4,0,.2,1)",
        }}>
          {/* GlobalTopBar reads the provider's context handle — no
              onMenuClick prop needed. The prop is still accepted for
              v1 compat (where the provider isn't mounted), just unused here. */}
          <GlobalTopBar />
          <main
            id="main-content"
            style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column", minWidth: 0 }}
            className={cn(className)}
          >
            {children}
          </main>
        </div>

        <ToastContainer />

      {/* Confirm / acknowledge dialogs — replaces window.confirm and window.alert */}
      <ConfirmDialogHost />
        <CommandPalette />
        <AppKeyboardShortcutsModal />
      </div>
    </ContextualSidebarProvider>
  )
}
