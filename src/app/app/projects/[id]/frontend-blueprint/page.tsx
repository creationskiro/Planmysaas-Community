"use client"

import { useState, useEffect, useMemo } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  Layout, Play, Loader2, CheckCircle2, XCircle, Clock,
  RefreshCw, Lock, Unlock, Globe, ChevronRight, Code2,
  Layers, Palette, Box, FileCode2, ChevronDown,
  Shield, Users, Zap, MousePointer2, Database,
  ArrowRight, ChevronUp, Image,
} from "lucide-react"
import { GenerationProgress } from "@/components/generation/generation-progress"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"
import { useGenerateStage } from "@/hooks/use-generate-stage"
import { DepErrorBanner } from "@/components/shared/dep-error-banner"
import { VisualsTab } from "./VisualsTab"
import { PageContract, ContrastReportCard } from "./PageContract"
import { isPlanMySaasTemplate } from "@/lib/frontend-blueprint/template-detect"

const A = "#FF7A00"
const C = { bg: "var(--bg)", card: "var(--card)", border: "var(--border)", text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)" }

const PRIORITY: Record<string, { bg: string; text: string; label: string }> = {
  P0: { bg: "#dc262618", text: "#dc2626", label: "P0 Critical" },
  P1: { bg: "#f59e0b18", text: "#f59e0b", label: "P1 Important" },
  P2: { bg: "#6b728018", text: "#6b7280", label: "P2 Nice-to-have" },
}
const COMPLEXITY: Record<string, { bg: string; text: string }> = {
  low: { bg: "#22c55e18", text: "#22c55e" }, medium: { bg: "#eab30818", text: "#eab308" },
  high: { bg: "#f9731618", text: "#f97316" }, "very-high": { bg: "#dc262618", text: "#dc2626" },
}
const CAT: Record<string, { color: string; icon: any; label: string }> = {
  marketing: { color: "#22c55e", icon: Globe, label: "Marketing" }, auth: { color: "#3b82f6", icon: Lock, label: "Auth" },
  "user-app": { color: A, icon: Users, label: "User App" }, admin: { color: "#a855f7", icon: Shield, label: "Admin" },
}
const CT: Record<string, { bg: string; text: string }> = {
  template: { bg: "#1d4ed815", text: "#6390f0" }, organism: { bg: "#15803d15", text: "#4ade80" },
  molecule: { bg: "#c2410c15", text: "#fb923c" }, atom: { bg: "#7e22ce15", text: "#c084fc" },
}
const GC: Record<string, string> = { "(marketing)": "#22c55e", "(auth)": "#3b82f6", "/app": A, "/admin": "#a855f7" }

type Tab = "routes" | "pages" | "visuals" | "components" | "design"

// ── Reusable ─────────────────────────────────────────────────────────────────
function Tag({ label, color = A, small }: { label: string; color?: string; small?: boolean }) {
  return <span style={{ display: "inline-block", padding: small ? "2px 7px" : "3px 10px", backgroundColor: `${color}15`, border: `1px solid ${color}30`, borderRadius: 99, fontSize: small ? 10 : 11, color, fontWeight: 600 }}>{label}</span>
}

function Sec({ title, children, accent, open: init = true }: { title?: string; children: React.ReactNode; accent?: string; open?: boolean }) {
  const [open, setOpen] = useState(init)
  return (
    <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderLeft: accent ? `3px solid ${accent}` : undefined, borderRadius: 10, padding: open ? 16 : "12px 16px" }}>
      {title && <div onClick={() => setOpen(!open)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", marginBottom: open ? 12 : 0 }}>
        <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.09em" }}>{title}</p>
        <ChevronUp size={11} style={{ color: C.muted, transform: open ? "none" : "rotate(180deg)", transition: "transform 0.15s" }} />
      </div>}
      {open && children}
    </div>
  )
}

