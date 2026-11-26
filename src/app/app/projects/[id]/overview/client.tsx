"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts"
import {
  Zap, Target, Cpu, FileText, Calendar, Sparkles, Copy, Check,
  Server, Database, Globe, Lock, Package, Bot, ArrowRight,
  ChevronRight, ChevronDown, Layers, CheckCircle2,
  Users, BarChart3, Flag, Play, Shield, Activity,
  AlertTriangle, Rocket, Clock, ArrowUpCircle, RefreshCcw,
} from "lucide-react"
import Link from "next/link"
import { AutoPilotButton } from "@/components/autopilot/autopilot-button"
import { NovaButton } from "@/components/ui/nova-button"
import { RelativeTime, relativeTime, useNow } from "@/components/shared/relative-time"
import { formatDate as formatStableDate } from "@/lib/format-stable"

const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", pink: "#ec4899", teal: "#14b8a6",
  card: "var(--card)", border: "var(--border)", bg: "var(--bg)",
}

const TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12, color: "var(--fg)" },
  labelStyle: { color: "var(--fg)", fontWeight: 600, marginBottom: 4 },
}
const AXIS_PROPS = {
  tick: { fill: "var(--muted-fg)", fontSize: 10 },
  tickLine: false as const,
  axisLine: false as const,
}

const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14,
  padding: "20px 22px", position: "relative", overflow: "hidden",
  transition: "all 0.2s ease", ...extra,
})

const ARCH_COLORS: Record<string, string> = {
  frontend: "#3b82f6", backend: "#10b981", database: "#f59e0b",
  auth: "#FF9A35", external: "#6b7280", queue: "#f97316", storage: "#06b6d4", ai: "#FF7A00",
}
const ARCH_ICONS: Record<string, any> = {
  frontend: Globe, backend: Server, database: Database, auth: Lock,
  external: Package, queue: Package, storage: Database, ai: Bot,
}
const STAGE_COLORS = ["#FF7A00", "#3b82f6", "#8b5cf6", "#10b981", "#f59e0b", "#ec4899", "#06b6d4", "#f97316", "#FF7A00", "#16a34a"]

// ── Premium Components ──────────────────────────────────────────────────────

function PremiumCard({ title, children, color, glowColor }: { title?: string; children: React.ReactNode; color?: string; glowColor?: string }) {
  return (
    <div style={{ ...card(), ...(glowColor ? { boxShadow: `0 0 30px -10px ${glowColor}20` } : {}) }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = (color || ACCENT) + "50"; e.currentTarget.style.transform = "translateY(-1px)" }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none" }}
    >
      {glowColor && <div style={{ position: "absolute", top: -30, right: -30, width: 100, height: 100, borderRadius: "50%", background: `radial-gradient(circle, ${glowColor}15, transparent 70%)`, pointerEvents: "none" }} />}
      {title && <p style={{ fontSize: 10, fontWeight: 700, color: color || C.muted, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 14, position: "relative" }}>{title}</p>}
      <div style={{ position: "relative" }}>{children}</div>
    </div>
  )
}

function KPICard({ label, value, icon: Icon, color, sub }: { label: string; value: string | number; icon: React.ElementType; color: string; sub?: string }) {
  const isShort = String(value).length <= 12
  return (
    <div style={{ ...card(), cursor: "default" }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}50`; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${color}30` }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
    >
      <div style={{ position: "absolute", top: -24, right: -24, width: 90, height: 90, borderRadius: "50%", background: `radial-gradient(circle, ${color}15, transparent 70%)` }} />
      <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 10 }}>
        <Icon size={14} style={{ color }} />
      </div>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4, position: "relative" }}>{label}</div>
      <div style={{ fontSize: isShort ? 22 : 13, fontWeight: isShort ? 800 : 600, color: C.text, position: "relative" }}>{value}</div>
      {sub && <div style={{ fontSize: 10, color: C.muted, marginTop: 4, position: "relative", opacity: 0.7 }}>{sub}</div>}
    </div>
  )
}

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
        {label && <span style={{ fontSize: 9, color: C.muted, textAlign: "center", marginTop: 1 }}>{label}</span>}
      </div>
    </div>
  )
}

// ── Pipeline Builder ────────────────────────────────────────────────────────
type StepStatus = "done" | "ready" | "blocked" | "warning"
interface GenStep { key: string; label: string; href: string; status: StepStatus }

