/**
 * lib/portal-root.ts
 * ───────────────────────────────────────────────────────────────────────────
 * One container that every React portal in the app mounts into.
 *
 * WHY THIS EXISTS
 * Portals used to target `document.body` directly, and `<body>` is the busiest
 * element on the page — it is where things that are not React put their nodes:
 *
 *   • next/script with `strategy="lazyOnload"` appends the analytics script
 *     some time after the page settles,
 *   • Google Analytics then appends more of its own,
 *   • browser extensions and page translators rewrite and re-parent nodes
 *     wherever they like.
 *
 * React inserts a portal's children relative to a sibling it recorded. When
 * something else has since inserted, moved or replaced nodes around it, that
 * reference is no longer a child of body, and the insert fails with
 * "NotFoundError: Failed to execute 'insertBefore' on 'Node'" — reported by a
 * customer on /app/dashboard.
 *
 * A dedicated container fixes the class of bug rather than one instance: no
 * third-party script has any reason to touch `#pms-portal-root`, so React's
 * view of its children stays true.
 *
 * The element is rendered by the root layout. The lookup below still creates it
 * if it is somehow missing, because a modal failing to open is worse than an
 * extra div.
 */

export const PORTAL_ROOT_ID = "pms-portal-root"

export function getPortalRoot(): HTMLElement | null {
  if (typeof document === "undefined") return null
  const existing = document.getElementById(PORTAL_ROOT_ID)
  if (existing) return existing
  try {
    const el = document.createElement("div")
    el.id = PORTAL_ROOT_ID
    document.body.appendChild(el)
    return el
  } catch {
    return document.body ?? null
  }
}
