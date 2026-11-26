"use client"

import useSWR from "swr"
import { useParams, useRouter } from "next/navigation"
import Link from "next/link"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
} from "recharts"
import {
  LayoutGrid, Target, Layers, Monitor, Database, Rocket, FileText,
  Wand2, CheckCircle2, AlertCircle, Clock, ExternalLink,
  Flag, GitBranch, Scale, ArrowRight, Shield, Zap,
} from "lucide-react"

const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", teal: "#14b8a6", pink: "#ec4899",
  card: "var(--card)", border: "var(--border)", bg: "var(--bg)",
}

const TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12, color: "var(--fg)" },
  labelStyle: { color: "var(--fg)", fontWeight: 600 },
}

const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14,
  padding: "20px 22px", position: "relative", overflow: "hidden",
  transition: "all 0.2s ease", ...extra,
})

type ArtifactStatus = "generated" | "partial" | "missing"

interface ArtifactDef { id: string; label: string; source: string; href: string; description: string }
interface CategoryDef { id: string; label: string; icon: any; color: string; artifacts: ArtifactDef[] }

const CATALOG: CategoryDef[] = [
  { id: "business", label: "Business Artifacts", icon: Target, color: "#E86E00", artifacts: [
    { id: "product-brief", label: "Product Brief", source: "idea", href: "idea", description: "Problem, audience, ICP and value proposition" },
    { id: "problem-stmt", label: "Problem Statement", source: "idea", href: "idea", description: "Precise definition of the problem being solved" },
    { id: "research-report", label: "Competitor Summary", source: "research", href: "research", description: "Competitor gaps, feature opportunities, insights" },
  ]},
  { id: "product", label: "Product Planning", icon: Layers, color: "#0369a1", artifacts: [
    { id: "product-def", label: "Product Definition", source: "analysis", href: "analysis", description: "Vision, scope, modules, roles, metrics" },
    { id: "analysis", label: "Analysis Report", source: "analysis", href: "analysis", description: "SWOT, PMF, Porter's 5 Forces, risk matrix" },
    { id: "initiatives", label: "Initiative Hierarchy", source: "initiatives", href: "initiatives", description: "Strategic initiatives with epics" },
    { id: "validation", label: "Idea Validation", source: "analysis", href: "idea-validation", description: "Go/no-go verdict with composite score" },
  ]},
  { id: "ux", label: "UX Artifacts", icon: Monitor, color: "#0f766e", artifacts: [
    { id: "routes", label: "Route Map", source: "frontend-blueprint", href: "frontend-blueprint", description: "All public and authenticated routes" },
    { id: "pages", label: "Page Inventory", source: "frontend-blueprint", href: "frontend-blueprint", description: "All pages with purpose and data needs" },
    { id: "event-flows", label: "Event Storming Map", source: "event-flows", href: "event-flows", description: "Trigger → action → state for all workflows" },
  ]},
  { id: "architecture", label: "Architecture Artifacts", icon: LayoutGrid, color: "#b45309", artifacts: [
    { id: "arch", label: "Architecture Diagram", source: "architecture", href: "architecture", description: "Module hierarchy, nodes, and dependencies" },
    { id: "tech-design", label: "Technical Design", source: "technical-design", href: "technical-design", description: "Data models, services, APIs, background jobs" },
    { id: "decisions", label: "Decision Log (ADRs)", source: "decisions", href: "decisions", description: "Architecture decisions with rationale" },
  ]},
  { id: "data", label: "Data Architecture", icon: Database, color: "#0f7499", artifacts: [
    { id: "data-models", label: "Entity List + ERD", source: "technical-design", href: "technical-design", description: "All entities with fields and relations" },
    { id: "api-groups", label: "API Surface Map", source: "technical-design", href: "technical-design", description: "All API groups and endpoints" },
    { id: "bg-jobs", label: "Queue/Worker Map", source: "technical-design", href: "technical-design", description: "Background jobs with triggers and retry" },
  ]},
  { id: "delivery", label: "Delivery Planning", icon: Rocket, color: "#be185d", artifacts: [
    { id: "phases", label: "Phase Roadmap", source: "phases", href: "phases", description: "Development phases with milestones and risks" },
    { id: "features", label: "Feature Specifications", source: "features", href: "features", description: "Per-feature workflows, validations, edge cases" },
    { id: "releases", label: "Release Plan", source: "release-planning", href: "release-planning", description: "Release notes and version planning" },
  ]},
  { id: "docs", label: "Documentation", icon: FileText, color: "#6366f1", artifacts: [
    { id: "prd", label: "PRD", source: "documentation", href: "documentation", description: "Product Requirements Document" },
    { id: "arch-doc", label: "Architecture Doc", source: "documentation", href: "documentation", description: "Full architecture documentation" },
    { id: "tech-doc", label: "Technical Design Doc", source: "documentation", href: "documentation", description: "Technical specifications document" },
    { id: "frontend-doc", label: "Frontend Blueprint Doc", source: "documentation", href: "documentation", description: "Frontend architecture documentation" },
    { id: "export", label: "Export Bundle", source: "exports", href: "exports", description: "Full project handoff bundle" },
  ]},
  { id: "prompts", label: "AI Build Artifacts", icon: Wand2, color: "#FF7A00", artifacts: [
    { id: "prompt-pack", label: "Master Prompt Pack", source: "prompts", href: "prompts", description: "Ready-to-paste prompts for Cursor / Claude / v0 / Bolt — system prompt, architecture, data model, API conventions, auth, UI, and one per feature" },
    { id: "recovery", label: "Recovery Prompts", source: "recovery", href: "recovery", description: "AI repair and recovery prompt pack" },
  ]},
]