function buildSteps(project: any): GenStep[] {
  const has = (k: string) => {
    if (k === "idea") return !!project.idea?.problemStatement
    if (k === "research") return (project.researchRuns?.length ?? 0) > 0 && ["complete", "completed"].includes(project.researchRuns?.[0]?.status)
    if (k === "prodDef") return !!project.productDefinition
    if (k === "arch") return (project.architectureVersions?.length ?? 0) > 0
    if (k === "features") return (project.featureSpecVersions?.length ?? 0) > 0
    if (k === "tech") return (project.technicalDesignVersions?.length ?? 0) > 0
    if (k === "frontend") return (project.frontendBlueprintVersions?.length ?? 0) > 0
    if (k === "phases") return (project.phasePlanVersions?.length ?? 0) > 0
    if (k === "prompts") return (project.promptPacks?.length ?? 0) > 0
    if (k === "docs") return (project.documents?.length ?? 0) > 0
    return false
  }

  // A generated stage is "outdated" when it was produced BEFORE the current
  // validation baseline (the founder refreshed the baseline / re-promoted with
  // corrected validation after generating it). Drives the "regenerate" nudge.
  const baseMs = project.baselineUpdatedAt ? new Date(project.baselineUpdatedAt).getTime() : 0
  const docCreatedAt = (k: string): number => {
    const first = (arr?: Array<{ createdAt?: string | Date }>) => (arr && arr[0]?.createdAt ? new Date(arr[0].createdAt as string | Date).getTime() : 0)
    switch (k) {
      case "research":     return first(project.researchRuns)
      case "arch":         return first(project.architectureVersions)
      case "features":     return first(project.featureSpecVersions)
      case "tech":         return first(project.technicalDesignVersions)
      case "frontend":     return first(project.frontendBlueprintVersions)
      case "phases":       return first(project.phasePlanVersions)
      case "prompts":      return first(project.promptPacks)
      case "docs":         return first(project.documents)
      default:             return 0
    }
  }
  // status = done, unless the doc predates the baseline → warning (outdated).
  const st = (k: string, doneKey: string, ready: boolean): StepStatus => {
    if (has(doneKey)) {
      const created = docCreatedAt(k)
      if (baseMs && created && created < baseMs) return "warning"
      return "done"
    }
    return ready ? "ready" : "blocked"
  }

  return [
    { key: "idea", label: "Idea", href: "idea", status: has("idea") ? "done" : "ready" },
    { key: "research", label: "Research", href: "research", status: st("research", "research", has("idea")) },
    { key: "analysis", label: "Analysis", href: "analysis", status: has("prodDef") ? "done" : has("idea") ? "ready" : "blocked" },
    { key: "architecture", label: "Architecture", href: "architecture", status: st("arch", "arch", has("prodDef")) },
    { key: "features", label: "Features", href: "features", status: st("features", "features", has("arch")) },
    { key: "tech", label: "Tech Design", href: "technical-design", status: st("tech", "tech", has("features")) },
    { key: "frontend", label: "Frontend", href: "frontend-blueprint", status: st("frontend", "frontend", has("tech")) },
    { key: "phases", label: "Phases", href: "phases", status: st("phases", "phases", has("features")) },
    { key: "prompts", label: "Prompts", href: "prompts", status: st("prompts", "prompts", has("tech")) },
    { key: "docs", label: "Docs", href: "documentation", status: st("docs", "docs", has("prompts")) },
  ]
}

// ── Blueprint Tree ──────────────────────────────────────────────────────────
function BlueprintTree({ projectName, projectId, arch, specVersion }: { projectName: string; projectId: string; arch: any; specVersion: any }) {
  const router = useRouter()
  const [openNodes, setOpenNodes] = useState<Set<string>>(new Set(["root", "arch", "features"]))
  const toggle = (id: string) => setOpenNodes(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
  const nav = (href: string) => router.push(`/app/projects/${projectId}/${href}`)

  const featuresByModule: Record<string, any[]> = {}
  for (const spec of specVersion?.specs ?? []) {
    const mod = spec.module || "General"
    if (!featuresByModule[mod]) featuresByModule[mod] = []
    featuresByModule[mod].push(spec)
  }

  const TreeNode = ({ id, label, depth = 0, icon: Icon, color, badge, children, onClick }: {
    id: string; label: string; depth?: number; icon?: any; color?: string; badge?: string; children?: React.ReactNode; onClick?: () => void
  }) => {
    const hasChildren = !!children
    const isOpen = openNodes.has(id)
    return (
      <div>
        <div onClick={() => { if (hasChildren) toggle(id); if (onClick) onClick() }}
          style={{ display: "flex", alignItems: "center", gap: 7, padding: `5px ${8 + depth * 18}px`, cursor: hasChildren || onClick ? "pointer" : "default", borderRadius: 7, marginBottom: 2, backgroundColor: "transparent" }}
          onMouseEnter={e => (e.currentTarget.style.backgroundColor = "var(--muted)")}
          onMouseLeave={e => (e.currentTarget.style.backgroundColor = "transparent")}
        >
          {hasChildren ? (isOpen ? <ChevronDown style={{ width: 12, height: 12, color: C.muted, flexShrink: 0 }} /> : <ChevronRight style={{ width: 12, height: 12, color: C.muted, flexShrink: 0 }} />) : <div style={{ width: 12, height: 12, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}><div style={{ width: 4, height: 4, borderRadius: "50%", backgroundColor: color ?? C.muted }} /></div>}
          {Icon && <Icon style={{ width: 12, height: 12, color: color ?? C.muted, flexShrink: 0 }} />}
          <span style={{ fontSize: depth === 0 ? 13 : 12, fontWeight: depth <= 1 ? 600 : 400, color: C.text, flex: 1 }}>{label}</span>
          {badge && <span style={{ fontSize: 10, padding: "1px 6px", backgroundColor: `${ACCENT}15`, color: ACCENT, borderRadius: 99, fontWeight: 600 }}>{badge}</span>}
        </div>
        {hasChildren && isOpen && children}
      </div>
    )
  }

  return (
    <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 12 }}>
      <TreeNode id="root" label={projectName} depth={0} icon={Layers} color={ACCENT}>
        {arch && (
          <TreeNode id="arch" label="Architecture" depth={1} icon={Server} color="#FF7A00" badge={`${arch.nodes?.length ?? 0} modules`} onClick={() => nav("architecture")}>
            {(arch.nodes ?? []).map((node: any) => {
              const color = ARCH_COLORS[node.type] ?? "#6b7280"
              const related = specVersion?.specs?.filter((s: any) => s.module?.toLowerCase().includes(node.label?.toLowerCase().split(" ")[0])) ?? []
              return (
                <TreeNode key={node.id} id={`arch-${node.id}`} label={node.label} depth={2} color={color} badge={related.length > 0 ? `${related.length} ft` : undefined}>
                  {related.length > 0 ? related.slice(0, 4).map((f: any) => <TreeNode key={f.id} id={`ft-${f.id}`} label={f.title} depth={3} onClick={() => nav("features")} />) : null}
                </TreeNode>
              )
            })}
          </TreeNode>
        )}
        {specVersion && (
          <TreeNode id="features" label="Features" depth={1} icon={FileText} color="#10b981" badge={`${specVersion.specs?.length ?? 0} specs`} onClick={() => nav("features")}>
            {Object.entries(featuresByModule).map(([mod, specs]) => (
              <TreeNode key={mod} id={`mod-${mod}`} label={mod} depth={2} color="#10b981" badge={`${specs.length}`}>
                {specs.map((s: any) => <TreeNode key={s.id} id={`s-${s.id}`} label={s.title} depth={3} onClick={() => nav("features")} />)}
              </TreeNode>
            ))}
          </TreeNode>
        )}
      </TreeNode>
    </div>
  )
}

