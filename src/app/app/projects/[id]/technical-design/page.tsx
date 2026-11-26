"use client"

import { useState, useEffect } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useGenerateStage } from "@/hooks/use-generate-stage"
import { DepErrorBanner } from "@/components/shared/dep-error-banner"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  Code2, Play, Database, Server, Globe, Cpu, Lock, Unlock,
  ArrowRight, GitBranch, Layers, Box, Zap, Shield,
  Activity, ChevronRight, RefreshCw, XCircle, Gauge, ShieldCheck,
} from "lucide-react"
import {
  RATE_LIMIT_RULES, rateLimitsFor, DEBOUNCE_RULES, THROTTLE_RULES, SHARED_HELPER_RULE,
} from "@/lib/blueprint/engineering-baseline"
import { NO_LOGIN_NOTE, SECURITY_BASELINE_INTRO, detectHasLogin, securityAreasFor } from "@/lib/blueprint/security-baseline"
import { GenerationProgress } from "@/components/generation/generation-progress"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"
import { VersionDropdown } from "@/components/shared/version-dropdown"

// ── Design Tokens ───────────────────────────────────────────────────────────
const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", pink: "#ec4899", teal: "#14b8a6",
}

const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14,
  padding: "20px 22px", position: "relative", overflow: "hidden",
  transition: "all 0.2s ease", ...extra,
})

const METHOD_COLORS: Record<string, { color: string; bg: string }> = {
  GET:    { color: "#22c55e", bg: "#22c55e15" },
  POST:   { color: "#FF7A00", bg: "#FF7A0015" },
  PUT:    { color: "#f59e0b", bg: "#f59e0b15" },
  PATCH:  { color: "#8b5cf6", bg: "#8b5cf615" },
  DELETE: { color: "#ef4444", bg: "#ef444415" },
}

const FIELD_TYPE_COLORS: Record<string, string> = {
  String: "#3b82f6", Int: "#22c55e", Boolean: "#f59e0b", DateTime: "#8b5cf6",
  Float: "#14b8a6", Json: "#ec4899", Enum: "#f97316",
}

type Tab = "overview" | "datamodels" | "services" | "api" | "jobs" | "security"

// ── Premium Components ──────────────────────────────────────────────────────

function KPICard({ label, value, icon: Icon, color, sub }: {
  label: string; value: string | number; icon: React.ElementType; color: string; sub?: string
}) {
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
      <div style={{ fontSize: 22, fontWeight: 800, color: C.text, letterSpacing: "-0.03em", lineHeight: 1.1, position: "relative" }}>{value}</div>
      {sub && <div style={{ fontSize: 10, color: C.muted, marginTop: 4, position: "relative", opacity: 0.7 }}>{sub}</div>}
    </div>
  )
}