// ── Components ──────────────────────────────────────────────────────────────

function ScoreRing({ score, size = 72, color = ACCENT, label }: { score: number; size?: number; color?: string; label?: string }) {
  const s = Math.max(0, Math.min(100, score))
  const r = (size - 10) / 2
  const circ = 2 * Math.PI * r
  const dash = (s / 100) * circ
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth="8" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="8"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" style={{ filter: `drop-shadow(0 0 6px ${color}60)` }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: size < 80 ? 16 : 22, fontWeight: 800, color: C.text }}>{s}</span>
        {label && <span style={{ fontSize: 9, color: C.muted, marginTop: 1 }}>{label}</span>}
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: ArtifactStatus }) {
  const meta = {
    generated: { icon: CheckCircle2, color: C.success, label: "Generated" },
    partial:   { icon: AlertCircle,  color: C.warning, label: "Partial" },
    missing:   { icon: Clock,        color: C.muted,   label: "Missing" },
  }[status]
  const Icon = meta.icon
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 99, backgroundColor: `${meta.color}15`, color: meta.color, border: `1px solid ${meta.color}25` }}>
      <Icon size={10} />{meta.label}
    </span>
  )
}

// Every stage endpoint the hub summarises. Fetched together under one SWR key,
// so a return visit renders from cache at once and revalidates behind it.
const SOURCES = [
  "idea", "research", "analysis", "architecture", "features",
  "technical-design", "frontend-blueprint", "phases", "prompts",
  "documentation", "exports", "decisions", "initiatives", "event-flows",
  "release-planning",
]

async function fetchSources(projectId: string): Promise<Record<string, any>> {
  const results = await Promise.all(
    SOURCES.map(async (s) => {
      try {
        const r = await fetch(`/api/projects/${projectId}/${s}`)
        return [s, r.ok ? await r.json() : null] as const
      } catch { return [s, null] as const }
    })
  )
  return Object.fromEntries(results)
}

// ── Main Page ───────────────────────────────────────────────────────────────

