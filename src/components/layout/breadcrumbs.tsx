"use client"

import Link from "next/link"
import { usePathname, useParams } from "next/navigation"
import { ChevronRight, Home } from "lucide-react"

const ACCENT = "#FF7A00"

const PAGE_LABELS: Record<string, string> = {
  overview: "Overview",
  artifacts: "Artifact Hub",
  idea: "Idea",
  research: "Research",
  analysis: "Analysis",
  architecture: "Architecture",
  canvas: "Canvas",
  features: "Features",
  "technical-design": "Technical Design",
  "frontend-blueprint": "Frontend Blueprint",
  phases: "Phases",
  initiatives: "Initiatives",
  "event-flows": "Event Flows",
  decisions: "Decision Log",
  "risk-register": "Risk Register",
  prompts: "Prompt Studio",
  documentation: "Documentation",
  exports: "Exports",
  versions: "Versions",
  feedback: "Feedback",
  bugs: "Bugs",
  improvements: "Improvements",
  "change-requests": "Change Requests",
  "release-planning": "Release Planning",
  tracker: "Build Tracker",
  recovery: "Recovery",
  settings: "Settings",
}

interface BreadcrumbProps {
  projectName?: string | null
}

export function Breadcrumbs({ projectName }: BreadcrumbProps) {
  const pathname = usePathname()
  const params = useParams()
  const projectId = params?.id as string

  if (!pathname || !projectId) return null

  // Extract page segment
  const segments = pathname.split("/").filter(Boolean)
  // e.g. /app/projects/[id]/architecture → ["app","projects","[id]","architecture"]
  const pageSegment = segments[3] // the page after project id
  const pageLabel = pageSegment ? PAGE_LABELS[pageSegment] ?? pageSegment : null

  return (
    <nav aria-label="Breadcrumb" style={{
      display: "flex", alignItems: "center", gap: 4,
      padding: "6px 0",
      fontSize: 12,
      color: "var(--muted-fg)",
    }}>
      <Link href="/app/dashboard" style={{
        display: "flex", alignItems: "center", gap: 3,
        textDecoration: "none", color: "var(--muted-fg)",
        transition: "color 0.12s",
      }}>
        <Home style={{ width: 11, height: 11 }} />
      </Link>
      <ChevronRight style={{ width: 10, height: 10, color: "var(--border)" }} />

      <Link href="/app/projects" style={{
        textDecoration: "none", color: "var(--muted-fg)",
        transition: "color 0.12s",
      }}>
        Projects
      </Link>
      <ChevronRight style={{ width: 10, height: 10, color: "var(--border)" }} />

      {projectName && (
        <>
          <Link href={`/app/projects/${projectId}/overview`} style={{
            textDecoration: "none",
            color: pageLabel ? "var(--muted-fg)" : ACCENT,
            fontWeight: pageLabel ? 400 : 600,
            maxWidth: 160,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            transition: "color 0.12s",
          }}>
            {projectName}
          </Link>

          {pageLabel && (
            <>
              <ChevronRight style={{ width: 10, height: 10, color: "var(--border)" }} />
              <span style={{ color: ACCENT, fontWeight: 600 }}>{pageLabel}</span>
            </>
          )}
        </>
      )}
    </nav>
  )
}
