"use client"

/**
 * useIsMobile — single source of truth for "is the viewport mobile-sized?"
 *
 * Pre-existing pattern in this repo had every layout component running its
 * own `window.innerWidth <= 768` check with its own resize listener. That
 * meant 4+ duplicate listeners (app-sidebar, project-sidebar, growth-sidebar,
 * global-top-bar) all racing to update local state on the same event. This
 * hook consolidates that into one matchMedia subscription per breakpoint.
 *
 * Why matchMedia over window.innerWidth:
 *   - matchMedia fires only on the breakpoint crossing (not every resize
 *     pixel), so subscribers re-render only when the answer actually flips.
 *   - Naturally handles orientation changes + zoom + pinch gestures.
 *   - Server-render safe: returns the explicit `serverFallback` (default
 *     false = desktop) until hydration. No layout-shift flash on desktop;
 *     mobile users see a 1-frame desktop layout that swaps after hydration.
 *
 * Default breakpoint = 768px — matches Tailwind's `md` and is the line where
 * our sidebars stack to drawer pattern. Pass a custom breakpoint for
 * narrower checks (e.g. 480 for "phone-portrait only").
 */

import { useEffect, useState } from "react"

export function useIsMobile(breakpoint = 768, serverFallback = false): boolean {
  const [isMobile, setIsMobile] = useState(serverFallback)

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return
    const mql = window.matchMedia(`(max-width: ${breakpoint}px)`)
    setIsMobile(mql.matches)

    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches)

    // addEventListener is the standard API. Some older Safari versions
    // only expose addListener — fall through if needed (the legacy variant
    // is deprecated, but supported).
    if (mql.addEventListener) {
      mql.addEventListener("change", handler)
      return () => mql.removeEventListener("change", handler)
    }
    const legacy = mql as MediaQueryList & {
      addListener?: (cb: (e: MediaQueryListEvent) => void) => void
      removeListener?: (cb: (e: MediaQueryListEvent) => void) => void
    }
    if (legacy.addListener) {
      legacy.addListener(handler)
      return () => legacy.removeListener?.(handler)
    }
  }, [breakpoint])

  return isMobile
}