export default function ArtifactsPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = params?.id as string

  const { data: sourceData = {}, isLoading: loading, mutate } = useSWR(
    projectId ? ["artifact-hub", projectId] : null,
    ([, id]: [string, string]) => fetchSources(id),
    { revalidateOnFocus: false, dedupingInterval: 10000 },
  )

  // Auto-refresh on Nova task complete — Artifact Hub aggregates every stage.
  // (router.refresh() did nothing here: the data never came from the server render.)
  useNovaTaskEvents(projectId, [], { onComplete: () => { void mutate() } })

  const getStatus = (source: string): ArtifactStatus => {
    const d = sourceData[source]
    if (!d) return "missing"
    if (Array.isArray(d)) return d.length > 0 ? "generated" : "missing"
    if (typeof d === "object") {
      if (source === "research") {
        const runs = d as any[]
        if (!runs?.length) return "missing"
        return runs[0]?.status === "completed" || runs[0]?.status === "skills_pending" ? "generated" : "partial"
      }
      return "generated"
    }
    return "missing"
  }

  const allArtifacts = CATALOG.flatMap(c => c.artifacts)
  const statuses = allArtifacts.map(a => getStatus(a.source))
  const generated = statuses.filter(s => s === "generated").length
  const partial = statuses.filter(s => s === "partial").length
  const missing = statuses.filter(s => s === "missing").length
  const pct = allArtifacts.length > 0 ? Math.round((generated / allArtifacts.length) * 100) : 0

  // Category completion data for pie
  const categoryData = CATALOG.map(cat => {
    const done = cat.artifacts.filter(a => getStatus(a.source) === "generated").length
    return { name: cat.label, value: done, total: cat.artifacts.length, fill: cat.color }
  })

  // Status pie
  const statusPieData = [
    { name: "Generated", value: generated, fill: C.success },
    { name: "Partial", value: partial, fill: C.warning },
    { name: "Missing", value: missing, fill: "var(--border)" },
  ].filter(d => d.value > 0)

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`@media (max-width: 768px) { .ah-grid-2 { grid-template-columns: 1fr !important; } .ah-grid-3 { grid-template-columns: 1fr 1fr !important; } }`}</style>

      {/* Premium Header */}
      <div style={{ padding: "20px 24px 16px", borderBottom: `1px solid ${C.border}`, backgroundColor: C.card, flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <ScoreRing score={pct} size={80} color={pct === 100 ? C.success : ACCENT} label="complete" />
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <h1 style={{ fontSize: 17, fontWeight: 800, color: C.text }}>Artifact Hub</h1>
            </div>
            <p style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>Every generated artifact in one place — {allArtifacts.length} artifacts across {CATALOG.length} categories.</p>
            {!loading && (
              <div style={{ display: "flex", gap: 14 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, color: C.success }}><CheckCircle2 size={11} />{generated} generated</span>
                {partial > 0 && <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, color: C.warning }}><AlertCircle size={11} />{partial} partial</span>}
                <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, color: C.muted }}><Clock size={11} />{missing} missing</span>
              </div>
            )}
          </div>
        </div>

        {/* Progress bar */}
        {!loading && (
          <div style={{ marginTop: 14, height: 6, backgroundColor: "var(--muted)", borderRadius: 99, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${pct}%`, borderRadius: 99, background: `linear-gradient(90deg, ${ACCENT}, ${pct === 100 ? C.success : ACCENT}cc)`, boxShadow: `0 0 10px ${ACCENT}40`, transition: "width 0.8s ease" }} />
          </div>
        )}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 40px" }}>
        {loading ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 200, color: C.muted, fontSize: 13 }}>Loading artifact status...</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

            {/* Category Cards */}
            {CATALOG.map((cat) => {
              const Icon = cat.icon
              const catStatuses = cat.artifacts.map(a => getStatus(a.source))
              const catGenerated = catStatuses.filter(s => s === "generated").length
              const catPct = Math.round((catGenerated / cat.artifacts.length) * 100)
              const allDone = catGenerated === cat.artifacts.length

              return (
                <div key={cat.id} style={{
                  ...card({ padding: 0, borderTop: `4px solid ${cat.color}` }),
                }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = `${cat.color}50`; e.currentTarget.style.borderTopColor = cat.color; e.currentTarget.style.boxShadow = `0 4px 16px -4px ${cat.color}20` }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderTopColor = cat.color; e.currentTarget.style.boxShadow = "none" }}
                >
                  {/* Category header */}
                  <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
                    <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${cat.color}15`, border: `1px solid ${cat.color}25`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon style={{ width: 15, height: 15, color: cat.color }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{cat.label}</p>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 800, color: allDone ? C.success : cat.color }}>{catGenerated}/{cat.artifacts.length}</span>
                      {/* Mini progress */}
                      <div style={{ width: 60, height: 4, backgroundColor: "var(--muted)", borderRadius: 99, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${catPct}%`, borderRadius: 99, backgroundColor: allDone ? C.success : cat.color, transition: "width 0.5s ease" }} />
                      </div>
                    </div>
                  </div>

                  {/* Artifacts list */}
                  <div>
                    {cat.artifacts.map((artifact, i) => {
                      const status = getStatus(artifact.source)
                      return (
                        <Link
                          key={artifact.id}
                          href={`/app/projects/${projectId}/${artifact.href}`}
                          style={{
                            display: "flex", alignItems: "center", gap: 12,
                            padding: "12px 18px", textDecoration: "none",
                            borderBottom: i < cat.artifacts.length - 1 ? `1px solid ${C.border}` : "none",
                            backgroundColor: "transparent",
                            transition: "background 0.12s",
                          }}
                          onMouseOver={(e) => (e.currentTarget.style.backgroundColor = "var(--muted)")}
                          onMouseOut={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                        >
                          {/* Status dot */}
                          <div style={{
                            width: 10, height: 10, borderRadius: "50%", flexShrink: 0,
                            backgroundColor: status === "generated" ? C.success : status === "partial" ? C.warning : "var(--border)",
                            boxShadow: status === "generated" ? `0 0 6px ${C.success}40` : "none",
                          }} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ fontSize: 12.5, fontWeight: status === "generated" ? 600 : 500, color: C.text }}>{artifact.label}</p>
                            <p style={{ fontSize: 11, color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{artifact.description}</p>
                          </div>
                          <StatusBadge status={status} />
                          <ArrowRight style={{ width: 12, height: 12, color: C.muted, flexShrink: 0 }} />
                        </Link>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