// ── Paginated Features List ─────────────────────────────────────────────────
const FEATURES_PAGE_SIZE = 10

function FeaturesList({ specs, isMobile }: { specs: any[]; isMobile: boolean }) {
  const [visibleCount, setVisibleCount] = useState(FEATURES_PAGE_SIZE)
  const visible = specs.slice(0, visibleCount)
  const hasMore = visibleCount < specs.length

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {visible.map((spec: any, idx: number) => {
        const col = STAGE_COLORS[idx % STAGE_COLORS.length]
        return (
          <div key={spec.id} style={{ ...card({ borderTop: `3px solid ${col}`, padding: "16px 18px" }) }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 10 }}>
              <div style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: `${col}15`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><FileText style={{ width: 12, height: 12, color: col }} /></div>
              <div><p style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{spec.title}</p><p style={{ fontSize: 11, color: C.muted }}>{spec.module} · {spec.actor}</p></div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10 }}>
              {spec.purpose && <div><p style={{ fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 3 }}>Purpose</p><p style={{ fontSize: 12, color: C.sub, lineHeight: 1.6 }}>{spec.purpose}</p></div>}
              {spec.workflow && <div><p style={{ fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 3 }}>Workflow</p><p style={{ fontSize: 12, color: C.sub, lineHeight: 1.6 }}>{spec.workflow}</p></div>}
            </div>
          </div>
        )
      })}
      {hasMore && (
        <div style={{ display: "flex", justifyContent: "center" }}>
          <NovaButton
            onClick={() => setVisibleCount(c => c + FEATURES_PAGE_SIZE)}
            variant="outline"
            size="sm"
          >
            Show more ({specs.length - visibleCount} remaining)
          </NovaButton>
        </div>
      )}
      {!hasMore && specs.length > FEATURES_PAGE_SIZE && (
        <button
          onClick={() => setVisibleCount(FEATURES_PAGE_SIZE)}
          style={{
            padding: "8px 0", background: "none", border: "none",
            fontSize: 11, color: "var(--muted-fg)", cursor: "pointer",
          }}
        >
          Collapse
        </button>
      )}
    </div>
  )
}

// ── Main Component ──────────────────────────────────────────────────────────
interface Props { project: any }

