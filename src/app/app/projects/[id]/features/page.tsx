"use client"

import { useState, useEffect } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import { useGenerateStage } from "@/hooks/use-generate-stage"
import { DepErrorBanner } from "@/components/shared/dep-error-banner"
import { UpgradeContextBadge } from "@/components/upgrade/upgrade-context-badge"
import {
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts"
import {
  List, Play, CheckSquare, ArrowRight, Tag as TagIcon, Users, Shield,
  Loader2, ChevronDown, Clock, CheckCircle2, XCircle, RefreshCw,
  Layers, Zap, Cpu, Eye, Terminal, AlertTriangle, Activity,
  BarChart3, Package, ChevronRight, Workflow, Plus, Pencil, Trash2,
} from "lucide-react"
import { GenerationProgress } from "@/components/generation/generation-progress"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"
import { ShiningText } from "@/components/ui/shining-text"
import { confirmAction, alertDialog } from "@/components/shared/confirm-dialog"
import { FeatureModal, type FeatureFormData } from "./feature-modal"
import { LIVE_STATUSES } from "@/lib/blueprint/current"

// ── Design Tokens (CSS-var safe for dark mode) ──────────────────────────────
const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", pink: "#ec4899", teal: "#14b8a6",
}

const MODULE_COLORS = [
  "#FF7A00", "#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4", "#84cc16",
  "#f97316", "#14b8a6", "#6366f1", "#ef4444",
]

const TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12, color: "var(--fg)" },
  labelStyle: { color: "var(--fg)", fontWeight: 600, marginBottom: 4 },
  cursor: { stroke: ACCENT, strokeWidth: 1, strokeDasharray: "4 4" },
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

// ── Premium Visual Components ───────────────────────────────────────────────

function PremiumCard({ title, children, color, glowColor }: {
  title?: string; children: React.ReactNode; color?: string; glowColor?: string
}) {
  return (
    <div
      style={{ ...card(), ...(glowColor ? { boxShadow: `0 0 30px -10px ${glowColor}20` } : {}) }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = (color || ACCENT) + "50"; e.currentTarget.style.transform = "translateY(-1px)" }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none" }}
    >
      {glowColor && <div style={{ position: "absolute", top: -30, right: -30, width: 100, height: 100, borderRadius: "50%", background: `radial-gradient(circle, ${glowColor}15, transparent 70%)`, pointerEvents: "none" }} />}
      {title && <p style={{ fontSize: 10, fontWeight: 700, color: color || C.muted, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 14, position: "relative" }}>{title}</p>}
      <div style={{ position: "relative" }}>{children}</div>
    </div>
  )
}

function KPICard({ label, value, icon: Icon, color, sub }: {
  label: string; value: string | number; icon: React.ElementType; color: string; sub?: string
}) {
  const str = String(value)
  const isShort = str.length <= 12
  return (
    <div
      style={{ ...card(), cursor: "default" }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}50`; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${color}30` }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
    >
      <div style={{ position: "absolute", top: -24, right: -24, width: 90, height: 90, borderRadius: "50%", background: `radial-gradient(circle, ${color}15, transparent 70%)` }} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
        <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon size={14} style={{ color }} />
        </div>
      </div>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4, position: "relative" }}>{label}</div>
      <div style={{ fontSize: isShort ? 22 : 13, fontWeight: isShort ? 800 : 600, color: C.text, letterSpacing: isShort ? "-0.03em" : "0", lineHeight: isShort ? 1.1 : 1.5, position: "relative" }}>{value}</div>
      {sub && <div style={{ fontSize: 10, color: C.muted, marginTop: 4, position: "relative", opacity: 0.7 }}>{sub}</div>}
    </div>
  )
}

