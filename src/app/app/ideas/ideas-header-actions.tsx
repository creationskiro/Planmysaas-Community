"use client"

/**
 * Server → Client boundary helper: NovaButton's `icon` prop is a Lucide
 * component (function), which React 19 + Next 16 refuse to serialize from
 * a Server Component (`/app/app/ideas/page.tsx` is server-rendered).
 *
 * Mirrors the same pattern `src/app/app/projects/new-project-button.tsx`
 * uses — keep the icon on the client side where it belongs.
 *
 * Mobile responsive (2026-05-28):
 *   - >=  900px (default) — all 3 buttons with labels
 *   - 640-900px           — Dashboard + Connect product hide their labels
 *                          (icons only); New idea keeps its label
 *   - <  640px            — Dashboard hidden entirely; Connect product
 *                          icon-only; New idea keeps label
 * Keeps the primary CTA always reachable while preventing the PageHeader
 * from growing tall on phones.
 */

import { LayoutDashboard, GitBranch, Plus } from "lucide-react"
import { NovaButton } from "@/components/ui/nova-button"

export function IdeasHeaderActions() {
  return (
    <div className="iv-header-actions" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "nowrap" }}>
      <span className="iv-action-dash">
        <NovaButton
          href="/app/dashboard"
          variant="ghost"
          size="md"
          icon={LayoutDashboard}
          title="Open the multi-card dashboard overview"
          ariaLabel="Dashboard"
        >
          <span className="iv-action-label">Dashboard</span>
        </NovaButton>
      </span>
      <span className="iv-action-connect">
        <NovaButton
          href="/app/ideas/new?kind=upgrade"
          variant="outline"
          size="md"
          icon={GitBranch}
          title="Plan a v2/v3 of an existing product"
          ariaLabel="Connect product"
        >
          <span className="iv-action-label">Connect product</span>
        </NovaButton>
      </span>
      <NovaButton
        href="/app/ideas/new"
        variant="outline"
        size="md"
        icon={Plus}
      >
        New idea
      </NovaButton>

      <style>{`
        /* Tablet — collapse secondary button labels to icon-only */
        @media (max-width: 900px) {
          .iv-header-actions .iv-action-label { display: none; }
        }
        /* Phone — hide the lowest-priority "Dashboard" entirely */
        @media (max-width: 640px) {
          .iv-header-actions .iv-action-dash { display: none; }
        }
      `}</style>
    </div>
  )
}