export function ProjectOverviewClient({ project }: Props) {
  const router = useRouter()
  // Auto-refresh on Nova task complete — overview aggregates across stages.
  useNovaTaskEvents(project.id, [], { onComplete: () => router.refresh() })
  const [tab, setTab] = useState<string>("overview")
  const [tabReady, setTabReady] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [isMobile, setIsMobile] = useState(false)

  const switchTab = (id: string) => {
    if (id === tab) return
    setTabReady(false)
    setTab(id)
    // Brief fade-in transition for tab content
    requestAnimationFrame(() => { requestAnimationFrame(() => setTabReady(true)) })
  }

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768)
    check(); window.addEventListener("resize", check); return () => window.removeEventListener("resize", check)
  }, [])

  const def = project.productDefinition
  const arch = project.architectureVersions?.[0]
  const specVersion = project.featureSpecVersions?.[0]
  const phaseVersion = project.phasePlanVersions?.[0]
  const promptPack = project.promptPacks?.[0]


  // "Updated 3h ago" — relative only once mounted. Computed during render it
  // gave the server one answer and the browser another a second later
  // ("59m ago" → "1h ago"): React #418, prod 2026-09-17.
  const now = useNow()
  const formatDate = (d: string | Date | null | undefined) => {
    if (!d) return null
    const t = new Date(d).getTime()
    if (!Number.isFinite(t)) return null
    return now === null ? formatStableDate(t) : relativeTime(t, now)
  }

  const copy = (text: string, id: string) => { navigator.clipboard.writeText(text); setCopiedId(id); setTimeout(() => setCopiedId(null), 2000) }

  const steps = buildSteps(project)
  const done = steps.filter(s => s.status === "done").length
  const pct = Math.round((done / steps.length) * 100)
  const nextReady = steps.find(s => s.status === "ready")
  // Stages generated before the current validation baseline — need regenerating.
  const outdatedSteps = steps.filter(s => s.status === "warning")

  const totalModules = arch?.nodes?.length ?? 0
  const totalFeatures = specVersion?.specs?.length ?? 0
  const totalPhases = phaseVersion?.phases?.length ?? 0
  const totalWeeks = phaseVersion?.phases?.reduce((a: number, p: any) => a + (p.estimatedWeeks || 0), 0) ?? 0
  const totalPrompts = promptPack?.items?.length ?? 0
  const totalMilestones = phaseVersion?.phases?.reduce((a: number, p: any) => a + (p.milestones?.length || 0), 0) ?? 0
  const userRoles = [...(def?.userRoles ?? []), ...(def?.adminRoles ?? [])].length

  const moduleFeatureCounts: Record<string, number> = {}
  ;(specVersion?.specs ?? []).forEach((s: any) => { const mod = s.module || "General"; moduleFeatureCounts[mod] = (moduleFeatureCounts[mod] ?? 0) + 1 })
  const moduleChartData = Object.entries(moduleFeatureCounts).map(([name, count], i) => ({ name: name.length > 14 ? name.slice(0, 14) + "..." : name, count, color: STAGE_COLORS[i % STAGE_COLORS.length] }))

  const phaseChartData = (phaseVersion?.phases ?? []).map((p: any, i: number) => ({ name: p.name?.length > 14 ? p.name.slice(0, 14) + "..." : p.name, weeks: p.estimatedWeeks ?? 0, color: STAGE_COLORS[i % STAGE_COLORS.length] }))

  const TABS = [
    { id: "overview", label: "Overview" },
    ...(arch ? [{ id: "architecture", label: `Architecture (${totalModules})` }] : []),
    ...(specVersion ? [{ id: "features", label: `Features (${totalFeatures})` }] : []),
    ...(phaseVersion ? [{ id: "phases", label: `Phases (${totalPhases})` }] : []),
    ...(promptPack ? [{ id: "prompts", label: `Prompts (${totalPrompts})` }] : []),
    ...((arch || specVersion) ? [{ id: "blueprint", label: "Blueprint Tree" }] : []),
  ]

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`@media (max-width: 768px) { .ov-grid-4 { grid-template-columns: 1fr 1fr !important; } .ov-grid-3 { grid-template-columns: 1fr !important; } .ov-grid-2 { grid-template-columns: 1fr !important; } }`}</style>

      {/* Header */}
      {/* Wraps on a phone: the Generate button drops under the title instead
          of squeezing it. The meta line skips empty parts — a project with no
          category used to start with a stray "·". */}
      <div style={{ borderBottom: `1px solid ${C.border}`, backgroundColor: C.card, flexShrink: 0, padding: isMobile ? "12px 14px" : "12px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0, flex: "1 1 220px" }}>
          <h1 style={{ fontSize: 15, fontWeight: 600, color: C.text }}>{project.name}</h1>
          <p style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
            {[project.category, project.projectType ?? "MVP"].filter(Boolean).join(" · ")}
            {project.updatedAt && <span style={{ opacity: 0.7 }}> · Updated <RelativeTime date={project.updatedAt} /></span>}
          </p>
        </div>
        <AutoPilotButton projectId={project.id} hasIdea={!!project.idea} projectName={project.name} />
      </div>

      {/* Tab Bar */}
      {def && (
        <div style={{ display: "flex", borderBottom: `1px solid ${C.border}`, backgroundColor: C.card, overflowX: "auto", flexShrink: 0, padding: "0 16px", gap: 2 }}>
          {TABS.map(t => (
            <button key={t.id} onClick={() => switchTab(t.id)} style={{
              padding: "11px 14px", fontSize: 11.5, border: "none", background: "none", cursor: "pointer",
              fontWeight: tab === t.id ? 700 : 400, color: tab === t.id ? ACCENT : C.muted, whiteSpace: "nowrap",
              borderBottom: `2px solid ${tab === t.id ? ACCENT : "transparent"}`, marginBottom: -1,
            }}>{t.label}</button>
          ))}
        </div>
      )}

      {/* Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: isMobile ? "16px 14px" : "20px 20px 40px", backgroundColor: "var(--bg)", opacity: tabReady ? 1 : 0, transition: "opacity 0.15s ease" }}>

        {/* Empty State */}
        {!def && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 400, textAlign: "center" }}>
            <div style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: `${ACCENT}15`, border: `1px solid ${ACCENT}25`, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 18, boxShadow: `0 4px 24px ${ACCENT}15` }}>
              <Sparkles style={{ width: 22, height: 22, color: ACCENT }} />
            </div>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 8 }}>Ready to generate your blueprint</h3>
            <p style={{ fontSize: 13, color: C.muted, maxWidth: 340, lineHeight: 1.7, marginBottom: 20 }}>Click Generate All to produce your full architecture, features, tech design, phases, and prompts.</p>
            <AutoPilotButton projectId={project.id} hasIdea={!!project.idea} projectName={project.name} />
          </div>
        )}