function PremiumCard({ title, children, color, glowColor }: {
  title?: string; children: React.ReactNode; color?: string; glowColor?: string
}) {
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

function Tag({ label, color = ACCENT }: { label: string; color?: string }) {
  return (
    <span style={{ display: "inline-block", padding: "2px 8px", backgroundColor: `${color}15`, border: `1px solid ${color}30`, borderRadius: 99, fontSize: 10, color, fontWeight: 600 }}>{label}</span>
  )
}

function parseField(f: string): { name: string; type: string } {
  // Parse "fieldName: Type" or "fieldName (Type)" or just "fieldName"
  const match = f.match(/^(\w+)\s*[:\-]\s*(.+)$/) || f.match(/^(\w+)\s*\((.+)\)$/)
  if (match) return { name: match[1], type: match[2].trim() }
  return { name: f, type: "" }
}

function fieldTypeColor(type: string): string {
  for (const [key, color] of Object.entries(FIELD_TYPE_COLORS)) {
    if (type.toLowerCase().includes(key.toLowerCase())) return color
  }
  return "#94a3b8"
}

// ── Main component ─────────────────────────────────────────────────────────
export default function TechnicalDesignPage() {
  const params = useParams()
  const projectId = params?.id as string

  const { data: versions = [], mutate: mutateVersions } = useProjectApi(projectId, "technical-design")
  const [selected, setSelected] = useState<any>(null)
  const [tab, setTab] = useState<Tab>("overview")
  const [generating, setGenerating] = useState(false)

  // Auto-refresh on Nova background task completion (no manual refresh).
  useNovaTaskEvents(projectId, ["tech_design.regenerate"], {
    onComplete: () => { void mutateVersions() },
    onFailed:   () => { void mutateVersions() },
  })
  const [showProgress, setShowProgress] = useState(false)
  const [expandedModel, setExpandedModel] = useState<string | null>(null)

  useEffect(() => {
    if (versions.length > 0 && !selected) setSelected(versions.find((v: any) => v.status !== "draft") ?? versions[0])
  }, [versions, selected])

  useEffect(() => {
    const drafts = versions.filter((v: any) => v.status === "draft")
    if (!drafts.length) return
    const t = setInterval(() => mutateVersions(), 4000)
    return () => clearInterval(t)
  }, [versions, mutateVersions])

  const { generate, isGenerating, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint: "technical-design",
    onSuccess: () => { setShowProgress(true); return mutateVersions() },
  })
  useEffect(() => { setGenerating(isGenerating) }, [isGenerating])

  // Derived data
  const dataModels = selected?.dataModels ?? []
  const services = selected?.services ?? []
  const apiGroups = selected?.apiGroups ?? []
  const jobs = selected?.jobs ?? []
  const totalEndpoints = apiGroups.reduce((sum: number, g: any) => sum + (g.endpoints?.length ?? 0), 0)
  const totalFields = dataModels.reduce((sum: number, m: any) => sum + (Array.isArray(m.fields) ? m.fields.length : 0), 0)
  const totalRelations = dataModels.reduce((sum: number, m: any) => sum + (Array.isArray(m.relations) ? m.relations.length : 0), 0)
  // Sign-in rules only show for a product that has sign-in (lib/blueprint/security-baseline.ts).
  const hasLogin = detectHasLogin(selected)
  const securityAreas = securityAreasFor({ hasLogin })
  const rateLimits = rateLimitsFor(hasLogin)
  const publicEndpoints = apiGroups.reduce((sum: number, g: any) => sum + (g.endpoints?.filter((e: any) => !e.auth)?.length ?? 0), 0)

  const TABS: { id: Tab; label: string; icon: any; count?: number }[] = [
    { id: "overview",   label: "Overview",     icon: Activity },
    { id: "datamodels", label: "Data Models",  icon: Database,  count: dataModels.length },
    { id: "services",   label: "Services",     icon: Server,    count: services.length },
    { id: "api",        label: "API Endpoints", icon: Globe,    count: totalEndpoints },
    { id: "jobs",       label: "Background Jobs", icon: Cpu,    count: jobs.length },
    { id: "security",   label: "Security", icon: ShieldCheck },
  ]

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`
        @media (max-width: 768px) {
          .td-grid-4 { grid-template-columns: 1fr 1fr !important; }
          .td-grid-3 { grid-template-columns: 1fr !important; }
          .td-grid-2 { grid-template-columns: 1fr !important; }
          .td-tabs { gap: 2px !important; padding: 0 12px !important; }
          .td-content { padding: 16px 14px !important; }
        }
      `}</style>

      <PageHeader title="Technical Design" description="Data models, services, API endpoints, and background jobs — the full technical blueprint of your product.">
        <VersionDropdown versions={versions} selected={selected} onSelect={setSelected}
          subtitle={(v) => `${v.dataModels?.length ?? 0} models · ${v.apiGroups?.length ?? 0} APIs`} />
        <PrimaryButton onClick={generate} loading={generating} loadingText="Generating...">
          <Play style={{ width: 13, height: 13 }} />Generate Technical Design
        </PrimaryButton>
      </PageHeader>

      <div style={{ padding: "12px 24px 0 24px" }}>
        <DepErrorBanner error={genError} onClearError={clearGenError} onRetry={generate} />
      </div>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {!selected ? (
          <EmptyState icon={Code2} title="No technical design yet"
            description="Generate a technical design to see your product's data models, services, APIs, and background jobs."
            action={<PrimaryButton onClick={generate}><Play style={{ width: 13, height: 13 }} />Generate</PrimaryButton>} />
        ) : showProgress && dataModels.length === 0 ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
            <div style={{ maxWidth: 480, width: "100%" }}>
              <GenerationProgress active={true} versionStatus={selected.status} moduleName="technical-design" onComplete={() => { setShowProgress(false); mutateVersions() }} />
            </div>
          </div>
        ) : selected.status === "failed" ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
            <div style={{ width: 56, height: 56, borderRadius: "50%", backgroundColor: `${C.error}15`, border: `2px solid ${C.error}30`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <XCircle size={24} style={{ color: C.error }} />
            </div>
            <p style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Generation failed</p>
            <PrimaryButton onClick={generate}><RefreshCw style={{ width: 13, height: 13 }} />Retry</PrimaryButton>
          </div>
        ) : (
          <>
            {/* Tab Bar */}
            <div className="td-tabs" style={{ display: "flex", borderBottom: "1px solid var(--border)", padding: "0 16px", gap: 2, backgroundColor: "var(--card)", overflowX: "auto", flexShrink: 0 }}>
              {TABS.map(({ id, label, icon: Icon, count }) => (
                <button key={id} onClick={() => setTab(id)} style={{
                  display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
                  padding: "11px 14px", fontSize: 11.5, border: "none",
                  background: "none", cursor: "pointer", fontWeight: tab === id ? 700 : 400,
                  color: tab === id ? ACCENT : C.muted,
                  borderBottom: `2px solid ${tab === id ? ACCENT : "transparent"}`,
                  marginBottom: -1,
                }}>
                  <Icon style={{ width: 13, height: 13 }} />{label}
                  {count != null && count > 0 && (
                    <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 6px", borderRadius: 99, backgroundColor: tab === id ? `${ACCENT}15` : "var(--muted)", color: tab === id ? ACCENT : C.muted }}>{count}</span>
                  )}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="td-content" style={{ flex: 1, overflowY: "auto", padding: "20px 20px 40px", backgroundColor: "var(--bg)" }}>

{/* ═══════════════════════ OVERVIEW ═══════════════════════ */}
{tab === "overview" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    {/* KPIs */}
    <div className="td-grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14 }}>
      <KPICard label="Data Models" value={dataModels.length} icon={Database} color={C.info} sub={`${totalFields} fields · ${totalRelations} relations`} />
      <KPICard label="Services" value={services.length} icon={Server} color={C.teal} sub="Backend service layer" />
      <KPICard label="API Endpoints" value={totalEndpoints} icon={Globe} color={ACCENT} sub={`${publicEndpoints} public · ${totalEndpoints - publicEndpoints} protected`} />
      <KPICard label="Background Jobs" value={jobs.length} icon={Cpu} color={C.warning} sub="Async processors" />
    </div>

    {/* Quick model list */}
    <PremiumCard title="Data Model Overview" color={C.info} glowColor={C.info}>
      <div className="td-grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
        {dataModels.map((m: any) => {
          const fieldCount = Array.isArray(m.fields) ? m.fields.length : 0
          const relCount = Array.isArray(m.relations) ? m.relations.length : 0
          return (
            <div key={m.id} style={{ padding: "12px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)", borderLeft: `3px solid ${C.info}`, transition: "all 0.15s", cursor: "pointer" }}
              onClick={() => { setTab("datamodels"); setExpandedModel(m.id) }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = `${C.info}40`; e.currentTarget.style.borderLeftColor = C.info; e.currentTarget.style.transform = "translateY(-1px)" }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = C.info; e.currentTarget.style.transform = "none" }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <Database size={12} style={{ color: C.info }} />
                <p style={{ fontSize: 12, fontWeight: 700, color: C.text, fontFamily: "monospace" }}>{m.name}</p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <span style={{ fontSize: 10, color: C.muted }}>{fieldCount} fields</span>
                {relCount > 0 && <span style={{ fontSize: 10, color: C.muted }}>· {relCount} relations</span>}
              </div>
            </div>
          )
        })}
      </div>
    </PremiumCard>

    {/* Service + API summary side by side */}
    <div className="td-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
      <PremiumCard title="Service Layer" color={C.teal} glowColor={C.teal}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {services.map((s: any) => (
            <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", backgroundColor: "var(--bg)", borderRadius: 8, border: "1px solid var(--border)", transition: "border-color 0.15s" }}
              onMouseEnter={e => e.currentTarget.style.borderColor = `${C.teal}40`}
              onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
            >
              <Server size={12} style={{ color: C.teal, flexShrink: 0 }} />
              <p style={{ fontSize: 12, fontWeight: 600, color: C.text, flex: 1 }}>{s.name}</p>
              {s.dependencies?.length > 0 && <span style={{ fontSize: 9, color: C.muted }}>{s.dependencies.length} deps</span>}
            </div>
          ))}
          {services.length === 0 && <p style={{ fontSize: 12, color: C.muted }}>No services</p>}
        </div>
      </PremiumCard>

      <PremiumCard title="API Groups" color={ACCENT} glowColor={ACCENT}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {apiGroups.map((g: any) => (
            <div key={g.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", backgroundColor: "var(--bg)", borderRadius: 8, border: "1px solid var(--border)", transition: "border-color 0.15s", cursor: "pointer" }}
              onClick={() => setTab("api")}
              onMouseEnter={e => e.currentTarget.style.borderColor = `${ACCENT}40`}
              onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
            >
              <Globe size={12} style={{ color: ACCENT, flexShrink: 0 }} />
              <p style={{ fontSize: 12, fontWeight: 600, color: C.text, flex: 1 }}>{g.name}</p>
              <span style={{ fontSize: 9, fontWeight: 700, color: ACCENT, backgroundColor: `${ACCENT}15`, padding: "1px 6px", borderRadius: 99 }}>{g.endpoints?.length ?? 0}</span>
            </div>
          ))}
          {apiGroups.length === 0 && <p style={{ fontSize: 12, color: C.muted }}>No API groups</p>}
        </div>
      </PremiumCard>
    </div>

    {/* Jobs quick list */}
    {jobs.length > 0 && (
      <PremiumCard title="Background Jobs" color={C.warning} glowColor={C.warning}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {jobs.map((j: any) => (
            <div key={j.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", backgroundColor: "var(--bg)", borderRadius: 8, border: "1px solid var(--border)" }}>
              <Cpu size={12} style={{ color: C.warning, flexShrink: 0 }} />
              <p style={{ fontSize: 12, fontWeight: 600, color: C.text, flex: 1 }}>{j.name}</p>
              {j.trigger && <Tag label={j.trigger} color={C.warning} />}
            </div>
          ))}
        </div>
      </PremiumCard>
    )}
  </div>
)}

{/* ═══════════════════════ DATA MODELS ═══════════════════════ */}
{tab === "datamodels" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
    {dataModels.length === 0 ? (
      <p style={{ fontSize: 13, color: C.muted, textAlign: "center", padding: 40 }}>No data models in this version</p>
    ) : dataModels.map((m: any) => {
      const isExpanded = expandedModel === m.id
      const fields = Array.isArray(m.fields) ? m.fields : []
      const relations = Array.isArray(m.relations) ? m.relations : []
      return (
        <div key={m.id}>
          <div
            onClick={() => setExpandedModel(isExpanded ? null : m.id)}
            style={{
              ...card({
                cursor: "pointer", borderLeft: `4px solid ${C.info}`,
                ...(isExpanded ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottom: "none" } : {}),
              }),
            }}
            onMouseEnter={e => { if (!isExpanded) { e.currentTarget.style.borderColor = `${C.info}40`; e.currentTarget.style.borderLeftColor = C.info } }}
            onMouseLeave={e => { if (!isExpanded) { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = C.info } }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: `${C.info}15`, border: `1px solid ${C.info}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Database size={16} style={{ color: C.info }} />
              </div>
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: C.text, fontFamily: "monospace" }}>{m.name}</p>
                {m.notes && <p style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{m.notes}</p>}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ fontSize: 10, color: C.muted }}>{fields.length} fields</span>
                {relations.length > 0 && <span style={{ fontSize: 10, color: C.muted }}>· {relations.length} relations</span>}
                <ChevronRight size={14} style={{ color: C.muted, transition: "transform 0.15s", transform: isExpanded ? "rotate(90deg)" : "none" }} />
              </div>
            </div>
          </div>

          {isExpanded && (
            <div style={{
              backgroundColor: "var(--card)", border: "1px solid var(--border)", borderTop: "none",
              borderBottomLeftRadius: 14, borderBottomRightRadius: 14, borderLeft: `4px solid ${C.info}`,
              padding: "0 22px 22px",
            }}>
              {/* Fields */}
              {fields.length > 0 && (
                <div style={{ marginTop: 4 }}>
                  <p style={{ fontSize: 10, fontWeight: 700, color: C.info, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10 }}>Fields</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {fields.map((f: string, i: number) => {
                      const { name, type } = parseField(f)
                      const tc = fieldTypeColor(type)
                      return (
                        <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 10px", backgroundColor: "var(--bg)", borderRadius: 7, border: "1px solid var(--border)" }}>
                          <code style={{ fontSize: 12, fontWeight: 600, color: C.text, fontFamily: "monospace", flex: 1 }}>{name}</code>
                          {type && <span style={{ fontSize: 10, fontWeight: 600, color: tc, backgroundColor: `${tc}12`, padding: "1px 8px", borderRadius: 99, fontFamily: "monospace" }}>{type}</span>}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Relations */}
              {relations.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <p style={{ fontSize: 10, fontWeight: 700, color: C.pink, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Relations</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {relations.map((r: string, i: number) => (
                      <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", backgroundColor: `${C.pink}06`, borderRadius: 7, border: `1px solid ${C.pink}15` }}>
                        <GitBranch size={11} style={{ color: C.pink, flexShrink: 0 }} />
                        <span style={{ fontSize: 12, color: C.sub }}>{r}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Indexes */}
              {Array.isArray(m.indexes) && m.indexes.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <p style={{ fontSize: 10, fontWeight: 700, color: C.teal, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Indexes</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {m.indexes.map((idx: string, i: number) => <Tag key={i} label={idx} color={C.teal} />)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )
    })}
  </div>
)}

{/* ═══════════════════════ SERVICES ═══════════════════════ */}
{tab === "services" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
    {services.length === 0 ? (
      <p style={{ fontSize: 13, color: C.muted, textAlign: "center", padding: 40 }}>No services in this version</p>
    ) : services.map((s: any) => (
      <div key={s.id} style={{ ...card({ borderLeft: `4px solid ${C.teal}` }) }}
        onMouseEnter={e => { e.currentTarget.style.borderColor = `${C.teal}40`; e.currentTarget.style.borderLeftColor = C.teal; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${C.teal}15` }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = C.teal; e.currentTarget.style.boxShadow = "none" }}
      >
        <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${C.teal}08, transparent 70%)` }} />
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: s.responsibility ? 10 : 0, position: "relative" }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${C.teal}15`, border: `1px solid ${C.teal}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <Server size={14} style={{ color: C.teal }} />
          </div>
          <p style={{ fontSize: 15, fontWeight: 700, color: C.text }}>{s.name}</p>
        </div>
        {s.responsibility && <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.65, marginBottom: 10, position: "relative" }}>{s.responsibility}</p>}
        {s.dependencies?.length > 0 && (
          <div style={{ position: "relative" }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Dependencies</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {s.dependencies.map((d: string, i: number) => <Tag key={i} label={d} color={ACCENT} />)}
            </div>
          </div>
        )}
      </div>
    ))}
  </div>
)}

{/* ═══════════════════════ API ENDPOINTS ═══════════════════════ */}
{tab === "api" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    {/* Method distribution */}
    <div className="td-grid-4" style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(Object.keys(METHOD_COLORS).length, 5)}, 1fr)`, gap: 10 }}>
      {Object.entries(METHOD_COLORS).map(([method, mc]) => {
        const count = apiGroups.reduce((sum: number, g: any) => sum + (g.endpoints?.filter((e: any) => e.method === method)?.length ?? 0), 0)
        if (count === 0) return null
        return (
          <div key={method} style={{ ...card({ textAlign: "center" as const, padding: "14px 12px" }), cursor: "default" }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = `${mc.color}50` }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)" }}
          >
            <span style={{ fontSize: 11, fontWeight: 800, fontFamily: "monospace", color: mc.color, backgroundColor: mc.bg, padding: "3px 10px", borderRadius: 6, display: "inline-block", marginBottom: 6 }}>{method}</span>
            <p style={{ fontSize: 20, fontWeight: 800, color: mc.color }}>{count}</p>
          </div>
        )
      })}
    </div>

    {/* API groups */}
    {apiGroups.length === 0 ? (
      <p style={{ fontSize: 13, color: C.muted, textAlign: "center", padding: 40 }}>No API groups in this version</p>
    ) : apiGroups.map((group: any) => (
      <PremiumCard key={group.id} title={group.name} color={ACCENT} glowColor={ACCENT}>
        {group.description && <p style={{ fontSize: 12, color: C.sub, marginTop: -8, marginBottom: 14, lineHeight: 1.5 }}>{group.description}</p>}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {group.endpoints?.map((ep: any, i: number) => {
            const mc = METHOD_COLORS[ep.method] ?? { color: C.muted, bg: "var(--muted)" }
            return (
              <div key={ep.id ?? i} style={{
                display: "flex", alignItems: "center", gap: 12, padding: "10px 14px",
                backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)",
                transition: "all 0.15s",
              }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = `${mc.color}30`; e.currentTarget.style.transform = "translateX(3px)" }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none" }}
              >
                <span style={{ fontSize: 10, fontWeight: 800, fontFamily: "monospace", width: 52, flexShrink: 0, color: mc.color, backgroundColor: mc.bg, padding: "3px 6px", borderRadius: 5, textAlign: "center" }}>{ep.method}</span>
                <code style={{ fontSize: 12, fontWeight: 600, color: C.text, fontFamily: "monospace", flex: 1 }}>{ep.path}</code>
                {ep.description && <span style={{ fontSize: 11, color: C.muted, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ep.description}</span>}
                {!ep.auth ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 9, fontWeight: 700, color: C.success, backgroundColor: `${C.success}15`, padding: "2px 8px", borderRadius: 99, flexShrink: 0 }}>
                    <Unlock size={8} />Public
                  </span>
                ) : (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 9, fontWeight: 700, color: C.warning, backgroundColor: `${C.warning}15`, padding: "2px 8px", borderRadius: 99, flexShrink: 0 }}>
                    <Lock size={8} />Auth
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </PremiumCard>
    ))}
  </div>
)}

{/* ═══════════════════════ BACKGROUND JOBS ═══════════════════════ */}
{tab === "jobs" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
    {jobs.length === 0 ? (
      <p style={{ fontSize: 13, color: C.muted, textAlign: "center", padding: 40 }}>No background jobs in this version</p>
    ) : jobs.map((job: any) => (
      <div key={job.id} style={{ ...card({ borderLeft: `4px solid ${C.warning}` }) }}
        onMouseEnter={e => { e.currentTarget.style.borderColor = `${C.warning}40`; e.currentTarget.style.borderLeftColor = C.warning; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${C.warning}15` }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderLeftColor = C.warning; e.currentTarget.style.boxShadow = "none" }}
      >
        <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: `radial-gradient(circle, ${C.warning}08, transparent 70%)` }} />
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, position: "relative" }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: `${C.warning}15`, border: `1px solid ${C.warning}25`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <Cpu size={16} style={{ color: C.warning }} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
              <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{job.name}</p>
              {job.trigger && <Tag label={`Trigger: ${job.trigger}`} color={C.warning} />}
              {job.retries != null && <Tag label={`${job.retries} retries`} color={C.muted} />}
            </div>
            {job.description && <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.65 }}>{job.description}</p>}
          </div>
        </div>
      </div>
    ))}
  </div>
)}

{/* ═══════════════════ SECURITY (fixed, never generated) ═══════════════════ */}
{tab === "security" && (
  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
    <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.65 }}>{SECURITY_BASELINE_INTRO}</p>
    {!hasLogin && (
      <p style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.6, padding: "10px 14px", border: "1px dashed var(--border)", borderRadius: 10 }}>
        {NO_LOGIN_NOTE}
      </p>
    )}
    {securityAreas.map(area => (
      <div key={area.id} style={{ ...card() }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <ShieldCheck size={15} style={{ color: ACCENT }} />
          <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{area.title}</p>
          <Tag label="Required" />
        </div>
        <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 10 }}>
          {area.rules.map(r => (
            <li key={r.rule} style={{ fontSize: 13, color: C.text, lineHeight: 1.6 }}>
              {r.rule}
              <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>Check: {r.check}</div>
            </li>
          ))}
        </ul>
      </div>
    ))}

    <div style={{ ...card() }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <Shield size={15} style={{ color: ACCENT }} />
        <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Rate limits (server)</p>
        <Tag label="Required" />
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 560 }}>
          <thead>
            <tr>
              {["Endpoints", "Default limit", "Keyed on", "When the limit is hit"].map(h => (
                <th key={h} style={{ textAlign: "left", padding: "8px 10px", color: C.muted, fontWeight: 600, borderBottom: "1px solid var(--border)" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rateLimits.map(r => (
              <tr key={r.endpoints}>
                <td style={{ padding: "8px 10px", color: C.text, fontWeight: 600, borderBottom: "1px solid var(--border)" }}>{r.endpoints}</td>
                <td style={{ padding: "8px 10px", color: C.text, borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" }}>{r.limit}</td>
                <td style={{ padding: "8px 10px", color: C.sub, borderBottom: "1px solid var(--border)" }}>{r.key}</td>
                <td style={{ padding: "8px 10px", color: C.sub, borderBottom: "1px solid var(--border)" }}>{r.onLimit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul style={{ margin: "12px 0 0", paddingLeft: 18, fontSize: 13, color: C.sub, lineHeight: 1.7 }}>
        {RATE_LIMIT_RULES.map(r => <li key={r}>{r}</li>)}
      </ul>
    </div>

    {([["Debounce (client)", "Wherever typing or editing triggers a request", DEBOUNCE_RULES], ["Throttle (client)", "High-frequency events", THROTTLE_RULES]] as const).map(([title, sub, rules]) => (
      <div key={title} style={{ ...card() }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <Gauge size={15} style={{ color: ACCENT }} />
          <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{title}</p>
        </div>
        <p style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>{sub}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {rules.map(r => (
            <p key={r.where} style={{ fontSize: 13, color: C.sub, lineHeight: 1.6 }}>
              <span style={{ color: C.text, fontWeight: 600 }}>{r.where}:</span> {r.rule}
            </p>
          ))}
        </div>
      </div>
    ))}

    <p style={{ fontSize: 12.5, color: C.muted, fontStyle: "italic" }}>{SHARED_HELPER_RULE}</p>
  </div>
)}

            </div>
          </>
        )}
      </div>
    </div>
  )
}
