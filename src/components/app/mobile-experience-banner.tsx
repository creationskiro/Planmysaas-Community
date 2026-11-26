"use client"

/**
 * Mobile-experience banner — surfaces a one-time hint to mobile-logged-in
 * users that the dashboard is built for wider screens.
 *
 * Design choices (deep thinking):
 *   • Client-only detection — server can't know viewport width without
 *     UA sniffing (which is unreliable for tablets / desktop browsers
 *     with tight windows). `matchMedia("(max-width: 768px)")` is the
 *     truth for "what does the user actually see right now".
 *   • Renders nothing on initial paint — avoids a flash on desktops
 *     when JS hydrates and decides not to show.
 *   • Push (not sticky/fixed) — a fixed banner overlapping the app shell
 *     can hide critical UI on small viewports. Pushing content respects
 *     the existing layout grid.
 *   • Two dismissal options:
 *       - "Got it" → cookie for 7 days (gentle reminder cycle)
 *       - "Don't show again" → cookie for 1 year (durable preference)
 *     Both options are stored per-device (cookies are per-browser-storage).
 *     A future v2 could sync to User row for cross-device persistence,
 *     but per-device is the correct default — the user's choice on
 *     phone shouldn't necessarily apply to their tablet.
 *   • Re-checks on resize — if the user rotates landscape→portrait or
 *     resizes a desktop window down to <=768px, the banner re-evaluates.
 *     Only fires when crossing INTO mobile from non-mobile, never reshown
 *     once dismissed.
 *
 * Why 768px (not 480 / 1024):
 *   - Tailwind/Bootstrap "md" breakpoint convention
 *   - Below 768 our sidebars stack to mobile drawer, panels collapse,
 *     dense tables become horizontal scrollers — that's where the
 *     experience meaningfully degrades.
 *   - Tablets in portrait (e.g. iPad mini at 768) get borderline; we
 *     err on the inclusive side because tablet portrait is also less
 *     than ideal for the wide-data dashboard.
 */

import { useEffect, useState } from "react"
import { Monitor, X } from "lucide-react"

const COOKIE_NAME      = "pms_mobile_notice_dismissed"
const TEMP_DAYS        = 7
const FOREVER_DAYS     = 365
const MOBILE_BREAKPOINT = "(max-width: 768px)"

type DismissalValue = "temp" | "forever"

function readDismissal(): DismissalValue | null {
  if (typeof document === "undefined") return null
  const match = document.cookie.match(new RegExp(`(?:^|; )${COOKIE_NAME}=([^;]+)`))
  if (!match) return null
  const v = match[1]
  return v === "temp" || v === "forever" ? v : null
}

function writeDismissal(value: DismissalValue) {
  if (typeof document === "undefined") return
  const days = value === "forever" ? FOREVER_DAYS : TEMP_DAYS
  // sameSite=lax so it survives a Google OAuth round-trip; secure flag
  // only on production to avoid breaking localhost dev.
  const secure = typeof window !== "undefined" && window.location.protocol === "https:" ? "; secure" : ""
  document.cookie = `${COOKIE_NAME}=${value}; max-age=${days * 86400}; path=/; samesite=lax${secure}`
}

export function MobileExperienceBanner() {
  // null = hasn't decided yet (initial paint suppression to avoid hydration flash)
  // false = decided NO (desktop or dismissed)
  // true  = decided YES (mobile, not dismissed)
  const [show, setShow] = useState<boolean | null>(null)

  useEffect(() => {
    // Already dismissed at any tier? Then never show this session.
    if (readDismissal()) { setShow(false); return }

    const mql = window.matchMedia(MOBILE_BREAKPOINT)
    setShow(mql.matches)

    // Re-evaluate if the user resizes / rotates. Once dismissed it stays
    // dismissed — we don't re-arm the banner on every resize.
    function onChange(e: MediaQueryListEvent) {
      if (readDismissal()) return
      setShow(e.matches)
    }
    // addEventListener is the standard API; addListener is the deprecated
    // legacy. Modern Safari supports both, fall through if not available.
    if (mql.addEventListener) mql.addEventListener("change", onChange)
    else if ((mql as MediaQueryList).addListener) (mql as MediaQueryList).addListener(onChange)
    return () => {
      if (mql.removeEventListener) mql.removeEventListener("change", onChange)
      else if ((mql as MediaQueryList).removeListener) (mql as MediaQueryList).removeListener(onChange)
    }
  }, [])

  if (show !== true) return null

  function dismiss(value: DismissalValue) {
    writeDismissal(value)
    setShow(false)
  }

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        // Subtle orange-tinted band — matches brand without screaming
        // "warning". Sits above the AppShell content in document flow.
        background:    "linear-gradient(180deg, rgba(255,122,0,0.10) 0%, rgba(255,122,0,0.04) 100%)",
        borderBottom:  "1px solid rgba(255,122,0,0.25)",
        padding:       "12px 16px",
        fontFamily:    "Inter, system-ui, sans-serif",
      }}
    >
      <div style={{
        maxWidth: 1200, margin: "0 auto",
        display: "flex", alignItems: "center", gap: 12,
        flexWrap: "wrap",
      }}>
        {/* Icon — anchor visual identity */}
        <div style={{
          width: 32, height: 32, borderRadius: 8, flexShrink: 0,
          background: "rgba(255,122,0,0.12)",
          border: "1px solid rgba(255,122,0,0.25)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <Monitor style={{ width: 16, height: 16, color: "#FF7A00" }} />
        </div>

        {/* Copy — short, no jargon. Bold headline + supporting line. */}
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{
            fontSize: 13, fontWeight: 700, color: "var(--fg)",
            letterSpacing: "-0.01em", marginBottom: 2,
          }}>
            Best experience on desktop
          </div>
          <div style={{
            fontSize: 12, color: "var(--muted-fg)",
            lineHeight: 1.45,
          }}>
            The Plan My SaaS dashboard is built for wider screens. You can
            keep using it here — open this URL on your laptop for the full
            view (sidebars, charts, drag-and-drop).
          </div>
        </div>

        {/* Action cluster — flex-end on wide, full-width stack on narrow */}
        <div style={{
          display: "flex", gap: 6, alignItems: "center", flexShrink: 0,
        }}>
          <button
            onClick={() => dismiss("temp")}
            style={{
              padding: "8px 12px", borderRadius: 7, border: "none",
              background: "rgba(255,122,0,0.14)", color: "#FF7A00",
              fontSize: 12, fontWeight: 600, cursor: "pointer",
              minHeight: 36,
            }}
          >
            Got it
          </button>
          <button
            onClick={() => dismiss("forever")}
            style={{
              padding: "8px 12px", borderRadius: 7,
              background: "transparent", color: "var(--muted-fg)",
              border: "1px solid var(--border)",
              fontSize: 12, fontWeight: 500, cursor: "pointer",
              minHeight: 36,
            }}
          >
            Don&apos;t show again
          </button>
          <button
            onClick={() => dismiss("temp")}
            aria-label="Dismiss"
            style={{
              width: 32, height: 32, borderRadius: 7, padding: 0,
              background: "transparent", color: "var(--muted-fg)",
              border: "1px solid var(--border)", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <X style={{ width: 14, height: 14 }} />
          </button>
        </div>
      </div>
    </div>
  )
}