function ScoreRing({ score, size = 72, color = ACCENT, label }: {
  score: number; size?: number; color?: string; label?: string
}) {
  const s = Math.max(0, Math.min(100, score))
  const r = (size - 10) / 2
  const circ = 2 * Math.PI * r
  const dash = (s / 100) * circ
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth="8" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="8"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 6px ${color}60)` }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: size < 60 ? 12 : size < 80 ? 16 : 22, fontWeight: 800, color: C.text }}>{s}</span>
        {label && <span style={{ fontSize: 9, color: C.muted, textAlign: "center", marginTop: 1 }}>{label}</span>}
      </div>
    </div>
  )
}

function Bullet({ items, color = ACCENT }: { items: string[]; color?: string }) {
  if (!items?.length) return null
  return (
    <ul style={{ display: "flex", flexDirection: "column", gap: 8, listStyle: "none", margin: 0, padding: 0 }}>
      {items.map((item, i) => (
        <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5, color: C.sub, lineHeight: 1.6 }}>
          <span style={{ color, flexShrink: 0, marginTop: 5, fontSize: 6 }}>●</span>{typeof item === "string" ? item : JSON.stringify(item)}
        </li>
      ))}
    </ul>
  )
}

/* ── Workflow Step Arrow Pipeline ─────────────────────────────────────────── */
function parseWorkflowSteps(text: string): string[] {
  if (!text) return []
  // First try splitting on newlines
  const byNewline = text.split(/\n/).map(l => l.replace(/^\s*\d+[\.\)]\s*/, "").trim()).filter(Boolean)
  if (byNewline.length > 1) return byNewline
  // If single line, split on inline numbered patterns like "1. ... 2. ... 3. ..."
  const byInline = text.split(/(?:^|\s)(?=\d+[\.\)]\s)/).map(l => l.replace(/^\s*\d+[\.\)]\s*/, "").trim()).filter(Boolean)
  if (byInline.length > 1) return byInline
  return byNewline
}

function StepArrow() {
  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center",
      padding: "4px 0", flexShrink: 0,
    }}>
      <div style={{ width: 2, height: 18, background: `linear-gradient(to bottom, ${ACCENT}60, ${ACCENT})` }} />
      <svg width="16" height="10" viewBox="0 0 16 10" fill="none">
        <path d="M1 1L8 8L15 1" stroke={ACCENT} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

function WorkflowPipeline({ text }: { text: string }) {
  const steps = parseWorkflowSteps(text)
  if (steps.length === 0) return <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.75, whiteSpace: "pre-wrap" }}>{text}</p>

  // If only 1 step or can't parse, fall back to text
  if (steps.length === 1) return <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.75, whiteSpace: "pre-wrap" }}>{text}</p>

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 0 }}>
      {steps.map((step, i) => {
        const stepColor = MODULE_COLORS[i % MODULE_COLORS.length]
        return (
          <div key={i}>
            <div
              style={{
                display: "flex", alignItems: "center", gap: 14,
                padding: "14px 18px",
                backgroundColor: `${stepColor}08`,
                border: `1px solid ${stepColor}20`,
                borderRadius: 12,
                transition: "all 0.2s ease",
                position: "relative",
                overflow: "hidden",
              }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = `${stepColor}50`; e.currentTarget.style.transform = "translateX(4px)"; e.currentTarget.style.boxShadow = `0 4px 16px -4px ${stepColor}20` }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = `${stepColor}20`; e.currentTarget.style.transform = "none"; e.currentTarget.style.boxShadow = "none" }}
            >
              {/* Glow */}
              <div style={{ position: "absolute", top: -20, right: -20, width: 60, height: 60, borderRadius: "50%", background: `radial-gradient(circle, ${stepColor}10, transparent 70%)`, pointerEvents: "none" }} />
              {/* Step number */}
              <div style={{
                width: 32, height: 32, borderRadius: 9,
                background: `linear-gradient(135deg, ${stepColor}, ${stepColor}cc)`,
                display: "flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0, boxShadow: `0 2px 8px ${stepColor}30`,
              }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: "#fff" }}>{i + 1}</span>
              </div>
              {/* Step text */}
              <p style={{ fontSize: 13, color: C.text, lineHeight: 1.6, flex: 1, fontWeight: 500, position: "relative" }}>{step}</p>
            </div>
            {/* Arrow between steps */}
            {i < steps.length - 1 && <StepArrow />}
          </div>
        )
      })}
    </div>
  )
}

function ModuleTag({ module, color }: { module: string; color: string }) {
  return (
    <span style={{
      display: "inline-block", padding: "3px 10px", backgroundColor: `${color}15`,
      border: `1px solid ${color}30`, borderRadius: 99, fontSize: 10, color, fontWeight: 700,
    }}>{module}</span>
  )
}

function ActorTag({ actor }: { actor: string }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 10px",
      backgroundColor: "var(--muted)", borderRadius: 99, fontSize: 10, fontWeight: 600, color: C.muted,
    }}>
      <Users size={9} />{actor}
    </span>
  )
}

// ── Detail Section Config ───────────────────────────────────────────────────
const DETAIL_SECTIONS = [
  { key: "workflow",         label: "How it Works",      icon: Workflow,        color: ACCENT,   type: "text" as const },
  { key: "inputs",           label: "Inputs",            icon: ArrowRight,      color: C.info },
  { key: "outputs",          label: "Outputs",           icon: ArrowRight,      color: C.success },
  { key: "validations",      label: "Validations",       icon: CheckSquare,     color: C.warning },
  { key: "rules",            label: "Business Rules",    icon: Shield,          color: "#f97316" },
  { key: "states",           label: "State Machine",     icon: Activity,        color: C.teal },
  { key: "edgeCases",        label: "Edge Cases",        icon: AlertTriangle,   color: C.error },
  { key: "permissions",      label: "Permissions",       icon: Users,           color: C.info },
  { key: "adminControls",    label: "Admin Controls",    icon: Cpu,             color: C.pink },
  { key: "analyticsEvents",  label: "Analytics Events",  icon: BarChart3,       color: "#84cc16" },
]

// The version shown when the user has not picked one: the same "current"
// version the API appends manual features to (newest finished version that
// has specs, see CURRENT.features), so a feature you add is on screen.
function defaultVersion(versions: any[]): any | null {
  return versions.find((v: any) => LIVE_STATUSES.includes(v.status) && (v.specs?.length ?? 0) > 0)
    ?? versions.find((v: any) => v.status === "active")
    ?? versions[0]
    ?? null
}

// ── Main Page ───────────────────────────────────────────────────────────────
export default function FeaturesPage() {
  const params = useParams()
  const projectId = params?.id as string

  const { data: versions = [], mutate: mutateVersions } = useProjectApi(projectId, "features")
  // Keep only the id and read the version out of `versions` on every render.
  // Holding a copy of the version object meant a deleted feature stayed on
  // screen whenever a refresh did not also call setSelected, and a second
  // delete then failed with "not found".
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected: any =
    versions.find((v: any) => v.id === selectedId) ?? defaultVersion(versions)
  const setSelected = (v: any) => setSelectedId(v?.id ?? null)
  const [generating, setGenerating] = useState(false)
  const [showProgress, setShowProgress] = useState(false)

  // Auto-refresh on Nova background task completion (no manual refresh).
  useNovaTaskEvents(projectId, ["features.regenerate"], {
    onComplete: () => { void mutateVersions() },
    onFailed:   () => { void mutateVersions() },
  })
  const [activeModule, setActiveModule] = useState<string>("all")
  const [expandedSpec, setExpandedSpec] = useState<string | null>(null)
  const [versionsDropdown, setVersionsDropdown] = useState(false)

  // Manual feature management state
  const [modalOpen, setModalOpen] = useState(false)
  const [editingSpec, setEditingSpec] = useState<FeatureFormData | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const handleEdit = (spec: any) => {
    const toText = (val: any) => {
      if (!val) return ""
      if (Array.isArray(val)) return val.map(String).join("\n")
      return String(val)
    }
    setEditingSpec({
      id: spec.id,
      title: spec.title || "",
      module: spec.module || "Core",
      actor: spec.actor || "User",
      purpose: spec.purpose || "",
      workflow: spec.workflow || "",
      rules: toText(spec.rules),
      validations: toText(spec.validations),
      inputs: toText(spec.inputs),
      outputs: toText(spec.outputs),
      edgeCases: toText(spec.edgeCases),
      permissions: toText(spec.permissions),
      analyticsEvents: toText(spec.analyticsEvents),
    })
    setModalOpen(true)
  }

  const handleSave = async (data: FeatureFormData) => {
    setIsSaving(true)
    try {
      const isEdit = !!data.id
      const method = isEdit ? "PATCH" : "POST"
      const payload = isEdit
        ? { ...data }
        : { ...data, action: "create" }

      const res = await fetch(`/api/projects/${projectId}/features`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "Failed to save feature specification")
      }

      const json = await res.json().catch(() => ({}))
      setModalOpen(false)
      setEditingSpec(null)
      // A new feature is appended to the current version, which may not be
      // the one on screen — show the version it landed in.
      const landedIn = json?.spec?.featureSpecVersionId
      if (landedIn) setSelectedId(landedIn)
      await mutateVersions()
    } catch (err: any) {
      await alertDialog({
        title: "Could Not Save Feature",
        description: err.message || "Failed to save feature specification.",
      })
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (spec: any) => {
    const { confirmed } = await confirmAction({
      title: "Delete Feature Specification?",
      description: `Are you sure you want to remove "${spec.title}" from your product specifications?`,
      confirmLabel: "Delete Feature",
      tone: "danger",
    })
    if (!confirmed) return

    try {
      const res = await fetch(`/api/projects/${projectId}/features?specId=${spec.id}`, {
        method: "DELETE",
      })
      // 404 means it is already gone (an earlier delete went through), which
      // is what the user wanted — refresh instead of reporting an error.
      if (!res.ok && res.status !== 404) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "Failed to delete feature")
      }
      setExpandedSpec(null)
      await mutateVersions(
        (current: any[] | undefined) => current?.map((v: any) => ({
          ...v,
          specs: (v.specs ?? []).filter((s: any) => s.id !== spec.id),
        })),
        { revalidate: true },
      )
    } catch (err: any) {
      await alertDialog({
        title: "Could Not Delete Feature",
        description: err.message || "Failed to delete feature specification.",
      })
    }
  }

  // Poll drafts
  useEffect(() => {
    const drafts = versions.filter((v: any) => v.status === "draft")
    if (!drafts.length) return
    const t = setInterval(() => mutateVersions(), 4000)
    return () => clearInterval(t)
  }, [versions, mutateVersions])

  const { generate, isGenerating, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint:  "features",
    onSuccess: async () => {
      setShowProgress(true)
      const fresh = await mutateVersions()
      if (fresh?.length) setSelected(fresh[0])
    },
  })
  useEffect(() => { setGenerating(isGenerating) }, [isGenerating])

  const selectVersion = (v: any) => {
    setSelected(v)
    setExpandedSpec(null)
    setActiveModule("all")
  }

  // ── Derived data ────────────────────────────────────────────────────────
  const specs: any[] = selected?.specs ?? []
  const modules: string[] = [...new Set<string>(specs.map((s: any) => s.module).filter(Boolean))]
  const moduleColor = (mod: string) => MODULE_COLORS[modules.indexOf(mod) % MODULE_COLORS.length]

  const visibleSpecs = activeModule === "all"
    ? specs
    : specs.filter((s: any) => s.module === activeModule)

  // Stats
  const totalSpecs = specs.length
  const totalModules = modules.length
  const specsWithWorkflow = specs.filter((s: any) => s.workflow).length
  const coveragePct = totalSpecs > 0 ? Math.round((specsWithWorkflow / totalSpecs) * 100) : 0

  // Chart data: specs per module
  const moduleChartData = modules.map(mod => ({
    name: mod.length > 14 ? mod.slice(0, 14) + "..." : mod,
    count: specs.filter((s: any) => s.module === mod).length,
    color: moduleColor(mod),
  }))

  // Section richness: how many detail fields each spec has
  const sectionKeys = ["inputs", "outputs", "validations", "rules", "states", "edgeCases", "adminControls", "analyticsEvents", "permissions"]
  const avgSections = totalSpecs > 0
    ? (specs.reduce((sum: number, s: any) => sum + sectionKeys.filter(k => s[k] && (Array.isArray(s[k]) ? s[k].length > 0 : true)).length, 0) / totalSpecs).toFixed(1)
    : "0"

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`
        @media (max-width: 768px) {
          .f-grid-4 { grid-template-columns: 1fr 1fr !important; }
          .f-grid-2 { grid-template-columns: 1fr !important; }
          .f-tabs { gap: 2px !important; padding: 0 12px !important; }
          .f-content { padding: 16px 14px !important; }
        }
      `}</style>

      <PageHeader title="Feature Specs" description="Detailed specification for every feature — workflows, rules, validations, and edge cases.">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {versions.length > 0 && (
            <div style={{ position: "relative" }}>
              <button onClick={() => setVersionsDropdown(o => !o)} style={{
                display: "flex", alignItems: "center", gap: 6, padding: "7px 14px",
                borderRadius: 10, border: "1px solid var(--border)", backgroundColor: "var(--card)",
                fontSize: 12, fontWeight: 600, color: C.text, cursor: "pointer",
              }}>
                <Clock style={{ width: 12, height: 12, color: C.muted }} />
                {selected ? `Version ${versions.length - versions.findIndex((v: any) => v.id === selected.id)}` : "Select Version"}
                <ChevronDown style={{ width: 12, height: 12, color: C.muted }} />
              </button>
              {versionsDropdown && (
                <>
                  <div style={{ position: "fixed", inset: 0, zIndex: 49 }} onClick={() => setVersionsDropdown(false)} />
                  <div style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 50, width: 240, backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "0 20px 60px -15px rgba(0,0,0,0.5)", overflow: "hidden" }}>
                    <div style={{ padding: "10px 14px 6px" }}>
                      <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: C.muted, textTransform: "uppercase" }}>Versions</p>
                    </div>
                    <div style={{ maxHeight: 260, overflowY: "auto" }}>
                      {versions.map((v: any, idx: number) => (
                        <button key={v.id} onClick={() => { selectVersion(v); setVersionsDropdown(false) }} style={{
                          width: "100%", textAlign: "left", padding: "10px 14px", border: "none",
                          borderTop: idx > 0 ? "1px solid var(--border)" : "none",
                          backgroundColor: selected?.id === v.id ? `${ACCENT}10` : "transparent",
                          cursor: "pointer", color: C.text,
                        }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 3 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: selected?.id === v.id ? ACCENT : C.text }}>Version #{versions.length - idx}</span>
                            {v.status === "active" && <CheckCircle2 style={{ width: 12, height: 12, color: C.success }} />}
                            {v.status === "draft" && <Loader2 style={{ width: 12, height: 12, color: ACCENT }} className="animate-spin" />}
                            {v.status === "failed" && <XCircle style={{ width: 12, height: 12, color: C.error }} />}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 4, color: C.muted }}>
                            <Clock style={{ width: 10, height: 10 }} />
                            <span style={{ fontSize: 11 }}>{new Date(v.createdAt).toLocaleDateString()}</span>
                            <span style={{ marginLeft: "auto", fontSize: 10, color: C.muted }}>{v.specs?.length ?? 0} specs</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
          <UpgradeContextBadge projectId={projectId} />
          <button
            type="button"
            onClick={() => {
              setEditingSpec(null)
              setModalOpen(true)
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 14px",
              borderRadius: 10,
              border: "1px solid var(--border)",
              backgroundColor: "var(--card)",
              color: C.text,
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
            onMouseEnter={e => {
              e.currentTarget.style.borderColor = ACCENT
              e.currentTarget.style.color = ACCENT
            }}
            onMouseLeave={e => {
              e.currentTarget.style.borderColor = "var(--border)"
              e.currentTarget.style.color = C.text
            }}
          >
            <Plus style={{ width: 13, height: 13 }} />
            Add Feature
          </button>
          <PrimaryButton onClick={generate} loading={generating} loadingText="Generating...">
            <Play style={{ width: 13, height: 13 }} />Generate Specs
          </PrimaryButton>
        </div>
      </PageHeader>

      <div style={{ padding: "12px 24px 0 24px" }}>
        <DepErrorBanner error={genError} onClearError={clearGenError} onRetry={generate} />
      </div>

      {/* ── Content ─────────────────────────────────────────────── */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

        {!selected ? (
          <EmptyState
            icon={List}
            title="No feature specs yet"
            description="Generate feature specs with AI or add your baseline features manually to steer your architecture and roadmap."
            action={
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => {
                    setEditingSpec(null)
                    setModalOpen(true)
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "8px 16px",
                    borderRadius: 8,
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--card)",
                    color: C.text,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <Plus style={{ width: 14, height: 14 }} />
                  Add Feature
                </button>
                <PrimaryButton onClick={generate}>
                  <Play style={{ width: 13, height: 13 }} />
                  Generate with AI
                </PrimaryButton>
              </div>
            }
          />
        ) : showProgress && specs.length === 0 ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 40 }}>
            <div style={{ maxWidth: 480, width: "100%" }}>
              <GenerationProgress active={true} versionStatus={selected.status} moduleName="features" onComplete={() => { setShowProgress(false); mutateVersions() }} />
            </div>
          </div>
        ) : selected.status === "failed" ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 40 }}>
            <div style={{ width: 56, height: 56, borderRadius: "50%", backgroundColor: `${C.error}15`, border: `2px solid ${C.error}30`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <XCircle style={{ width: 24, height: 24, color: C.error }} />
            </div>
            <p style={{ fontSize: 15, fontWeight: 700, color: C.text }}>Generation failed</p>
            <p style={{ fontSize: 12, color: C.muted }}>Something went wrong during feature spec generation. Try again.</p>
            <PrimaryButton onClick={generate}><RefreshCw style={{ width: 13, height: 13 }} />Retry</PrimaryButton>
          </div>
        ) : (
          <>
            {/* Module Tab Bar */}
            <div className="f-tabs" style={{ display: "flex", borderBottom: "1px solid var(--border)", padding: "0 16px", gap: 2, backgroundColor: "var(--card)", overflowX: "auto", flexShrink: 0 }}>
              <button onClick={() => { setActiveModule("all"); setExpandedSpec(null) }} style={{
                display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
                padding: "11px 14px", fontSize: 11.5, border: "none",
                background: "none", cursor: "pointer", fontWeight: activeModule === "all" ? 700 : 400,
                color: activeModule === "all" ? ACCENT : C.muted,
                borderBottom: `2px solid ${activeModule === "all" ? ACCENT : "transparent"}`,
                marginBottom: -1,
              }}>
                <Package style={{ width: 13, height: 13 }} />All ({totalSpecs})
              </button>
              {modules.map(mod => {
                const color = moduleColor(mod)
                const count = specs.filter((s: any) => s.module === mod).length
                return (
                  <button key={mod} onClick={() => { setActiveModule(mod); setExpandedSpec(null) }} style={{
                    display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
                    padding: "11px 14px", fontSize: 11.5, border: "none",
                    background: "none", cursor: "pointer", fontWeight: activeModule === mod ? 700 : 400,
                    color: activeModule === mod ? color : C.muted,
                    borderBottom: `2px solid ${activeModule === mod ? color : "transparent"}`,
                    marginBottom: -1,
                  }}>
                    <Layers style={{ width: 13, height: 13 }} />{mod} ({count})
                  </button>
                )
              })}
            </div>

            {/* Scrollable Content */}
            <div className="f-content" style={{ flex: 1, overflowY: "auto", padding: "20px 20px 40px", backgroundColor: "var(--bg)" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

                {/* ── KPI Row ── */}
                {activeModule === "all" && (
                  <>
                    <div className="f-grid-4" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14 }}>
                      <KPICard label="Total Features" value={totalSpecs} icon={List} color={ACCENT} sub={`across ${totalModules} modules`} />
                      <KPICard label="Modules" value={totalModules} icon={Layers} color={C.info} sub="functional areas" />
                      <KPICard label="Avg Detail Depth" value={`${avgSections}/9`} icon={BarChart3} color={C.teal} sub="sections per feature" />
                      <KPICard label="Workflow Coverage" value={`${coveragePct}%`} icon={Workflow} color={C.success} sub={`${specsWithWorkflow} of ${totalSpecs} have workflows`} />
                    </div>

                    {/* ── Module Distribution Chart ── */}
                    {moduleChartData.length > 1 && (
                      <PremiumCard glowColor={ACCENT}>
                        <div style={{ marginBottom: 16 }}>
                          <div style={{ fontSize: 14, fontWeight: 700, color: C.text, letterSpacing: "-0.01em" }}>Features per Module</div>
                          <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>Distribution of specifications across functional areas</div>
                        </div>
                        <ResponsiveContainer width="100%" height={200}>
                          <BarChart data={moduleChartData} barSize={32}>
                            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                            <XAxis dataKey="name" {...AXIS_PROPS} />
                            <YAxis {...AXIS_PROPS} allowDecimals={false} />
                            <Tooltip {...TOOLTIP_STYLE} />
                            <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                              {moduleChartData.map((d, i) => (
                                <Cell key={i} fill={d.color} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </PremiumCard>
                    )}
                  </>
                )}

                {/* ── Module Summary Card (when a specific module is selected) ── */}
                {activeModule !== "all" && (() => {
                  const color = moduleColor(activeModule)
                  const modSpecs = specs.filter((s: any) => s.module === activeModule)
                  const modActors = [...new Set(modSpecs.map((s: any) => s.actor).filter(Boolean))]
                  const modWorkflows = modSpecs.filter((s: any) => s.workflow).length
                  return (
                    <div style={{ ...card({ borderLeft: `4px solid ${color}` }) }}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}50`; e.currentTarget.style.borderLeftColor = color; e.currentTarget.style.boxShadow = `0 8px 30px -8px ${color}25` }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = color; e.currentTarget.style.boxShadow = "none" }}
                    >
                      <div style={{ position: "absolute", top: -30, right: -30, width: 120, height: 120, borderRadius: "50%", background: `radial-gradient(circle, ${color}12, transparent 70%)` }} />
                      <div style={{ display: "flex", alignItems: "center", gap: 20, position: "relative" }}>
                        <ScoreRing score={Math.round((modWorkflows / modSpecs.length) * 100)} size={72} color={color} label="coverage" />
                        <div style={{ flex: 1 }}>
                          <p style={{ fontSize: 10, fontWeight: 700, color, textTransform: "uppercase", letterSpacing: "0.08em" }}>{activeModule}</p>
                          <p style={{ fontSize: 20, fontWeight: 800, color: C.text, marginTop: 2 }}>{modSpecs.length} Features</p>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                            {modActors.map(a => <ActorTag key={a} actor={a} />)}
                          </div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
                          <div style={{ fontSize: 11, color: C.muted }}>{modWorkflows}/{modSpecs.length} workflows</div>
                          <div style={{ width: 120, height: 6, backgroundColor: "var(--border)", borderRadius: 99, overflow: "hidden" }}>
                            <div style={{ height: "100%", width: `${(modWorkflows / modSpecs.length) * 100}%`, borderRadius: 99, background: `linear-gradient(90deg, ${color}, ${color}cc)`, boxShadow: `0 0 10px ${color}40`, transition: "width 0.8s ease" }} />
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })()}

                {/* ── Feature Cards ── */}
                {visibleSpecs.map((spec: any) => {
                  const isExpanded = expandedSpec === spec.id
                  const color = spec.module ? moduleColor(spec.module) : ACCENT
                  const detailSections = sectionKeys.filter(k => spec[k] && (Array.isArray(spec[k]) ? spec[k].length > 0 : true))

                  return (
                    <div key={spec.id}>
                      {/* Feature Header Card */}
                      <div
                        style={{
                          ...card({
                            cursor: "pointer",
                            borderLeft: `4px solid ${color}`,
                            ...(isExpanded ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottom: "none" } : {}),
                          }),
                        }}
                        onClick={() => setExpandedSpec(isExpanded ? null : spec.id)}
                        onMouseEnter={e => { if (!isExpanded) { e.currentTarget.style.borderColor = `${color}50`; e.currentTarget.style.borderLeftColor = color; e.currentTarget.style.boxShadow = `0 4px 16px -4px ${color}20` } }}
                        onMouseLeave={e => { if (!isExpanded) { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = color; e.currentTarget.style.boxShadow = "none" } }}
                      >
                        <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${color}10, transparent 70%)` }} />
                        <div style={{ display: "flex", alignItems: "flex-start", gap: 14, position: "relative" }}>
                          <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: `${color}15`, border: `1px solid ${color}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <Zap size={16} style={{ color }} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                              <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text, letterSpacing: "-0.01em" }}>{spec.title}</h3>
                            </div>
                            {spec.purpose && (
                              <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.6, marginBottom: 8 }}>{spec.purpose}</p>
                            )}
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {spec.module && <ModuleTag module={spec.module} color={color} />}
                              {spec.actor && <ActorTag actor={spec.actor} />}
                              {detailSections.length > 0 && (
                                <span style={{ fontSize: 10, fontWeight: 600, padding: "3px 10px", borderRadius: 99, backgroundColor: "var(--muted)", color: C.muted }}>
                                  {detailSections.length} sections
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                            <button
                              type="button"
                              title="Edit feature"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleEdit(spec)
                              }}
                              style={{
                                padding: "6px 8px",
                                borderRadius: 8,
                                border: "1px solid var(--border)",
                                backgroundColor: "var(--bg)",
                                color: C.muted,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                transition: "all 0.15s ease",
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.borderColor = ACCENT
                                e.currentTarget.style.color = ACCENT
                                e.currentTarget.style.backgroundColor = `${ACCENT}12`
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.borderColor = "var(--border)"
                                e.currentTarget.style.color = C.muted
                                e.currentTarget.style.backgroundColor = "var(--bg)"
                              }}
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              title="Delete feature"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleDelete(spec)
                              }}
                              style={{
                                padding: "6px 8px",
                                borderRadius: 8,
                                border: "1px solid var(--border)",
                                backgroundColor: "var(--bg)",
                                color: C.muted,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                transition: "all 0.15s ease",
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.borderColor = C.error
                                e.currentTarget.style.color = C.error
                                e.currentTarget.style.backgroundColor = `${C.error}12`
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.borderColor = "var(--border)"
                                e.currentTarget.style.color = C.muted
                                e.currentTarget.style.backgroundColor = "var(--bg)"
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                            <ChevronRight style={{
                              width: 16, height: 16, color: C.muted, flexShrink: 0, marginLeft: 2,
                              transition: "transform 0.2s",
                              transform: isExpanded ? "rotate(90deg)" : "none",
                            }} />
                          </div>
                        </div>
                      </div>

                      {/* Expanded Detail */}
                      {isExpanded && (
                        <div style={{
                          backgroundColor: "var(--card)", border: "1px solid var(--border)", borderTop: "none",
                          borderBottomLeftRadius: 14, borderBottomRightRadius: 14,
                          borderLeft: `4px solid ${color}`,
                          padding: "0 22px 22px",
                        }}>
                          {/* Detail Sections Grid */}
                          <div className="f-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, paddingTop: 4 }}>
                            {DETAIL_SECTIONS.map(({ key, label, icon: Icon, color: sColor, type }) => {
                              const val = spec[key]
                              if (!val || (Array.isArray(val) && val.length === 0)) return null

                              if (type === "text") {
                                return (
                                  <div key={key} style={{ gridColumn: "1 / -1", padding: "18px 20px", backgroundColor: "var(--bg)", borderRadius: 12, border: "1px solid var(--border)" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                                      <div style={{ width: 28, height: 28, borderRadius: 7, background: `linear-gradient(135deg, ${sColor}, ${sColor}cc)`, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 2px 8px ${sColor}30` }}>
                                        <Icon size={12} style={{ color: "#fff" }} />
                                      </div>
                                      <p style={{ fontSize: 11, fontWeight: 700, color: sColor, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</p>
                                      {parseWorkflowSteps(val).length > 1 && (
                                        <span style={{ fontSize: 9, fontWeight: 700, color: sColor, backgroundColor: `${sColor}15`, padding: "2px 8px", borderRadius: 99, marginLeft: "auto" }}>
                                          {parseWorkflowSteps(val).length} steps
                                        </span>
                                      )}
                                    </div>
                                    <WorkflowPipeline text={val} />
                                  </div>
                                )
                              }

                              const items = Array.isArray(val) ? val.map((v: any) => typeof v === "string" ? v : JSON.stringify(v)) : [String(val)]
                              return (
                                <div key={key} style={{ padding: "16px 18px", backgroundColor: "var(--bg)", borderRadius: 12, border: "1px solid var(--border)", transition: "border-color 0.15s" }}
                                  onMouseEnter={e => e.currentTarget.style.borderColor = `${sColor}40`}
                                  onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                                    <div style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: `${sColor}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                                      <Icon size={11} style={{ color: sColor }} />
                                    </div>
                                    <p style={{ fontSize: 10, fontWeight: 700, color: sColor, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</p>
                                    <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: sColor, backgroundColor: `${sColor}15`, padding: "1px 6px", borderRadius: 99 }}>{items.length}</span>
                                  </div>
                                  <Bullet items={items} color={sColor} />
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}

                {visibleSpecs.length === 0 && (
                  <div style={{ padding: 60, textAlign: "center" }}>
                    <p style={{ fontSize: 13, color: C.muted }}>No features in this module</p>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <FeatureModal
        open={modalOpen}
        onClose={() => {
          if (!isSaving) {
            setModalOpen(false)
            setEditingSpec(null)
          }
        }}
        onSave={handleSave}
        initialData={editingSpec}
        existingModules={modules.length > 0 ? modules : ["Core", "Auth", "Billing"]}
        isSaving={isSaving}
        projectId={projectId}
      />
    </div>
  )
}