function Kpi({ label, value, icon: Icon, color }: { label: string; value: number | string; icon: any; color: string }) {
  return (
    <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", top: -20, right: -20, width: 60, height: 60, borderRadius: "50%", background: `radial-gradient(circle, ${color}15, transparent 70%)`, pointerEvents: "none" }} />
      <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon size={14} style={{ color }} /></div>
      <div><p style={{ fontSize: 18, fontWeight: 800, color: C.text, lineHeight: 1 }}>{value}</p><p style={{ fontSize: 10, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em", marginTop: 2 }}>{label}</p></div>
    </div>
  )
}

/**
 * Read a list of short labels out of generated JSON.
 *
 * A blueprint's contents come from a language model, and the model does not
 * always return the shape the prompt asked for: `variants` has come back as
 * "primary, secondary" instead of ["primary","secondary"], and `components` as
 * an object. A truthiness guard passes both of those — a non-empty string has a
 * `.length` — and then `.map` is not a function and the whole tab white-screens
 * for that one project. So nothing generated is mapped directly; it comes
 * through here, which accepts an array, a comma-separated string or an object
 * of values, and returns strings React can actually render.
 */
function labels(value: unknown): string[] {
  const toLabel = (v: unknown): string => {
    if (typeof v === "string") return v.trim()
    if (typeof v === "number" || typeof v === "boolean") return String(v)
    const o = v as Record<string, unknown> | null
    const named = o?.name ?? o?.label ?? o?.title
    return typeof named === "string" ? named.trim() : ""
  }

  if (Array.isArray(value)) return value.map(toLabel).filter(Boolean)
  if (typeof value === "string") return value.split(",").map(s => s.trim()).filter(Boolean)
  if (value && typeof value === "object") {
    // Objects need care. The live data for this page has `variants` as
    // { ghost: {text,border,background}, error: {…} } — the names are the KEYS
    // and the values are style blocks, so reading values returns nothing.
    // Values first (for { a: "sm" } shapes), keys as the fallback: that is what
    // makes "ghost" and "error" show instead of an empty row where a set of
    // variants used to be.
    const fromValues = Object.values(value).map(toLabel).filter(Boolean)
    return fromValues.length ? fromValues : Object.keys(value).map(k => k.trim()).filter(Boolean)
  }
  return []
}

function Flow({ steps }: { steps: string[] }) {
  const cols = [A, "#3b82f6", "#22c55e", "#a855f7", "#f59e0b", "#ec4899", "#06b6d4", "#dc2626"]
  return <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
    {steps.map((s, i) => { const c = cols[i % cols.length]; return <div key={i}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", backgroundColor: `${c}08`, border: `1px solid ${c}20`, borderRadius: 8, transition: "all 0.15s" }}
        onMouseEnter={e => { e.currentTarget.style.transform = "translateX(4px)"; e.currentTarget.style.boxShadow = `0 2px 8px -2px ${c}25` }}
        onMouseLeave={e => { e.currentTarget.style.transform = "none"; e.currentTarget.style.boxShadow = "none" }}>
        <div style={{ width: 22, height: 22, borderRadius: 6, background: `linear-gradient(135deg, ${c}, ${c}cc)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: "#fff" }}>{i + 1}</span>
        </div>
        <span style={{ fontSize: 12, color: C.sub, lineHeight: 1.5 }}>{s.replace(/^\d+\.\s*/, "")}</span>
      </div>
      {i < steps.length - 1 && <div style={{ display: "flex", justifyContent: "center", padding: "2px 0" }}><div style={{ width: 2, height: 12, background: `linear-gradient(to bottom, ${c}40, ${cols[(i + 1) % cols.length]}40)` }} /></div>}
    </div>})}
  </div>
}

// ── Why this design — the decisions behind the tokens ──────────────────────
const BRIEF_ROWS: { key: string; label: string; reason?: string }[] = [
  { key: "mode", label: "Mode", reason: "modeReason" },
  { key: "density", label: "Density", reason: "densityReason" },
  { key: "primaryColor", label: "Brand colour", reason: "colorReason" },
  { key: "headingFont", label: "Typefaces", reason: "fontReason" },
]

function DesignBriefCard({ brief }: { brief: any }) {
  if (!brief) return null
  return (
    <Sec title="Why this design">
      {brief.audienceContext && <p style={{ fontSize: 13, color: C.text, lineHeight: 1.6, marginBottom: 10 }}>{brief.audienceContext}</p>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {brief.productType && <Tag label={String(brief.productType).replace(/-/g, " ")} small />}
        {labels(brief.personality).map((p, i) => <Tag key={`p-${i}`} label={p} color="#3b82f6" small />)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10 }}>
        {BRIEF_ROWS.map(r => {
          const value = r.key === "headingFont"
            ? [brief.headingFont, brief.bodyFont].filter((v, i, a) => v && a.indexOf(v) === i).join(" + ")
            : brief[r.key]
          if (!value) return null
          return (
            <div key={r.key} style={{ padding: "10px 12px", backgroundColor: "var(--bg)", border: `1px solid ${C.border}`, borderRadius: 8 }}>
              <p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>{r.label}</p>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                {r.key === "primaryColor" && <span style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: String(value), border: "1px solid var(--border)" }} />}
                <p style={{ fontSize: 13, fontWeight: 600, color: C.text, textTransform: r.key === "headingFont" || r.key === "primaryColor" ? "none" : "capitalize" }}>{String(value)}</p>
              </div>
              {r.reason && brief[r.reason] && <p style={{ fontSize: 11, color: C.sub, lineHeight: 1.5 }}>{brief[r.reason]}</p>}
            </div>
          )
        })}
      </div>
      {labels(brief.avoid).length > 0 && <div style={{ marginTop: 12 }}>
        <p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Must not feel like</p>
        <ul style={{ margin: 0, paddingLeft: 16, display: "flex", flexDirection: "column", gap: 3 }}>{labels(brief.avoid).map((a, i) => <li key={i} style={{ fontSize: 12, color: C.sub, lineHeight: 1.5 }}>{a}</li>)}</ul>
      </div>}
    </Sec>
  )
}

/** Load the chosen Google Fonts so the typography section previews them. */
function useGoogleFonts(families: string[]) {
  const key = families.filter(Boolean).join("|")
  useEffect(() => {
    if (!key) return
    if (document.querySelector(`link[data-blueprint-fonts="${key}"]`)) return
    const query = key.split("|").map(f => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@400;500;600;700`).join("&")
    const link = document.createElement("link")
    link.rel = "stylesheet"
    link.href = `https://fonts.googleapis.com/css2?${query}&display=swap`
    link.dataset.blueprintFonts = key
    document.head.appendChild(link)
  }, [key])
}

function parseMeta(page: any) { try { return JSON.parse(page.notes ?? "{}") } catch { return {} } }

function PageDetail({ page: p }: { page: any }) {
  const n = parseMeta(p)
  const cat = CAT[n.pageCategory] ?? CAT["user-app"]
  const pri = PRIORITY[n.priority] ?? PRIORITY.P1
  const cpx = COMPLEXITY[n.estimatedComplexity] ?? COMPLEXITY.medium
  const comps: any[] = Array.isArray(p.components) ? p.components : []
  const needs: any[] = Array.isArray(p.dataNeeds) ? p.dataNeeds : []
  const CatIcon = cat.icon

  return (<>
    {/* Page header */}
    <Sec accent={cat.color}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
        <CatIcon size={14} style={{ color: cat.color }} /><span style={{ fontSize: 10, fontWeight: 700, color: cat.color, textTransform: "uppercase" }}>{cat.label}</span>
        <span style={{ fontSize: 9, fontWeight: 700, color: pri.text, backgroundColor: pri.bg, padding: "2px 8px", borderRadius: 4 }}>{pri.label}</span>
        <span style={{ fontSize: 9, fontWeight: 700, color: cpx.text, backgroundColor: cpx.bg, padding: "2px 8px", borderRadius: 4 }}>{n.estimatedComplexity ?? "medium"} complexity</span>
        <span style={{ fontSize: 9, color: C.muted, marginLeft: "auto" }}>{comps.length} components · {needs.length} data sources</span>
      </div>
      <p style={{ fontSize: 16, fontWeight: 700, color: C.text, marginBottom: 4 }}>{p.name}</p>
      <p style={{ fontSize: 12, color: C.muted, fontFamily: "monospace", marginBottom: 8 }}>{p.route}</p>
      <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{p.purpose}</p>
    </Sec>

    {p.layout && <Sec title="Layout"><p style={{ fontSize: 13, color: C.sub, lineHeight: 1.6 }}>{p.layout}</p></Sec>}

    {/* Components */}
    {comps.length > 0 && <Sec title={`Components (${comps.length})`}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {comps.map((comp: any, ci: number) => { const ct = CT[comp.type] ?? { bg: "#f4f4f5", text: "#52525b" }; const props: any[] = Array.isArray(comp.props) ? comp.props : []; const bindings: any[] = Array.isArray(comp.dataBindings) ? comp.dataBindings : []; const interactions: any[] = Array.isArray(comp.interactions) ? comp.interactions : []; const children: string[] = Array.isArray(comp.children) ? comp.children : []; return (
          <div key={ci} style={{ padding: 0, backgroundColor: "var(--bg)", border: `1px solid ${C.border}`, borderLeft: `3px solid ${ct.text}`, borderRadius: 8, overflow: "hidden" }}>
            <div style={{ padding: "10px 14px", backgroundColor: `${ct.text}08`, display: "flex", alignItems: "center", gap: 8 }}>
              <Box style={{ width: 13, height: 13, color: ct.text }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{comp.name}</span>
              <span style={{ fontSize: 10, padding: "2px 8px", backgroundColor: ct.bg, color: ct.text, borderRadius: 99, fontWeight: 600 }}>{comp.type}</span>
              {props.length > 0 && <span style={{ fontSize: 9, color: C.muted }}>{props.length} props</span>}
              {bindings.length > 0 && <span style={{ fontSize: 9, color: "#3b82f6" }}>{bindings.length} bindings</span>}
              {interactions.length > 0 && <span style={{ fontSize: 9, color: A }}>{interactions.length} interactions</span>}
            </div>
            <div style={{ padding: "10px 14px" }}>
              <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.6, marginBottom: 10 }}>{comp.purpose}</p>

              {/* Props table */}
              {props.length > 0 && <div style={{ marginBottom: 10 }}>
                <p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Props</p>
                <div style={{ border: `1px solid ${C.border}`, borderRadius: 6, overflow: "hidden" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "120px 80px 40px 1fr", padding: "4px 10px", backgroundColor: C.card, borderBottom: `1px solid ${C.border}` }}>
                    {["Name", "Type", "Req", "Description"].map(h => <span key={h} style={{ fontSize: 8, fontWeight: 700, color: C.muted, textTransform: "uppercase" }}>{h}</span>)}
                  </div>
                  {props.map((prop: any, pi: number) => <div key={pi} style={{ display: "grid", gridTemplateColumns: "120px 80px 40px 1fr", padding: "5px 10px", borderBottom: pi < props.length - 1 ? `1px solid ${C.border}` : "none" }}>
                    <span style={{ fontSize: 11, fontFamily: "monospace", fontWeight: 600, color: C.text }}>{prop.name ?? prop}</span>
                    <span style={{ fontSize: 10, fontFamily: "monospace", color: "#818cf8" }}>{prop.type ?? "any"}</span>
                    <span>{prop.required ? <span style={{ fontSize: 8, color: "#dc2626", fontWeight: 800, backgroundColor: "#dc262615", padding: "1px 4px", borderRadius: 3 }}>Yes</span> : <span style={{ fontSize: 8, color: C.muted }}>No</span>}</span>
                    <span style={{ fontSize: 10, color: C.muted }}>{prop.description ?? ""}</span>
                  </div>)}
                </div>
              </div>}

              {/* Data Bindings */}
              {bindings.length > 0 && <div style={{ marginBottom: 10 }}>
                <p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Data Bindings</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {bindings.map((db: any, di: number) => <div key={di} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", backgroundColor: "#3b82f608", border: "1px solid #3b82f620", borderRadius: 6 }}>
                    <Database size={11} style={{ color: "#3b82f6" }} />
                    <span style={{ fontSize: 12, fontWeight: 600, color: "#3b82f6", fontFamily: "monospace" }}>{db.model}.{db.field}</span>
                    <span style={{ fontSize: 10, color: C.muted, backgroundColor: C.card, padding: "1px 6px", borderRadius: 4 }}>{db.operation}</span>
                    {db.realtime && <Tag label="realtime" color="#f59e0b" small />}
                  </div>)}
                </div>
              </div>}

              {/* Interactions */}
              {interactions.length > 0 && <div style={{ marginBottom: 10 }}>
                <p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Interactions</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {interactions.map((int: any, ii: number) => <div key={ii} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", backgroundColor: `${A}08`, border: `1px solid ${A}20`, borderRadius: 6 }}>
                    <MousePointer2 size={11} style={{ color: A }} />
                    <span style={{ fontSize: 11, fontWeight: 600, color: A }}>{int.trigger}</span>
                    <ArrowRight size={10} style={{ color: C.muted }} />
                    <span style={{ fontSize: 11, color: C.sub, flex: 1 }}>{int.action}</span>
                    {int.apiCall && <span style={{ fontSize: 9, fontFamily: "monospace", color: "#818cf8", backgroundColor: "#818cf810", padding: "2px 8px", borderRadius: 4, border: "1px solid #818cf820" }}>{int.apiCall}</span>}
                  </div>)}
                </div>
              </div>}

              {/* Children */}
              {children.length > 0 && <div>
                <p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Children</p>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>{children.map((ch: string, chi: number) => <Tag key={chi} label={ch} color={ct.text} small />)}</div>
              </div>}
            </div>
          </div>
        )})}
      </div>
    </Sec>}

    {/* Data Requirements */}
    {needs.length > 0 && <Sec title={`Data Requirements (${needs.length})`}><div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{needs.map((d: any, di: number) => <div key={di} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", backgroundColor: "var(--bg)", borderRadius: 7, border: `1px solid ${C.border}` }}><Database style={{ width: 13, height: 13, color: "#3b82f6", flexShrink: 0 }} /><span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{d.model}</span><span style={{ fontSize: 11, color: C.muted }}>· {d.operation}</span>{d.filters && <span style={{ fontSize: 10, color: C.sub, fontFamily: "monospace", flex: 1 }}>{d.filters}</span>}{Array.isArray(d.includes) && d.includes.length > 0 && <span style={{ fontSize: 9, color: C.muted }}>+ {d.includes.join(", ")}</span>}</div>)}</div></Sec>}

    {/* User Flow */}
    {labels(n.userFlows).length > 0 && <Sec title="User Flow"><Flow steps={labels(n.userFlows)} /></Sec>}

    {/* States, destructive actions, accessibility, responsive, microcopy,
        performance and QA — the half of a page spec that decides whether it
        can be built without another two weeks of decisions. */}
    <Sec title="Delivery contract"><PageContract n={n} /></Sec>
  </>)
}

// ── MAIN ─────────────────────────────────────────────────────────────────────
export default function FrontendBlueprintPage() {
  const params = useParams()
  const projectId = params?.id as string
  const { data: versions = [], mutate: mutateVersions } = useProjectApi(projectId, "frontend-blueprint")
  // Auto-refresh on Nova task complete (frontend regen + cross-stage triggers).
  useNovaTaskEvents(projectId, [], { onComplete: () => { void mutateVersions() } })
  const [selected, setSelected] = useState<any>(null)
  const [tab, setTab] = useState<Tab>("routes")
  const [selectedPage, setSelectedPage] = useState<any>(null)
  const [generating, setGenerating] = useState(false)
  const [showProgress, setShowProgress] = useState(false)
  const [versionOpen, setVersionOpen] = useState(false)

  useEffect(() => { if (versions.length > 0 && !selected) setSelected(versions.find((v: any) => v.status === "complete") ?? versions[0]) }, [versions, selected])

  const routes = selected?.routes ?? []
  const allPages: any[] = (selected?.pages ?? []).filter((p: any) => p.name !== "__meta__")
  const meta = (selected?.pages ?? []).find((p: any) => p.name === "__meta__")
  const layoutSystems: any[] = Array.isArray(meta?.components) ? meta.components : []
  const designSystem: any = Array.isArray(meta?.dataNeeds) ? meta.dataNeeds[0] : null
  // Blueprints made before 2026-09-30 carry PlanMySaaS's own palette, copied
  // by the old generator — flag it rather than present it as their design.
  const isTemplateDesign = isPlanMySaasTemplate(designSystem)
  const fontFamilies: string[] = designSystem?.typography?.fontFamily
    ? [designSystem.typography.fontFamily.heading, designSystem.typography.fontFamily.body].filter((f: unknown): f is string => typeof f === "string")
    : []
  useGoogleFonts(fontFamilies)
  const metaNotes = meta?.notes ? (() => { try { return JSON.parse(meta.notes) } catch { return {} } })() : {}
  const stateManagement = metaNotes.stateManagement ?? null
  // Computed at generation time, so a palette that fails WCAG is shown as
  // failing rather than sitting there looking like a finished decision.
  const contrastReport = metaNotes.contrast ?? null
  const routeGroups: any[] = metaNotes.routeGroups ?? []

  const enrichedPages = useMemo(() => allPages.map((p: any) => {
    const n = parseMeta(p)
    return { ...p, priority: n.priority ?? "P1", estimatedComplexity: n.estimatedComplexity ?? "medium", accessibilityNotes: n.accessibilityNotes ?? "", performanceNotes: n.performanceNotes ?? "", pageCategory: n.pageCategory ?? "user-app", userFlows: n.userFlows ?? [], states: n.states ?? [] }
  }), [allPages])

  const allComponents = useMemo(() => enrichedPages.flatMap((p: any) => Array.isArray(p.components) ? p.components : []), [enrichedPages])
  const protectedRoutes = routes.filter((r: any) => r.auth).length
  const adminPages = enrichedPages.filter((p: any) => p.pageCategory === "admin").length
  const p0Pages = enrichedPages.filter((p: any) => p.priority === "P0").length

  const sharedComponents = useMemo(() => {
    const map = new Map<string, string[]>()
    enrichedPages.forEach((p: any) => (p.components ?? []).forEach((c: any) => { const l = map.get(c.name) ?? []; if (!l.includes(p.name)) l.push(p.name); map.set(c.name, l) }))
    return [...map.entries()].filter(([_, p]) => p.length > 1)
  }, [enrichedPages])

  const isGenerating = selected?.status === "generating"
  const isStuck = isGenerating && routes.length === 0 && allPages.length === 0 && selected?.createdAt && (Date.now() - new Date(selected.createdAt).getTime() > 300_000)

  useEffect(() => { const r = versions.find((v: any) => v.status === "generating"); if (!r) return; const t = setInterval(async () => { const f = await mutateVersions(); if (!f) return; const u = f.find((v: any) => v.id === r.id); if (u && u.status !== "generating") { setSelected(u); clearInterval(t) } }, 4000); return () => clearInterval(t) }, [versions, mutateVersions])

  const { generate, isGenerating: isGen, error: genError, clearError: clearGenError } = useGenerateStage({
    projectId,
    endpoint: "frontend-blueprint",
    onSuccess: async (v: any) => {
      if (v?.id) { setSelected(v); setSelectedPage(null) }
      await mutateVersions()
    },
  })
  useEffect(() => {
    setGenerating(isGen)
    if (isGen) setShowProgress(true)
  }, [isGen])

  const TABS: { id: Tab; label: string; icon: any; count?: number }[] = [
    { id: "routes", label: "Route Map", icon: Globe, count: routes.length },
    { id: "pages", label: "Page Specs", icon: FileCode2, count: enrichedPages.length },
    { id: "visuals", label: "UI Screens", icon: Image },
    { id: "components", label: "Components", icon: Box, count: allComponents.length },
    { id: "design", label: "Design System", icon: Palette },
  ]

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: C.bg }}>
      <PageHeader title="Frontend Blueprint" description="Complete frontend architecture — every route, page spec, component, UI screen and design token for your product.">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {versions.length > 0 && <div style={{ position: "relative" }}>
            <button onClick={() => setVersionOpen(!versionOpen)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 12px", borderRadius: 8, border: `1px solid ${C.border}`, backgroundColor: C.card, cursor: "pointer", fontSize: 12, fontWeight: 600, color: C.text }}>
              {selected?.versionTag ?? "Select"}{selected?.status === "complete" && <CheckCircle2 style={{ width: 12, height: 12, color: "#16a34a" }} />}{selected?.status === "generating" && <Loader2 style={{ width: 12, height: 12, color: A }} className="animate-spin" />}{selected?.status === "failed" && <XCircle style={{ width: 12, height: 12, color: "#dc2626" }} />}
              <ChevronDown style={{ width: 13, height: 13, color: C.muted, transform: versionOpen ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
            </button>
            {versionOpen && (<><div onClick={() => setVersionOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 40 }} /><div style={{ position: "absolute", top: "calc(100% + 4px)", right: 0, zIndex: 50, width: 240, maxHeight: 280, overflowY: "auto", backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,0.12)" }}>
              {versions.map((v: any) => <button key={v.id} onClick={() => { setSelected(v); setSelectedPage(null); setVersionOpen(false) }} style={{ width: "100%", textAlign: "left", padding: "10px 14px", border: "none", borderBottom: `1px solid ${C.border}`, backgroundColor: selected?.id === v.id ? `${A}10` : "transparent", cursor: "pointer" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 3 }}><span style={{ fontSize: 12, fontWeight: 600, color: selected?.id === v.id ? A : C.text }}>{v.versionTag}</span>{v.status === "complete" ? <CheckCircle2 style={{ width: 13, height: 13, color: "#16a34a" }} /> : v.status === "failed" ? <XCircle style={{ width: 13, height: 13, color: "#dc2626" }} /> : null}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 4, color: C.muted }}><Clock style={{ width: 11, height: 11 }} /><span style={{ fontSize: 11 }}>{new Date(v.createdAt).toLocaleDateString()}</span></div>
              </button>)}
            </div></>)}
          </div>}
          <PrimaryButton onClick={generate} loading={generating || isGenerating} loadingText={isGenerating ? "Generating…" : "Running…"}><Play style={{ width: 13, height: 13 }} />Generate Blueprint</PrimaryButton>
        </div>
      </PageHeader>

      <div style={{ padding: "12px 24px 0 24px" }}>
        <DepErrorBanner error={genError} onClearError={clearGenError} onRetry={generate} />
      </div>

      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {!selected ? <EmptyState icon={Layout} title="No blueprint yet" description="Generate a complete frontend blueprint — routes, page specs, components and a design system made for your product." action={<PrimaryButton onClick={generate}><Play style={{ width: 13, height: 13 }} />Generate Blueprint</PrimaryButton>} />
          : selected.status === "failed" || isStuck ? <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}><XCircle style={{ width: 32, height: 32, color: "#dc2626" }} /><p style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{isStuck ? "Generation timed out" : "Generation failed"}</p><PrimaryButton onClick={generate}><RefreshCw style={{ width: 13, height: 13 }} />Retry</PrimaryButton></div>
          : (showProgress || isGenerating) && routes.length === 0 && allPages.length === 0 ? <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
              <div style={{ maxWidth: 480, width: "100%" }}><GenerationProgress active={true} versionStatus={selected?.status} moduleName="frontend-blueprint" onComplete={() => { setShowProgress(false); mutateVersions() }} /></div>
            </div>
          : (<>
            {/* Scrolls sideways on a phone; labels never wrap. */}
            <div style={{ display: "flex", borderBottom: `1px solid ${C.border}`, padding: "0 16px", backgroundColor: C.card, flexShrink: 0, overflowX: "auto", scrollbarWidth: "none" }}>
              {TABS.map(({ id, label, icon: Icon, count }) => <button key={id} onClick={() => setTab(id)} style={{ display: "flex", alignItems: "center", gap: 5, padding: "9px 13px", fontSize: 12, whiteSpace: "nowrap", flexShrink: 0, border: "none", background: "none", cursor: "pointer", fontWeight: tab === id ? 600 : 400, color: tab === id ? A : C.muted, borderBottom: `2px solid ${tab === id ? A : "transparent"}`, marginBottom: -1 }}><Icon style={{ width: 12, height: 12 }} />{label}{count != null && count > 0 && <span style={{ fontSize: 10, backgroundColor: tab === id ? `${A}15` : "var(--muted)", color: tab === id ? A : C.muted, padding: "1px 6px", borderRadius: 99, fontWeight: 600 }}>{count}</span>}</button>)}
            </div>

              <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>

                {/* KPI */}
                {(tab === "routes" || tab === "pages") && <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 10, marginBottom: 16 }}>
                  <Kpi label="Routes" value={routes.length} icon={Globe} color="#3b82f6" />
                  <Kpi label="Pages" value={enrichedPages.length} icon={FileCode2} color={A} />
                  <Kpi label="Components" value={allComponents.length} icon={Box} color="#a855f7" />
                  <Kpi label="Protected" value={protectedRoutes} icon={Lock} color="#f59e0b" />
                  <Kpi label="Admin" value={adminPages} icon={Shield} color="#a855f7" />
                  <Kpi label="P0 Critical" value={p0Pages} icon={Zap} color="#dc2626" />
                </div>}

                {/* ROUTES */}
                {tab === "routes" && <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {routeGroups.length > 0 ? routeGroups.map((rg: any) => { const gc = GC[rg.group] ?? A; const gr = routes.filter((r: any) => { if (rg.group === "(marketing)") return !r.auth && !r.path.startsWith("/app") && !r.path.startsWith("/admin"); if (rg.group === "(auth)") return !r.auth && ["login","signup","register","forgot","verify","auth"].some((k: string) => r.path.includes(k)); if (rg.group === "/app") return r.path.startsWith("/app"); if (rg.group === "/admin") return r.path.startsWith("/admin"); return false }); return <Sec key={rg.group} accent={gc}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}><span style={{ fontSize: 13, fontWeight: 700, color: gc, fontFamily: "monospace" }}>{rg.group}</span><span style={{ fontSize: 11, color: C.sub, flex: 1 }}>{rg.description}</span>{(rg.middleware ?? []).map((m: string) => <Tag key={m} label={m} color={gc} small />)}<span style={{ fontSize: 10, color: C.muted }}>{gr.length} routes</span></div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>{gr.map((r: any) => <div key={r.id} style={{ display: "grid", gridTemplateColumns: "240px 140px 70px 1fr", gap: 10, padding: "8px 12px", backgroundColor: "var(--bg)", borderRadius: 8, border: `1px solid ${C.border}`, alignItems: "center" }}><div style={{ display: "flex", alignItems: "center", gap: 6 }}><ChevronRight style={{ width: 10, height: 10, color: gc }} /><span style={{ fontSize: 12, fontWeight: 600, color: C.text, fontFamily: "monospace" }}>{r.path}</span></div><span style={{ fontSize: 11, color: C.sub }}>{r.layout ?? "—"}</span><div>{r.auth ? <Lock style={{ width: 12, height: 12, color: "#f59e0b" }} /> : <Unlock style={{ width: 12, height: 12, color: "#10b981" }} />}</div><div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>{(r.roles ?? []).map((role: string) => <Tag key={role} label={role} color={gc} small />)}</div></div>)}</div>
                  </Sec> }) : routes.map((r: any) => <div key={r.id} style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", display: "grid", gridTemplateColumns: "240px 140px 70px 1fr", gap: 10, alignItems: "center" }}><span style={{ fontSize: 12, fontWeight: 600, color: C.text, fontFamily: "monospace" }}>{r.path}</span><span style={{ fontSize: 11, color: C.sub }}>{r.layout ?? "—"}</span><div>{r.auth ? <Lock style={{ width: 12, height: 12, color: "#f59e0b" }} /> : <Unlock style={{ width: 12, height: 12, color: "#10b981" }} />}</div><div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>{(r.roles ?? []).map((role: string) => <Tag key={role} label={role} color={A} small />)}</div></div>)}
                  {routes.length === 0 && <p style={{ fontSize: 13, color: C.muted, padding: "32px 0", textAlign: "center" }}>No routes generated</p>}
                </div>}

                {/* PAGE SPECS */}
                {tab === "pages" && <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", gap: 14 }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {enrichedPages.map((p: any) => { const cat = CAT[p.pageCategory] ?? CAT["user-app"]; const pri = PRIORITY[p.priority] ?? PRIORITY.P1; return <button key={p.id} onClick={() => setSelectedPage(p)} style={{ textAlign: "left", padding: "9px 12px", borderRadius: 8, border: `1px solid ${selectedPage?.id === p.id ? A : C.border}`, backgroundColor: selectedPage?.id === p.id ? `${A}08` : C.card, cursor: "pointer", borderLeft: `3px solid ${cat.color}` }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 5 }}><p style={{ fontSize: 12, fontWeight: 600, color: selectedPage?.id === p.id ? A : C.text, flex: 1 }}>{p.name}</p><span style={{ fontSize: 8, fontWeight: 700, color: pri.text, backgroundColor: pri.bg, padding: "1px 5px", borderRadius: 4 }}>{p.priority}</span></div>
                      <p style={{ fontSize: 10, color: C.muted, marginTop: 2, fontFamily: "monospace" }}>{p.route}</p>
                    </button>})}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {!selectedPage && enrichedPages.length > 0 && <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 200 }}><p style={{ fontSize: 13, color: C.muted }}>Select a page to view its full specification</p></div>}
                    {selectedPage && <PageDetail page={enrichedPages.find((ep: any) => ep.id === selectedPage.id) ?? selectedPage} />}
                  </div>
                </div>}

                {/* COMPONENTS */}
                {tab === "components" && <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {sharedComponents.length > 0 && <Sec title={`Shared Components (${sharedComponents.length})`} accent="#a855f7"><div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{sharedComponents.map(([name, pages]) => <div key={name} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", backgroundColor: "var(--bg)", borderRadius: 6, border: `1px solid ${C.border}` }}><Layers style={{ width: 12, height: 12, color: "#a855f7" }} /><span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{name}</span><span style={{ fontSize: 10, color: C.muted }}>used in {pages.length} pages:</span><div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>{pages.map(pg => <Tag key={pg} label={pg} color="#a855f7" small />)}</div></div>)}</div></Sec>}
                  {layoutSystems.length > 0 && <Sec title="Layout Systems"><div style={{ display: "flex", flexDirection: "column", gap: 10 }}>{layoutSystems.map((ls: any, i: number) => <div key={i} style={{ padding: "10px 12px", backgroundColor: "var(--bg)", borderRadius: 8, border: `1px solid ${C.border}` }}><div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}><Layers style={{ width: 14, height: 14, color: A }} /><p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{ls.name}</p></div><p style={{ fontSize: 12, color: C.sub, marginBottom: 6 }}>{ls.description}</p>{ls.structure && <p style={{ fontSize: 11, color: C.muted, fontStyle: "italic", marginBottom: 4 }}>Structure: {ls.structure}</p>}{ls.responsive && <p style={{ fontSize: 11, color: C.muted }}>Responsive: {ls.responsive}</p>}{labels(ls.components).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 8 }}>{labels(ls.components).map((c, ci) => <Tag key={ci} label={c} color={A} small />)}</div>}</div>)}</div></Sec>}
                  <Sec title="All Components by Page">{enrichedPages.map((p: any) => { const comps = Array.isArray(p.components) ? p.components : []; if (!comps.length) return null; return <div key={p.id} style={{ marginBottom: 16 }}><p style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 8 }}>{p.name} <span style={{ fontFamily: "monospace", fontWeight: 400 }}>{p.route}</span></p><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 7 }}>{comps.map((c: any, ci: number) => { const ct = CT[c.type] ?? { bg: "#f4f4f5", text: "#52525b" }; return <div key={ci} style={{ padding: "8px 10px", backgroundColor: ct.bg, borderRadius: 7, border: `1px solid ${ct.text}20` }}><p style={{ fontSize: 12, fontWeight: 600, color: ct.text }}>{c.name}</p><p style={{ fontSize: 10, color: ct.text, opacity: 0.7, marginTop: 1 }}>{c.type}</p></div>})}</div></div>})}</Sec>
                  {stateManagement && <Sec title="State Management"><p style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 8 }}>{stateManagement.approach}</p><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>{stateManagement.globalState && <div><p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", marginBottom: 6 }}>Global State</p>{(Array.isArray(stateManagement.globalState) ? stateManagement.globalState : []).map((s: string, i: number) => <div key={i} style={{ display: "flex", gap: 6, fontSize: 12, color: C.sub, marginBottom: 4 }}><span style={{ color: "#FF9A35" }}>•</span>{s}</div>)}</div>}{stateManagement.serverState && <div><p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", marginBottom: 6 }}>Server State</p>{(Array.isArray(stateManagement.serverState) ? stateManagement.serverState : []).map((s: string, i: number) => <div key={i} style={{ display: "flex", gap: 6, fontSize: 12, color: C.sub, marginBottom: 4 }}><span style={{ color: A }}>•</span>{s}</div>)}</div>}</div>{stateManagement.notes && <p style={{ fontSize: 12, color: C.muted, marginTop: 10, lineHeight: 1.6 }}>{stateManagement.notes}</p>}</Sec>}
                </div>}

                {/* DESIGN SYSTEM */}
                {tab === "visuals" && <VisualsTab projectId={projectId} />}

                {tab === "design" && <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {isTemplateDesign && <Sec title="This palette is not your product's">
                    <p style={{ fontSize: 13, color: C.text, lineHeight: 1.6, marginBottom: 10 }}>
                      This blueprint was made by an older version of the generator, which copied PlanMySaaS&apos;s own orange-on-black palette and Inter type into every product. It was never chosen for your users. Regenerate the blueprint to get a design system decided from your audience, category and competitors.
                    </p>
                    <PrimaryButton onClick={generate}><RefreshCw style={{ width: 13, height: 13 }} />Regenerate blueprint</PrimaryButton>
                  </Sec>}
                  <ContrastReportCard report={contrastReport} />
                  {designSystem ? (<>
                    <DesignBriefCard brief={designSystem.brief} />
                    {designSystem.colors && <Sec title="Color Palette">
                      {/* Render any color group that has numeric shade keys (50-900) as a scale strip */}
                      {Object.entries(designSystem.colors).map(([scaleName, scaleVal]: [string, any]) => {
                        if (!scaleVal || typeof scaleVal !== "object") return null
                        const entries = Object.entries(scaleVal)
                        // Check if it's a numeric shade scale (has keys like "50", "100", etc.)
                        const isShadeScale = entries.length >= 3 && entries.some(([k]) => /^\d+$/.test(k))
                        if (!isShadeScale) return null
                        // Sort by numeric key
                        const sorted = entries.filter(([k]) => /^\d+$/.test(k)).sort(([a], [b]) => parseInt(a) - parseInt(b))
                        if (sorted.length === 0) return null
                        return <div key={scaleName} style={{ marginBottom: 16 }}>
                          <p style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "capitalize", marginBottom: 8 }}>{scaleName}</p>
                          <div style={{ display: "flex", borderRadius: 8, overflow: "hidden" }}>
                            {sorted.map(([shade, hex]) => {
                              if (typeof hex !== "string") return null
                              return <div key={shade} style={{ flex: 1, padding: "16px 4px 8px", backgroundColor: hex, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                                <span style={{ fontSize: 8, fontWeight: 700, color: parseInt(shade) > 400 ? "#fff" : "#000", opacity: 0.7 }}>{shade}</span>
                                <span style={{ fontSize: 7, fontFamily: "monospace", color: parseInt(shade) > 400 ? "#fff" : "#000", opacity: 0.5 }}>{hex}</span>
                              </div>
                            })}
                          </div>
                        </div>
                      })}
                      {/* Render named color groups (background, surface, border, text) as swatch grids */}
                      {(() => {
                        const namedGroups = Object.entries(designSystem.colors).filter(([, v]: [string, any]) => {
                          // Single colours (background, surface, border, text roles)
                          // render as swatches — they used to be dropped right here.
                          if (typeof v === "string") return true
                          if (!v || typeof v !== "object") return false
                          return !Object.keys(v).some(k => /^\d+$/.test(k))
                        })
                        if (namedGroups.length === 0) return null
                        return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10 }}>
                          {namedGroups.map(([groupName, groupVal]: [string, any]) => {
                            if (typeof groupVal === "string") {
                              return <div key={groupName} style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: 12 }}>
                                <div style={{ width: "100%", height: 32, backgroundColor: groupVal, borderRadius: 6, marginBottom: 6, border: "1px solid var(--border)" }} />
                                <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "capitalize" }}>{groupName}</p>
                                <p style={{ fontSize: 11, fontFamily: "monospace", color: C.text }}>{groupVal}</p>
                              </div>
                            }
                            if (typeof groupVal === "object") {
                              return <div key={groupName} style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: 12 }}>
                                <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "capitalize", marginBottom: 8 }}>{groupName}</p>
                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                  {Object.entries(groupVal).map(([k, v]) => {
                                    if (typeof v !== "string") return null
                                    return <div key={k} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                      <div style={{ width: 24, height: 24, borderRadius: 4, backgroundColor: v, border: "1px solid var(--border)", flexShrink: 0 }} />
                                      <span style={{ fontSize: 10, color: C.sub }}>{k}</span>
                                      <span style={{ fontSize: 9, fontFamily: "monospace", color: C.muted, marginLeft: "auto" }}>{v}</span>
                                    </div>
                                  })}
                                </div>
                              </div>
                            }
                            return null
                          })}
                        </div>
                      })()}
                    </Sec>}
                    {designSystem.typography && <Sec title="Typography">
                      {designSystem.typography.fontFamily && <div style={{ display: "flex", gap: 16, marginBottom: 14 }}>{Object.entries(designSystem.typography.fontFamily).map(([role, font]) => <div key={role} style={{ padding: "8px 12px", backgroundColor: "var(--bg)", borderRadius: 6, border: `1px solid ${C.border}` }}><p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", marginBottom: 3 }}>{role}</p><p style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{font as string}</p></div>)}</div>}
                      {Array.isArray(designSystem.typography.scale) && <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{designSystem.typography.scale.map((t: any) => <div key={t.token} style={{ display: "flex", alignItems: "baseline", gap: 12, padding: "6px 10px", backgroundColor: "var(--bg)", borderRadius: 6, border: `1px solid ${C.border}` }}><span style={{ fontSize: Math.min(parseInt(t.size) || 14, 28), fontWeight: t.weight ?? 400, color: C.text, minWidth: 100, fontFamily: /^h\d/.test(String(t.token)) ? designSystem.typography?.fontFamily?.heading : designSystem.typography?.fontFamily?.body }}>{t.token}</span><span style={{ fontSize: 10, color: C.muted, fontFamily: "monospace" }}>{t.size}</span><span style={{ fontSize: 10, color: C.muted }}>w{t.weight}</span><span style={{ fontSize: 10, color: C.muted }}>lh {t.lineHeight}</span></div>)}</div>}
                    </Sec>}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                      {designSystem.spacing && <Sec title="Spacing"><p style={{ fontSize: 11, color: C.muted, marginBottom: 8 }}>Base: {designSystem.spacing.unit}px</p>{Array.isArray(designSystem.spacing.scale) && <div style={{ display: "flex", alignItems: "flex-end", gap: 4 }}>{designSystem.spacing.scale.map((v: number) => <div key={v} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}><div style={{ width: 16, height: Math.max(4, v * 0.6), backgroundColor: A, borderRadius: 2, opacity: 0.6 }} /><span style={{ fontSize: 8, color: C.muted }}>{v}</span></div>)}</div>}</Sec>}
                      {designSystem.borderRadius && <Sec title="Border Radius"><div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{Object.entries(designSystem.borderRadius).map(([t, v]) => <div key={t} style={{ textAlign: "center" }}><div style={{ width: 40, height: 40, border: `2px solid ${A}`, borderRadius: v as string, marginBottom: 4 }} /><p style={{ fontSize: 9, fontWeight: 600, color: C.muted }}>{t}</p></div>)}</div></Sec>}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                      {designSystem.shadows && <Sec title="Shadows"><div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{Object.entries(designSystem.shadows).map(([t, v]) => <div key={t} style={{ display: "flex", alignItems: "center", gap: 10 }}><div style={{ width: 40, height: 28, backgroundColor: C.card, borderRadius: 6, boxShadow: v as string }} /><div><p style={{ fontSize: 10, fontWeight: 600, color: C.text }}>{t}</p><p style={{ fontSize: 9, fontFamily: "monospace", color: C.muted }}>{(v as string).substring(0, 40)}</p></div></div>)}</div></Sec>}
                      {designSystem.animations && <Sec title="Animations">{designSystem.animations.duration && <div style={{ marginBottom: 10 }}><p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", marginBottom: 5 }}>Duration</p><div style={{ display: "flex", gap: 8 }}>{Object.entries(designSystem.animations.duration).map(([t, v]) => <div key={t} style={{ padding: "4px 10px", backgroundColor: "var(--bg)", borderRadius: 5, border: `1px solid ${C.border}` }}><span style={{ fontSize: 10, fontWeight: 600, color: C.text }}>{t}: </span><span style={{ fontSize: 10, fontFamily: "monospace", color: A }}>{v as string}</span></div>)}</div></div>}{designSystem.animations.easing && <div><p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", marginBottom: 5 }}>Easing</p>{Object.entries(designSystem.animations.easing).map(([t, v]) => <p key={t} style={{ fontSize: 10, color: C.sub, marginBottom: 3 }}><span style={{ fontWeight: 600 }}>{t}:</span> <span style={{ fontFamily: "monospace" }}>{v as string}</span></p>)}</div>}</Sec>}
                    </div>
                    {Array.isArray(designSystem.componentTokens) && designSystem.componentTokens.length > 0 && <Sec title="Component Tokens"><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>{designSystem.componentTokens.map((comp: any, i: number) => <div key={i} style={{ padding: "10px 12px", backgroundColor: "var(--bg)", borderRadius: 8, border: `1px solid ${C.border}` }}><div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}><Code2 style={{ width: 13, height: 13, color: A }} /><p style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{comp.component ?? comp.name}</p></div>{labels(comp.variants).length > 0 && <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 4 }}>{labels(comp.variants).map((v, vi) => <Tag key={`${v}-${vi}`} label={v} color={A} small />)}</div>}{labels(comp.sizes).length > 0 && <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 4 }}>{labels(comp.sizes).map((s, si) => <Tag key={`${s}-${si}`} label={s} color="#3b82f6" small />)}</div>}{comp.notes && <p style={{ fontSize: 11, color: C.muted }}>{comp.notes}</p>}</div>)}</div></Sec>}
                    {!designSystem.colors && designSystem.colorPrimary && <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>{[{ l: "Primary", v: designSystem.colorPrimary }, { l: "Background", v: designSystem.colorBg }, { l: "Card", v: designSystem.colorCard }, { l: "Border", v: designSystem.colorBorder }].map(({ l, v }) => <div key={l} style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14 }}><div style={{ width: "100%", height: 40, backgroundColor: v, borderRadius: 6, marginBottom: 8, border: "1px solid var(--border)" }} /><p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase" }}>{l}</p><p style={{ fontSize: 12, fontFamily: "monospace", color: C.text, marginTop: 3 }}>{v}</p></div>)}</div>}
                  </>) : <div style={{ textAlign: "center", padding: "40px 0" }}><p style={{ fontSize: 13, color: C.muted }}>Design system not available</p></div>}
                </div>}

              </div>
          </>)}
        </div>
      </div>
    </div>
  )
}