{/* ═══════════════════════ OVERVIEW TAB ═══════════════════════ */}
{def && tab === "overview" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    {/* Baseline-changed nudge — some stages predate the current validation
        baseline (founder refreshed it / re-promoted with corrected validation).
        Points them at the exact stages to regenerate. Closes the loop from the
        "Refresh baseline" action on the validation view. */}
    {outdatedSteps.length > 0 && (
      <div style={{
        display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap",
        padding: "13px 16px", borderRadius: 12,
        background: `${C.warning}12`, border: `1px solid ${C.warning}45`,
      }}>
        <AlertTriangle style={{ width: 17, height: 17, color: C.warning, flexShrink: 0, marginTop: 1 }} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: C.text, margin: 0 }}>
            {outdatedSteps.length} stage{outdatedSteps.length !== 1 ? "s were" : " was"} built on an older validation baseline
          </p>
          <p style={{ fontSize: 12.5, color: C.sub, margin: "4px 0 8px", lineHeight: 1.5 }}>
            You refreshed the validation after generating {outdatedSteps.length !== 1 ? "these" : "this"}. Regenerate to use your corrected validation:
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {outdatedSteps.map((s) => (
              <Link key={s.key} href={`/app/projects/${project.id}/${s.href}`}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600,
                  color: "#b45309", textDecoration: "none", padding: "4px 11px", borderRadius: 99,
                  border: `1px solid ${C.warning}55`, background: "var(--card)",
                }}>
                <RefreshCcw style={{ width: 11, height: 11 }} /> {s.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    )}

    {/* Pipeline Progress */}
    <div style={{ ...card() }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${ACCENT}50`; e.currentTarget.style.boxShadow = `0 8px 30px -8px ${ACCENT}25` }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
    >
      <div style={{ position: "absolute", top: -40, right: -40, width: 150, height: 150, borderRadius: "50%", background: `radial-gradient(circle, ${ACCENT}12, transparent 70%)` }} />
      <div style={{ display: "flex", alignItems: "center", gap: 20, position: "relative", marginBottom: 18 }}>
        <ScoreRing score={pct} size={80} color={done === steps.length ? C.success : ACCENT} label="complete" />
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Pipeline Progress</p>
          <p style={{ fontSize: 17, fontWeight: 800, color: C.text, marginTop: 4 }}>{done}/{steps.length} Stages Complete</p>
          {nextReady && <p style={{ fontSize: 12, color: C.sub, marginTop: 4 }}>Next: <Link href={`/app/projects/${project.id}/${nextReady.href}`} style={{ color: ACCENT, fontWeight: 600, textDecoration: "none" }}>{nextReady.label}</Link></p>}
        </div>
      </div>
      {/* On a phone the stages sit in a 5-wide grid, all visible — as a
          sideways strip the later ones were cut off at the card edge. */}
      <div style={isMobile
        ? { display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", rowGap: 14, columnGap: 4 }
        : { display: "flex", alignItems: "center", gap: 0, overflowX: "auto", paddingBottom: 4 }}>
        {steps.map((step, i) => {
          const isOutdated = step.status === "warning"
          const isDone = step.status === "done" || isOutdated
          const isReady = step.status === "ready"
          // Outdated stages render in amber (built on an older baseline) so they
          // stand out from cleanly-complete stages at a glance.
          const color = isOutdated ? C.warning : STAGE_COLORS[i % STAGE_COLORS.length]
          return (
            <div key={step.key} style={{ display: "flex", alignItems: "center", flexShrink: 0, justifyContent: isMobile ? "center" : undefined, minWidth: 0 }}>
              <Link href={`/app/projects/${project.id}/${step.href}`} style={{ textDecoration: "none", minWidth: 0 }} title={isOutdated ? "Built on an older validation baseline — regenerate" : undefined}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: isMobile ? 0 : 60 }}>
                  <div style={{ width: 28, height: 28, borderRadius: "50%", backgroundColor: isDone ? `${color}15` : isReady ? `${color}10` : "var(--muted)", border: `2px solid ${isDone ? color : isReady ? `${color}60` : "var(--border)"}`, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: isDone ? `0 0 8px ${color}30` : "none" }}>
                    {isOutdated ? <RefreshCcw style={{ width: 13, height: 13, color }} /> : isDone ? <CheckCircle2 style={{ width: 14, height: 14, color }} /> : <div style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: isReady ? color : "var(--border)" }} />}
                  </div>
                  <span style={{ fontSize: 9, fontWeight: isDone || isReady ? 600 : 400, color: isDone ? color : isReady ? C.text : C.muted, textAlign: "center", lineHeight: 1.2, maxWidth: 64 }}>{step.label}</span>
                </div>
              </Link>
              {!isMobile && i < steps.length - 1 && <div style={{ width: 16, height: 2, backgroundColor: isDone ? color : "var(--border)", marginTop: -18 }} />}
            </div>
          )
        })}
      </div>
    </div>

    {/* Upgrade Mode discovery card — visible on the Overview tab so existing-app
        founders find the v2 planner without having to spelunk the sidebar. */}
    <Link href={`/app/projects/${project.id}/upgrade`} style={{ textDecoration: "none" }}>
      <div style={{ ...card({ padding: 16, borderLeft: `3px solid ${ACCENT}`, cursor: "pointer", display: "flex", gap: 14, alignItems: "center" }) }}
        onMouseEnter={e => { e.currentTarget.style.borderColor = `${ACCENT}50`; e.currentTarget.style.borderLeftColor = ACCENT }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = ACCENT }}
      >
        <div style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: `${ACCENT}15`, border: `1px solid ${ACCENT}30`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <ArrowUpCircle style={{ width: 20, height: 20, color: ACCENT }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: C.text, margin: 0 }}>
            Already have v1 shipped? Plan v2 from your live app.
          </p>
          <p style={{ fontSize: 12, color: C.muted, margin: "3px 0 0 0", lineHeight: 1.5 }}>
            <Shield style={{ width: 11, height: 11, display: "inline", verticalAlign: "-1px", marginRight: 4, color: C.success }} />
            Connect GitHub + Vercel · read-only · zero secrets read · open-source scanner.
          </p>
        </div>
        <ArrowRight style={{ width: 16, height: 16, color: C.muted, flexShrink: 0 }} />
      </div>
    </Link>

    {/* KPI Row */}
    <div className="ov-grid-4" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14 }}>
      <KPICard label="Arch Modules" value={totalModules} icon={Layers} color={ACCENT} sub={formatDate(arch?.createdAt) ? `Updated ${formatDate(arch?.createdAt)}` : `${def.coreModules?.length ?? 0} core modules`} />
      <KPICard label="Features" value={totalFeatures} icon={FileText} color={C.info} sub={formatDate(specVersion?.createdAt) ? `Updated ${formatDate(specVersion?.createdAt)}` : `${Object.keys(moduleFeatureCounts).length} modules`} />
      <KPICard label="Build Duration" value={`${totalWeeks}w`} icon={Calendar} color={C.teal} sub={formatDate(phaseVersion?.createdAt) ? `Updated ${formatDate(phaseVersion?.createdAt)}` : `${totalPhases} phases · ${totalMilestones} milestones`} />
      <KPICard label="User Roles" value={userRoles} icon={Users} color={C.pink} sub={formatDate(promptPack?.createdAt) ? `Updated ${formatDate(promptPack?.createdAt)}` : `${totalPrompts} AI prompts`} />
    </div>

    {/* Vision */}
    <div style={{ ...card({ borderLeft: `4px solid ${ACCENT}` }) }}
      onMouseEnter={e => { e.currentTarget.style.boxShadow = `0 8px 30px -8px ${ACCENT}20` }}
      onMouseLeave={e => { e.currentTarget.style.boxShadow = "none" }}
    >
      <div style={{ position: "absolute", top: -30, right: -30, width: 120, height: 120, borderRadius: "50%", background: `radial-gradient(circle, ${ACCENT}12, transparent 70%)` }} />
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start", position: "relative" }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: ACCENT, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, boxShadow: `0 4px 12px ${ACCENT}30` }}>
          <Zap style={{ width: 18, height: 18, color: "#fff" }} />
        </div>
        <div>
          <p style={{ fontSize: 10, fontWeight: 700, color: ACCENT, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>Vision</p>
          <p style={{ fontSize: 16, fontWeight: 700, color: C.text, lineHeight: 1.5, marginBottom: 6 }}>{def.vision}</p>
          <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{def.valueProposition}</p>
        </div>
      </div>
    </div>

    {/* Charts */}
    {(moduleChartData.length > 0 || phaseChartData.length > 0) && (
      <div className="ov-grid-2" style={{ display: "grid", gridTemplateColumns: moduleChartData.length > 0 && phaseChartData.length > 0 ? "1fr 1fr" : "1fr", gap: 14 }}>
        {moduleChartData.length > 0 && (
          <PremiumCard glowColor={C.info}>
            <div style={{ marginBottom: 12 }}><div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Features per Module</div><div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{totalFeatures} features across {Object.keys(moduleFeatureCounts).length} modules</div></div>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={moduleChartData} barSize={24}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" {...AXIS_PROPS} angle={-15} textAnchor="end" height={45} />
                <YAxis {...AXIS_PROPS} allowDecimals={false} />
                <Tooltip {...TOOLTIP_STYLE} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>{moduleChartData.map((d: any, i: number) => <Cell key={i} fill={d.color} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </PremiumCard>
        )}
        {phaseChartData.length > 0 && (
          <PremiumCard glowColor={ACCENT}>
            <div style={{ marginBottom: 12 }}><div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Phase Timeline</div><div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{totalWeeks} weeks across {totalPhases} phases</div></div>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={phaseChartData} barSize={24}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" {...AXIS_PROPS} angle={-15} textAnchor="end" height={45} />
                <YAxis {...AXIS_PROPS} allowDecimals={false} />
                <Tooltip {...TOOLTIP_STYLE} formatter={(v: any) => [`${v} weeks`, "Duration"]} />
                <Bar dataKey="weeks" radius={[6, 6, 0, 0]}>{phaseChartData.map((d: any, i: number) => <Cell key={i} fill={d.color} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </PremiumCard>
        )}
      </div>
    )}

    {/* Mini Architecture Map */}
    {arch && arch.nodes?.length > 0 && (
      <PremiumCard title="System Architecture" color="#3b82f6" glowColor="#3b82f6">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center", padding: "8px 0" }}>
          {arch.nodes.slice(0, 8).map((node: any, i: number) => {
            const Icon = ARCH_ICONS[node.type] ?? Package
            const color = ARCH_COLORS[node.type] ?? "#6b7280"
            return (
              <div key={node.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: isMobile ? 70 : 80 }}>
                <div style={{
                  width: 40, height: 40, borderRadius: 10,
                  backgroundColor: `${color}15`, border: `1.5px solid ${color}35`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  boxShadow: `0 2px 8px ${color}15`,
                }}>
                  <Icon style={{ width: 16, height: 16, color }} />
                </div>
                <span style={{ fontSize: 10, fontWeight: 500, color: C.text, textAlign: "center", lineHeight: 1.2, maxWidth: 80, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{node.label}</span>
                <span style={{ fontSize: 9, color, fontWeight: 600, textTransform: "uppercase" }}>{node.type}</span>
              </div>
            )
          })}
        </div>
        {arch.edges?.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
            {arch.edges.slice(0, 6).map((e: any, i: number) => {
              const from = arch.nodes.find((n: any) => n.id === e.fromNodeId)
              const to = arch.nodes.find((n: any) => n.id === e.toNodeId)
              if (!from || !to) return null
              return (
                <span key={i} style={{ fontSize: 10, color: C.muted, display: "inline-flex", alignItems: "center", gap: 3, padding: "2px 8px", backgroundColor: "var(--bg)", borderRadius: 99, border: "1px solid var(--border)" }}>
                  {from.label} <ArrowRight style={{ width: 9, height: 9 }} /> {to.label}
                </span>
              )
            })}
            {arch.edges.length > 6 && (
              <Link href={`/app/projects/${project.id}/architecture`} style={{ fontSize: 10, color: ACCENT, fontWeight: 600, textDecoration: "none", padding: "2px 8px" }}>
                +{arch.edges.length - 6} more
              </Link>
            )}
          </div>
        )}
      </PremiumCard>
    )}

    {/* Modules + Roles */}
    <div className="ov-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
      {def.coreModules?.length > 0 && (
        <PremiumCard title="Core Modules" color={ACCENT} glowColor={ACCENT}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {def.coreModules.map((m: any, i: number) => (
              <div key={i} style={{ display: "flex", gap: 10, padding: "10px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                <div style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: `${ACCENT}15`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: ACCENT }}>{i + 1}</span>
                </div>
                <div><p style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{m.name}</p><p style={{ fontSize: 11, color: C.muted, marginTop: 1, lineHeight: 1.5 }}>{m.description}</p></div>
              </div>
            ))}
          </div>
        </PremiumCard>
      )}
      {userRoles > 0 && (
        <PremiumCard title="User Roles" color={C.info} glowColor={C.info}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {[...(def.userRoles ?? []), ...(def.adminRoles ?? [])].map((r: any, i: number) => (
              <div key={i} style={{ display: "flex", gap: 10, padding: "10px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                <div style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: `${C.info}15`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Users size={11} style={{ color: C.info }} /></div>
                <div><p style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{r.name}</p><p style={{ fontSize: 11, color: C.muted, marginTop: 1, lineHeight: 1.5 }}>{r.description}</p></div>
              </div>
            ))}
          </div>
        </PremiumCard>
      )}
    </div>

    {/* Metrics + Differentiators */}
    <div className="ov-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
      {def.successMetrics?.length > 0 && (
        <PremiumCard title="Success Metrics" color={C.success} glowColor={C.success}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {def.successMetrics.map((m: any, i: number) => (
              <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5, color: C.sub, lineHeight: 1.6 }}>
                <span style={{ color: C.success, flexShrink: 0, marginTop: 5, fontSize: 6 }}>●</span>
                <span><strong style={{ color: C.text }}>{typeof m === "string" ? m : m.metric}</strong>{m.target && <span style={{ color: C.muted }}> — {m.target}</span>}</span>
              </div>
            ))}
          </div>
        </PremiumCard>
      )}
      {def.differentiators?.length > 0 && (
        <PremiumCard title="Key Differentiators" color={C.teal} glowColor={C.teal}>
          {/* Differentiators are sentences, not tags — rows, not pills. */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {def.differentiators.map((d: string, i: number) => (
              <p key={i} style={{ padding: "8px 12px", backgroundColor: `${C.teal}0d`, borderLeft: `2px solid ${C.teal}`, borderRadius: 8, fontSize: 12.5, lineHeight: 1.5, color: C.text }}>{d}</p>
            ))}
          </div>
        </PremiumCard>
      )}
    </div>

    {/* Quick Links */}
    <div className="ov-grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
      {[
        { label: "Features", href: "features", icon: FileText, count: totalFeatures, color: C.info },
        { label: "Phases", href: "phases", icon: Flag, count: totalPhases, color: ACCENT },
        { label: "Prompts", href: "prompts", icon: Bot, count: totalPrompts, color: C.teal },
        { label: "Architecture", href: "architecture", icon: Layers, count: totalModules, color: "#3b82f6" },
        { label: "Tech Design", href: "technical-design", icon: Cpu, count: null, color: C.pink },
        { label: "Idea Validation", href: "idea-validation", icon: Target, count: null, color: C.success },
      ].map(item => (
        <Link key={item.label} href={`/app/projects/${project.id}/${item.href}`} style={{ textDecoration: "none" }}>
          <div style={{ ...card({ cursor: "pointer", padding: "14px 16px" }) }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = `${item.color}50`; e.currentTarget.style.transform = "translateY(-2px)" }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none" }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: `${item.color}15`, display: "flex", alignItems: "center", justifyContent: "center" }}><item.icon size={13} style={{ color: item.color }} /></div>
              <div style={{ flex: 1 }}><p style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{item.label}</p>{item.count != null && <p style={{ fontSize: 10, color: C.muted }}>{item.count} items</p>}</div>
              <ArrowRight size={12} style={{ color: C.muted }} />
            </div>
          </div>
        </Link>
      ))}
    </div>
  </div>
)}

{/* ═══════════════════════ ARCHITECTURE TAB ═══════════════════════ */}
{def && tab === "architecture" && arch && (
  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
    <div className="ov-grid-3" style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(3, 1fr)", gap: 10 }}>
      {arch.nodes.map((node: any) => {
        const Icon = ARCH_ICONS[node.type] ?? Package
        const color = ARCH_COLORS[node.type] ?? "#6b7280"
        return (
          <div key={node.id} style={{ ...card({ padding: "14px 16px" }) }}
            onMouseEnter={e => e.currentTarget.style.borderColor = `${color}40`}
            onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
          >
            <div style={{ display: "flex", gap: 10 }}>
              <div style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon style={{ width: 13, height: 13, color }} /></div>
              <div><p style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{node.label}</p><p style={{ fontSize: 10, color, fontWeight: 600 }}>{node.type}</p>{node.description && <p style={{ fontSize: 10, color: C.muted, marginTop: 2, lineHeight: 1.5 }}>{node.description}</p>}</div>
            </div>
          </div>
        )
      })}
    </div>
    {arch.edges?.length > 0 && (
      <PremiumCard title="Connections" color={C.info}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {arch.edges.map((e: any, i: number) => {
            const from = arch.nodes.find((n: any) => n.id === e.fromNodeId)
            const to = arch.nodes.find((n: any) => n.id === e.toNodeId)
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                <span style={{ color: C.text, fontWeight: 500 }}>{from?.label}</span>
                <ArrowRight style={{ width: 11, height: 11, color: C.muted }} />
                <span style={{ color: C.text, fontWeight: 500 }}>{to?.label}</span>
                {e.label && <span style={{ color: C.muted, fontSize: 11 }}>({e.label})</span>}
              </div>
            )
          })}
        </div>
      </PremiumCard>
    )}
  </div>
)}

{/* ═══════════════════════ FEATURES TAB ═══════════════════════ */}
{def && tab === "features" && specVersion && (
  <FeaturesList specs={specVersion.specs} isMobile={isMobile} />
)}

{/* ═══════════════════════ PHASES TAB ═══════════════════════ */}
{def && tab === "phases" && phaseVersion && (
  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
    {phaseVersion.phases.map((phase: any, idx: number) => {
      const pc = STAGE_COLORS[idx % STAGE_COLORS.length]
      return (
        <div key={phase.id} style={{ ...card({ borderLeft: `4px solid ${pc}` }) }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <div style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: `${pc}15`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: pc, flexShrink: 0 }}>{phase.phaseNumber}</div>
              <div><p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{phase.name}</p>{phase.description && <p style={{ fontSize: 11, color: C.muted }}>{phase.description}</p>}</div>
            </div>
            <span style={{ padding: "3px 10px", backgroundColor: `${pc}15`, color: pc, borderRadius: 99, fontSize: 11, fontWeight: 700 }}>~{phase.estimatedWeeks}w</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10 }}>
            {phase.milestones?.length > 0 && <div><p style={{ fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>Milestones</p>{phase.milestones.map((m: string, i: number) => <p key={i} style={{ fontSize: 11, color: C.sub, marginBottom: 2 }}>✓ {m}</p>)}</div>}
            {phase.definitionOfDone?.length > 0 && <div><p style={{ fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>Definition of Done</p>{phase.definitionOfDone.map((d: string, i: number) => <p key={i} style={{ fontSize: 11, color: C.sub, marginBottom: 2 }}>· {d}</p>)}</div>}
            {phase.risks?.length > 0 && <div style={{ gridColumn: "1 / -1" }}><p style={{ fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>Risks</p><div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{phase.risks.map((r: any, i: number) => <span key={i} style={{ padding: "2px 8px", backgroundColor: `${C.error}10`, borderRadius: 99, fontSize: 10, color: C.error }}>{typeof r === "string" ? r : r.risk}</span>)}</div></div>}
          </div>
        </div>
      )
    })}
    <div style={{ padding: "10px 14px", backgroundColor: `${ACCENT}08`, borderRadius: 8, display: "flex", gap: 8, alignItems: "center" }}>
      <Calendar style={{ width: 13, height: 13, color: ACCENT }} />
      <p style={{ fontSize: 12, color: ACCENT, fontWeight: 600 }}>Total: {totalWeeks} weeks</p>
    </div>
  </div>
)}

{/* ═══════════════════════ PROMPTS TAB ═══════════════════════ */}
{def && tab === "prompts" && promptPack && (
  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
    {(() => {
      const grouped: Record<string, any[]> = {}
      for (const item of promptPack.items) { if (!grouped[item.category]) grouped[item.category] = []; grouped[item.category].push(item) }
      return Object.entries(grouped).map(([cat, items]) => (
        <PremiumCard key={cat} title={cat} color={ACCENT}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {items.map((item: any) => (
              <div key={item.id} style={{ padding: "12px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                  <div style={{ flex: 1 }}><p style={{ fontSize: 12, fontWeight: 600, color: C.text, marginBottom: 4 }}>{item.label}</p><p style={{ fontSize: 11, color: C.muted, lineHeight: 1.65 }}>{item.content}</p></div>
                  <button onClick={() => copy(item.content, item.id)} style={{ padding: "4px 10px", flexShrink: 0, backgroundColor: copiedId === item.id ? `${C.success}15` : "var(--muted)", border: `1px solid ${copiedId === item.id ? C.success : "var(--border)"}`, borderRadius: 99, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                    {copiedId === item.id ? <><Check style={{ width: 10, height: 10, color: C.success }} /><span style={{ fontSize: 11, color: C.success }}>Copied</span></> : <><Copy style={{ width: 10, height: 10, color: C.muted }} /><span style={{ fontSize: 11, color: C.muted }}>Copy</span></>}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </PremiumCard>
      ))
    })()}
  </div>
)}

{/* ═══════════════════════ BLUEPRINT TREE TAB ═══════════════════════ */}
{def && tab === "blueprint" && (
  <div>
    <div style={{ marginBottom: 12 }}>
      <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Blueprint Hierarchy</p>
      <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.5 }}>Collapsible view of all modules, services, and features.</p>
    </div>
    <BlueprintTree projectName={project.name} projectId={project.id} arch={arch} specVersion={specVersion} />
  </div>
)}

      </div>
    </div>
  )
}
