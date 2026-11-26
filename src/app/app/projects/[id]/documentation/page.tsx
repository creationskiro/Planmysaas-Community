"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  FileText, Play, Loader2, CheckCircle2, XCircle,
  Clock, RefreshCw, BookOpen, Code2, Wrench, UserCheck,
  ChevronRight, Copy, Check, Layers, ListChecks, PackageOpen, Terminal,
  Printer, Download, Target, DollarSign, Shield, Users, Map, Search,
  TrendingUp, Rocket, Sparkles, FileDown, GitCompare,
  ThumbsUp, ThumbsDown, ExternalLink, MoreHorizontal,
} from "lucide-react"
import { downloadDocx } from "@/lib/documentation/docx-export"
import { DiffModal } from "@/components/documentation/diff-modal"
import { FeedbackModal } from "@/components/documentation/feedback-modal"
import { GenerationProgress } from "@/components/generation/generation-progress"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"
import { SectionToolbar } from "@/components/documentation/section-toolbar"
import { normaliseError, type GenerateError } from "@/hooks/use-generate-stage"
import { DepErrorBanner } from "@/components/shared/dep-error-banner"
import { confirmAction } from "@/components/shared/confirm-dialog"
import { toast } from "@/lib/toast"

// ── Tokens ────────────────────────────────────────────────────────────────────
const C = {
  bg: "var(--bg)", card: "var(--card)", border: "var(--border)",
  text: "var(--fg)", sub: "var(--muted-fg)", label: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: "#FF7A00", sidebar: "var(--muted)",
}

// Professional font stack — Inter (primary), Roboto, SF Pro, system fallback
const DOC_FONT = "'Inter', 'Roboto', 'SF Pro Text', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
const DOC_FONT_HEADING = "'Inter', 'Roboto', 'SF Pro Display', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"

const DOC_TYPES = [
  // Business Documents
  { id: "business-plan",  label: "Business Plan",       icon: BookOpen,    color: "#FF7A00", desc: "Full business plan with market analysis" },
  { id: "pitch-deck",     label: "Pitch Deck",          icon: Rocket,      color: "#8b5cf6", desc: "Slide-by-slide pitch deck content" },
  { id: "competitive",    label: "Competitive",         icon: Target,      color: "#ef4444", desc: "Deep competitor analysis report" },
  { id: "investor",       label: "Investor",            icon: TrendingUp,  color: "#10b981", desc: "Investor summary one-pager" },
  { id: "gtm-plan",       label: "GTM Plan",            icon: Map,         color: "#f59e0b", desc: "Go-to-market strategy" },
  { id: "pricing",        label: "Pricing",             icon: DollarSign,  color: "#06b6d4", desc: "Pricing tiers & strategy" },
  { id: "revenue-model",  label: "Revenue",             icon: TrendingUp,  color: "#16a34a", desc: "Revenue model & projections" },
  { id: "risk-register",  label: "Risk Register",       icon: Shield,      color: "#dc2626", desc: "Formal risk assessment" },
  { id: "stakeholder",    label: "Stakeholder",         icon: Users,       color: "#FF9A35", desc: "Non-technical board report" },
  { id: "product-roadmap",label: "Roadmap",             icon: Map,         color: "#3b82f6", desc: "Product roadmap document" },
  { id: "user-research",  label: "User Research",       icon: Search,      color: "#ec4899", desc: "Personas & research brief" },
  // Technical Documents
  { id: "prd",            label: "PRD",                 icon: BookOpen,    color: "#f97316", desc: "Product requirements" },
  { id: "onboarding",     label: "Onboarding",          icon: UserCheck,   color: "#14b8a6", desc: "User getting-started guide" },
  { id: "features",       label: "Features",            icon: ListChecks,  color: "#FF7A00", desc: "Per-feature documentation" },
  { id: "architecture",   label: "Architecture",        icon: Layers,      color: "#6366f1", desc: "System architecture docs" },
  { id: "technical",      label: "Technical",           icon: Wrench,      color: "#f59e0b", desc: "Technical specification" },
  { id: "api",            label: "API Ref",             icon: Code2,       color: "#06b6d4", desc: "API endpoint reference" },
  { id: "handoff",        label: "Handoff",             icon: PackageOpen, color: "#FF9A35", desc: "Developer handoff guide" },
  { id: "developer",      label: "Dev Notes",           icon: Terminal,    color: "#8b5cf6", desc: "Implementation notes" },
]

const CONFIDENTIAL_DOC_TYPES = new Set([
  "business-plan", "pitch-deck", "investor", "competitive",
  "gtm-plan", "pricing", "revenue-model", "risk-register",
  "stakeholder", "product-roadmap", "user-research",
])

function isConfidentialDocType(type: string) {
  return CONFIDENTIAL_DOC_TYPES.has(type)
}

function DocTypeCard({ dt, selected, onSelect, generating }: any) {
  const Icon = dt.icon
  return (
    <button onClick={() => onSelect(dt.id)} style={{
      width: "100%", textAlign: "left", padding: "11px 13px", borderRadius: 9, cursor: "pointer",
      border: `1px solid ${selected === dt.id ? dt.color : C.border}`,
      backgroundColor: selected === dt.id ? `${dt.color}08` : C.card,
      display: "flex", alignItems: "center", gap: 10, transition: "all 0.12s",
    }}>
      <div style={{ width: 32, height: 32, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: `${dt.color}15`, flexShrink: 0 }}>
        <Icon style={{ width: 15, height: 15, color: dt.color }} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 12, fontWeight: 700, color: selected === dt.id ? dt.color : C.text }}>{dt.label}</p>
        <p style={{ fontSize: 10, color: C.muted, marginTop: 1 }}>{dt.desc}</p>
      </div>
      {generating === dt.id && <Loader2 style={{ width: 12, height: 12, color: dt.color, flexShrink: 0 }} className="animate-spin" />}
    </button>
  )
}

function StatusBadge({ status }: { status: string }) {
  const map: any = {
    complete:   { icon: CheckCircle2, color: "#16a34a", label: "Done" },
    generating: { icon: Loader2,      color: C.accent,    label: "Generating…" },
    failed:     { icon: XCircle,      color: "#dc2626", label: "Failed" },
  }
  const s = map[status] ?? map.failed
  const Icon = s.icon
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: s.color }}>
      <Icon style={{ width: 12, height: 12 }} className={status === "generating" ? "animate-spin" : ""} />
      {s.label}
    </span>
  )
}

// ── Content renderer ─────────────────────────────────────────────────────────
function renderContent(content: string) {
  const lines = content.split("\n")
  const elements: React.ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // Blank line → spacer
    if (!line.trim()) { elements.push(<div key={i} style={{ height: 6 }} />); i++; continue }

    // Detect inline JSON object — wrap in code block
    const trimmed = line.trim()
    if ((trimmed.startsWith("{") || trimmed.startsWith("[")) && (trimmed.endsWith("}") || trimmed.endsWith("]"))) {
      try {
        const pretty = JSON.stringify(JSON.parse(trimmed), null, 2)
        elements.push(
          <pre key={i} style={{ fontSize: 11.5, fontFamily: "monospace", background: "var(--bg)", border: "1px solid var(--border)", padding: "10px 14px", borderRadius: 8, overflowX: "auto", color: "var(--muted-fg)", lineHeight: 1.6, margin: "6px 0" }}>
            {pretty}
          </pre>
        )
        i++; continue
      } catch { /* not valid JSON — fall through */ }
    }

    // Markdown headers
    if (line.startsWith("### ")) { elements.push(<h5 key={i} style={{ fontSize: 12, fontWeight: 700, color: C.text, margin: "14px 0 4px", textTransform: "uppercase", letterSpacing: "0.04em" }}>{line.slice(4)}</h5>); i++; continue }
    if (line.startsWith("## "))  { elements.push(<h4 key={i} style={{ fontSize: 13, fontWeight: 700, color: C.text, margin: "16px 0 5px" }}>{line.slice(3)}</h4>); i++; continue }
    if (line.startsWith("# "))   { elements.push(<h3 key={i} style={{ fontSize: 14, fontWeight: 800, color: C.accent, margin: "18px 0 6px" }}>{line.slice(2)}</h3>); i++; continue }

    // Bullet list — gather consecutive bullet lines
    if (line.startsWith("- ") || line.startsWith("• ")) {
      const bullets: string[] = []
      while (i < lines.length && (lines[i].startsWith("- ") || lines[i].startsWith("• "))) {
        bullets.push(lines[i].replace(/^[-•] /, ""))
        i++
      }
      elements.push(
        <ul key={`ul-${i}`} style={{ margin: "4px 0 8px", paddingLeft: 0, listStyle: "none" }}>
          {bullets.map((b, bi) => (
            <li key={bi} style={{ display: "flex", gap: 8, marginBottom: 4 }}>
              <span style={{ color: C.accent, flexShrink: 0, marginTop: 2 }}>•</span>
              <span style={{ fontSize: 13, color: C.sub, lineHeight: 1.65 }}>{renderInline(b)}</span>
            </li>
          ))}
        </ul>
      )
      continue
    }

    // Numbered list — gather consecutive
    if (/^\d+\.\s/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s/, ""))
        i++
      }
      elements.push(
        <ol key={`ol-${i}`} style={{ margin: "4px 0 8px", paddingLeft: 0, listStyle: "none" }}>
          {items.map((item, ii) => (
            <li key={ii} style={{ display: "flex", gap: 10, marginBottom: 5 }}>
              <span style={{ color: C.accent, flexShrink: 0, fontSize: 12, fontWeight: 700, minWidth: 20 }}>{ii + 1}.</span>
              <span style={{ fontSize: 13, color: C.sub, lineHeight: 1.65 }}>{renderInline(item)}</span>
            </li>
          ))}
        </ol>
      )
      continue
    }

    // Inline code block (backtick-wrapped)
    if (trimmed.startsWith("`") && trimmed.endsWith("`") && trimmed.length > 2) {
      elements.push(
        <code key={i} style={{ display: "inline-block", fontSize: 12, fontFamily: "monospace", background: "var(--muted)", padding: "2px 8px", borderRadius: 5, color: "#FF9A35", marginBottom: 4 }}>{trimmed.replace(/`/g, "")}</code>
      )
      i++; continue
    }

    // Plain paragraph
    elements.push(<p key={i} style={{ fontSize: 13, color: C.sub, lineHeight: 1.7, marginBottom: 4 }}>{renderInline(line)}</p>)
    i++
  }

  return elements
}

// Render inline bold (`**text**`) and inline code (`` `text` ``)
function renderInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i} style={{ fontWeight: 700, color: C.text }}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={i} style={{ fontSize: 11.5, fontFamily: "monospace", background: "var(--muted)", padding: "1px 5px", borderRadius: 4, color: "#FF9A35" }}>{part.slice(1, -1)}</code>
    }
    return part
  })
}

// Section card — expanded by default, collapsible
function DocSection({ section, defaultOpen = true }: { section: any; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const [copied, setCopied] = useState(false)

  const copy = () => {
    navigator.clipboard.writeText(section.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
      {/* Header — click to collapse */}
      <div
        onClick={() => setOpen(o => !o)}
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", backgroundColor: "var(--card)", cursor: "pointer", userSelect: "none" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <ChevronRight style={{ width: 13, height: 13, color: C.accent, transform: open ? "rotate(90deg)" : "rotate(0deg)", transition: "transform 0.15s" }} />
          <h3 style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{section.title}</h3>
        </div>
        <button
          onClick={e => { e.stopPropagation(); copy() }}
          title="Copy section"
          style={{ display: "flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 6, border: `1px solid ${C.border}`, background: "none", cursor: "pointer", fontSize: 11, color: copied ? "#16a34a" : C.label }}
        >
          {copied ? <Check style={{ width: 11, height: 11 }} /> : <Copy style={{ width: 11, height: 11 }} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {/* Content — shown when open */}
      {open && (
        <div style={{ padding: "14px 18px 18px" }}>
          {renderContent(section.content)}
        </div>
      )}
    </div>
  )
}

// ── More-menu dropdown (overflow actions) ─────────────────────────────────────
function MoreMenu({ items }: { items: { icon: any; label: string; onClick: () => void; divider?: boolean }[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    if (open) document.addEventListener("mousedown", close)
    return () => document.removeEventListener("mousedown", close)
  }, [open])
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        onClick={() => setOpen((o) => !o)}
        title="More actions"
        style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          width: 30, height: 30, borderRadius: 7,
          border: `1px solid ${open ? "#FF7A00" : "var(--border)"}`,
          background: "var(--card)", cursor: "pointer",
          color: open ? "#FF7A00" : "var(--muted-fg)",
        }}
      >
        <MoreHorizontal style={{ width: 14, height: 14 }} />
      </button>
      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 50,
          minWidth: 180, background: "var(--card)", border: "1px solid var(--border)",
          borderRadius: 10, padding: 6, boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
        }}>
          {items.map((item, i) => {
            const Icon = item.icon
            return (
              <div key={i}>
                {item.divider && <div style={{ height: 1, background: "var(--border)", margin: "4px 0" }} />}
                <button
                  onClick={() => { setOpen(false); item.onClick() }}
                  style={{
                    display: "flex", alignItems: "center", gap: 9,
                    width: "100%", padding: "7px 10px", borderRadius: 6,
                    border: "none", background: "transparent", cursor: "pointer",
                    fontSize: 12, fontWeight: 500, color: "var(--fg)", textAlign: "left",
                  }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "var(--muted)" }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "transparent" }}
                >
                  <Icon style={{ width: 13, height: 13, color: "var(--muted-fg)", flexShrink: 0 }} />
                  {item.label}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Mermaid diagram renderer ──────────────────────────────────────────────────
// Uses the mermaid lib to render flowcharts, sequence, class, ER, gantt, etc.
// as SVG inline. Client-only; the print/PDF path will render the raw source
// as a code block (fine — most diagrams are readable as text).
function MermaidBlock({ source }: { source: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [err, setErr] = useState<string | null>(null)
  const id = useRef(`mmd-${Math.random().toString(36).slice(2, 9)}`)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const mermaid = (await import("mermaid")).default
        const isDark = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim().startsWith("#0") ||
                       getComputedStyle(document.documentElement).getPropertyValue("--bg").trim().startsWith("#1")
        mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? "dark" : "neutral",
          themeVariables: {
            primaryColor: "#FF7A00",
            primaryBorderColor: "#FF7A00",
            lineColor: isDark ? "#9ca3af" : "#6b7280",
            fontFamily: DOC_FONT,
          },
          securityLevel: "strict", // security audit 2026-10-14: "loose" allowed script/HTML injection via diagram text
        })
        const { svg } = await mermaid.render(id.current, source)
        if (!cancelled && ref.current) {
          ref.current.innerHTML = svg
          // Mermaid scales the diagram down to the box. On a phone a big ER
          // diagram became 15px-wide labels; below 640px it now keeps its
          // size (up to 640) and the block scrolls sideways.
          const el = ref.current.querySelector("svg")
          const natural = parseFloat(el?.style.maxWidth ?? "")
          if (el && Number.isFinite(natural)) el.style.minWidth = `${Math.min(natural, 640)}px`
        }
      } catch (e: any) {
        if (!cancelled) setErr(e?.message ?? "Diagram render failed")
      }
    })()
    return () => { cancelled = true }
  }, [source])

  if (err) {
    return (
      <div style={{ margin: "14px 0", padding: "12px 14px", border: "1px dashed var(--border)", borderRadius: 8, background: "var(--muted)" }}>
        <p style={{ fontSize: 11, color: "var(--muted-fg)", marginBottom: 6, fontFamily: DOC_FONT_HEADING, textTransform: "uppercase", letterSpacing: "0.08em" }}>Diagram source (render failed)</p>
        <pre style={{ fontSize: 11.5, fontFamily: "'JetBrains Mono', monospace", color: "var(--fg)", whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{source}</pre>
      </div>
    )
  }

  return (
    <div
      ref={ref}
      className="mermaid-block"
      style={{
        margin: "16px 0", padding: "14px",
        border: "1px solid var(--border)", borderRadius: 10,
        background: "var(--card)",
        overflowX: "auto", textAlign: "center",
      }}
    />
  )
}

// ── Doc Health Score ──────────────────────────────────────────────────────────
// Heuristic quality signal: does the doc follow the consulting-grade structure
// (cover, exec summary, TOC, recommendations, confidence tags, visuals, glossary)?
// Pure client-side — no LLM cost. Used as a toolbar badge + hover checklist.
function computeDocHealth(doc: any): { score: number; total: number; checks: { id: string; label: string; pass: boolean }[] } {
  const sections: any[] = doc?.sections ?? []
  const titles = sections.map((s) => (s.title ?? "").toLowerCase())
  const joined = sections.map((s) => s.content ?? "").join("\n\n")

  const has = (regex: RegExp | string, target: string | string[] = joined) => {
    const arr = Array.isArray(target) ? target : [target]
    return arr.some((t) => (typeof regex === "string" ? t.includes(regex) : regex.test(t)))
  }

  const checks: { id: string; label: string; pass: boolean }[] = [
    { id: "overview",  label: "Document Overview section",        pass: has(/document\s+overview|overview/i, titles) },
    { id: "summary",   label: "Executive Summary section",        pass: has(/executive\s+summary/i, titles) },
    { id: "toc",       label: "Table of Contents",                 pass: has(/contents|table of contents/i, titles) },
    { id: "recs",      label: "Recommendation blocks",             pass: /\*\*Recommendation:\*\*/i.test(joined) },
    { id: "confidence",label: "Confidence tags on numbers",        pass: /\[(Input|Assumption|Benchmark|TBD)\]/.test(joined) },
    { id: "visuals",   label: "Tables or charts used",             pass: /(^\|[^\n]+\|\s*\n\|[\s\-:|]+\|)|```chart/m.test(joined) },
    { id: "glossary",  label: "Glossary & Acronyms section",       pass: has(/glossary|acronym/i, titles) },
    { id: "length",    label: "Substantive content (8+ sections)", pass: sections.length >= 8 },
  ]

  const passed = checks.filter((c) => c.pass).length
  return { score: passed, total: checks.length, checks }
}

function HealthBadge({ doc }: { doc: any }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    if (open) document.addEventListener("mousedown", close)
    return () => document.removeEventListener("mousedown", close)
  }, [open])
  const { score, total, checks } = computeDocHealth(doc)
  const pct = (score / total) * 100
  const color = pct >= 85 ? "#16a34a" : pct >= 60 ? "#f59e0b" : "#dc2626"
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        onClick={() => setOpen((o) => !o)}
        title="Document health — click for details"
        style={{
          display: "flex", alignItems: "center", gap: 6,
          padding: "6px 11px", borderRadius: 7, border: `1px solid var(--border)`,
          background: "var(--card)", cursor: "pointer",
          fontSize: 11.5, fontWeight: 600, color: "var(--fg)",
        }}
      >
        <span style={{ width: 7, height: 7, borderRadius: "50%", background: color, display: "inline-block" }} />
        Health {score}/{total}
      </button>
      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 50,
          width: 260, background: "var(--card)", border: "1px solid var(--border)",
          borderRadius: 10, padding: "10px 12px", boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
        }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Quality checks</p>
          {checks.map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 12 }}>
              {c.pass
                ? <CheckCircle2 style={{ width: 13, height: 13, color: "#16a34a", flexShrink: 0 }} />
                : <XCircle style={{ width: 13, height: 13, color: "#dc2626", flexShrink: 0 }} />}
              <span style={{ color: c.pass ? "var(--fg)" : "var(--muted-fg)" }}>{c.label}</span>
            </div>
          ))}
          {score < total && (
            <p style={{ fontSize: 10.5, color: "var(--muted-fg)", marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--border)", lineHeight: 1.5 }}>
              Run <strong>Polish</strong> to fix missing items automatically.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

// ── Responsive hook ──────────────────────────────────────────────────────────
function useWindowWidth() {
  const [width, setWidth] = useState(typeof window !== "undefined" ? window.innerWidth : 1200)
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])
  return width
}

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function DocumentationPage() {
  const params = useParams()
  const projectId = params?.id as string
  const screenWidth = useWindowWidth()
  const isMobile = screenWidth < 768
  const isTablet = screenWidth < 1025

  const { data: docs = [], mutate: mutateDocs } = useProjectApi(projectId, "documentation")
  // Auto-refresh on Nova task complete.
  useNovaTaskEvents(projectId, [], { onComplete: () => { void mutateDocs() } })
  const [selectedDoc, setSelectedDoc]   = useState<any>(null)
  const [selectedType, setSelectedType] = useState("prd")
  const [generatingType, setGeneratingType] = useState<string | null>(null)
  const [showProgress, setShowProgress] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [genError, setGenError] = useState<GenerateError | null>(null)
  const clearGenError = useCallback(() => setGenError(null), [])
  const [currentUserId, setCurrentUserId] = useState<string | undefined>()
  const didInitialSelect = useRef(false)

  useEffect(() => {
    fetch("/api/auth/me").then(r => r.ok ? r.json() : null).then(u => {
      if (u?.id) setCurrentUserId(u.id)
    }).catch(() => {})
  }, [])

  const updateSectionLocal = useCallback((sectionId: string, newContent: string, newTitle?: string) => {
    setSelectedDoc((prev: any) => {
      if (!prev) return prev
      return {
        ...prev,
        sections: (prev.sections ?? []).map((s: any) =>
          s.id === sectionId ? { ...s, content: newContent, ...(newTitle ? { title: newTitle } : {}) } : s
        ),
      }
    })
    mutateDocs()
  }, [mutateDocs])

  const selectDoc = useCallback((doc: any) => {
    setSelectedDoc(doc)
    setSelectedType(doc.type)
  }, [])

  // Auto-select on initial load only — prefer a complete doc, then sync selectedType to it.
  // After first run, user's tab clicks control the view; empty tabs stay empty.
  useEffect(() => {
    if (didInitialSelect.current) return
    if (docs.length === 0) return
    const complete = docs.find((d: any) => d.status === "complete") ?? docs[0]
    setSelectedDoc(complete)
    setSelectedType(complete.type)
    didInitialSelect.current = true
  }, [docs])

  // Poll while any doc is generating (regular generation OR polish). Also
  // keeps the currently-viewed doc in sync so newly-arrived sections and
  // status changes (e.g. polish completes) reflect in the UI.
  useEffect(() => {
    const hasGenerating = docs.some((d: any) => d.status === "generating")
    if (!hasGenerating) return
    const t = setInterval(async () => {
      const fresh = await mutateDocs()
      // Always re-sync the currently selected doc so its status + sections
      // stay current — fixes polish ending with stale (empty) view.
      if (fresh && selectedDoc?.id) {
        const updated = fresh.find((d: any) => d.id === selectedDoc.id)
        if (updated) setSelectedDoc(updated)
      }
      if (fresh && !fresh.some((d: any) => d.status === "generating")) {
        setGeneratingType(null)
        const completed = fresh.find((d: any) => d.status === "complete" && d.type === generatingType)
        if (completed) setSelectedDoc(completed)
      }
    }, 1500)
    return () => clearInterval(t)
  }, [docs, mutateDocs, generatingType, selectedDoc?.id])

  const generate = async (type: string) => {
    if (generatingType) return
    setGeneratingType(type)
    setShowProgress(true)
    setErrorMessage(null)
    setGenError(null)
    try {
      // Use the streaming endpoint — sections arrive section-by-section via SSE.
      const res = await fetch(`/api/projects/${projectId}/documentation/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      })
      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}))
        if ([400, 402, 403, 409, 422].includes(res.status)) {
          setGenError(normaliseError(res.status, errData))
        } else {
          setErrorMessage(errData?.error ?? `Server error ${res.status}`)
        }
        return
      }

      // Local working doc — mutated as sections stream in
      let liveDoc: any = null

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buf = ""

      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })

        // SSE frames separated by \n\n
        let sep
        while ((sep = buf.indexOf("\n\n")) !== -1) {
          const frame = buf.slice(0, sep)
          buf = buf.slice(sep + 2)
          const line = frame.startsWith("data: ") ? frame.slice(6) : frame
          if (!line.trim()) continue
          try {
            const evt = JSON.parse(line)
            if (evt.type === "doc") {
              liveDoc = { ...evt.doc, sections: [] }
              setSelectedDoc(liveDoc)
              setShowProgress(false)
              // Optimistically add to cached list
              await mutateDocs()
            } else if (evt.type === "section" && liveDoc) {
              liveDoc = { ...liveDoc, sections: [...(liveDoc.sections ?? []), evt.section] }
              setSelectedDoc(liveDoc)
            } else if (evt.type === "done" && liveDoc) {
              liveDoc = { ...liveDoc, status: "complete" }
              setSelectedDoc(liveDoc)
              await mutateDocs()
            } else if (evt.type === "error") {
              setErrorMessage(evt.message ?? "Streaming failed")
            }
          } catch { /* ignore malformed frame */ }
        }
      }
    } catch (e: any) {
      setErrorMessage(e?.message ?? "Network error — check your connection and try again.")
      console.error("Doc generation failed:", e)
    } finally {
      setGeneratingType(null)
      // After the stream closes, re-sync the viewed doc from the server so
      // UI reflects final state even if the 'done' event was dropped by the
      // edge proxy. No manual refresh required.
      const fresh = await mutateDocs()
      if (fresh && selectedDoc?.id) {
        const updated = fresh.find((d: any) => d.id === selectedDoc.id)
        if (updated) setSelectedDoc(updated)
      }
    }
  }

  // Polish — ruthless critique + rewrite pass. Costs 1 credit, uses ~2x tokens.
  // Only runs when the user explicitly presses the button (with confirmation).
  const [polishingId, setPolishingId] = useState<string | null>(null)
  const polish = async (docId: string) => {
    if (polishingId) return
    const { confirmed } = await confirmAction({
      title: "Polish this document?",
      description: "A senior-editor AI will critique the current version and produce a polished v" +
        (((docsByType[selectedDoc?.type] ?? []).length) + 1) + ".",
      details: [
        "Uses ~2x the tokens of a normal generation",
        "Original version is preserved — you can switch back from the version dropdown",
      ],
      confirmLabel: "Polish document",
    })
    if (!confirmed) return
    setPolishingId(docId)
    setErrorMessage(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/documentation/${docId}/polish`, { method: "POST" })
      if (res.ok) {
        const newDoc = await res.json().catch(() => null)
        const fresh = await mutateDocs()
        const target = (fresh ?? []).find((d: any) => d.id === newDoc?.id)
        if (target) setSelectedDoc(target)
      } else {
        const err = await res.json().catch(() => ({}))
        setErrorMessage(err?.error ?? `Polish failed (${res.status})`)
      }
    } catch (e: any) {
      setErrorMessage(e?.message ?? "Polish failed — check your connection and retry.")
    } finally {
      setPolishingId(null)
    }
  }

  // Diff modal state — only visible when a doc has a parentId (was polished)
  const [diffDocId, setDiffDocId] = useState<string | null>(null)

  // Feedback modal (opens on thumbs-down to capture category + detailed note)
  const [feedbackOpen, setFeedbackOpen] = useState(false)

  // Rating — thumbs up / down with optional note
  const rateDoc = async (rating: -1 | 0 | 1, note?: string) => {
    if (!selectedDoc) return
    try {
      const res = await fetch(`/api/projects/${projectId}/documentation/${selectedDoc.id}/rate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, note: note ?? null }),
      })
      if (!res.ok) return
      setSelectedDoc({ ...selectedDoc, rating: rating === 0 ? null : rating, ratingNote: note ?? null })
      await mutateDocs()
    } catch { /* silent */ }
  }

  // Notion export — copy markdown to clipboard + open notion new page.
  // Notion accepts pasted markdown directly in a new page.
  const exportToNotion = () => {
    if (!selectedDoc) return
    const md = buildMarkdown(selectedDoc)
    navigator.clipboard.writeText(md).catch(() => {})
    window.open("https://www.notion.so/new", "_blank", "noopener,noreferrer")
    setTimeout(() => {
      toast({ kind: "success", title: "Markdown copied", message: "In the new Notion tab, press ⌘V / Ctrl+V to paste." })
    }, 50)
  }

  // Google Docs export — use GDocs' import-from-markdown by opening a new doc
  // and copying the MD so the user can paste. (GDocs now supports direct MD paste.)
  const exportToGDocs = () => {
    if (!selectedDoc) return
    const md = buildMarkdown(selectedDoc)
    navigator.clipboard.writeText(md).catch(() => {})
    window.open("https://docs.new", "_blank", "noopener,noreferrer")
    setTimeout(() => {
      toast({ kind: "success", title: "Markdown copied", message: "In the new Google Doc, press ⌘V / Ctrl+V — Docs converts it automatically." })
    }, 50)
  }

  // Keyboard shortcuts — when a doc is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!selectedDoc) return
      const meta = e.metaKey || e.ctrlKey
      if (!meta) return
      const target = e.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA)$/.test(target.tagName)) return
      if (target?.isContentEditable) return
      // Cmd+P = Print/PDF
      if (e.key === "p" || e.key === "P") {
        e.preventDefault(); printDocument(selectedDoc)
      }
      // Cmd+S = Download MD
      else if (e.key === "s" || e.key === "S") {
        e.preventDefault(); downloadMarkdown(selectedDoc)
      }
      // Cmd+Shift+D = Download DOCX
      else if ((e.key === "d" || e.key === "D") && e.shiftKey) {
        e.preventDefault()
        downloadDocx({ ...selectedDoc, typeLabel: DOC_TYPES.find(d => d.id === selectedDoc.type)?.label })
      }
      // Cmd+K = copy markdown
      else if (e.key === "k" || e.key === "K") {
        e.preventDefault()
        navigator.clipboard.writeText(buildMarkdown(selectedDoc)).catch(() => {})
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [selectedDoc])

  // Generate all — runs in batches of 2 so total time is ~halved vs sequential
  const generateAll = async () => {
    const BATCH = 2
    for (let i = 0; i < DOC_TYPES.length; i += BATCH) {
      const batch = DOC_TYPES.slice(i, i + BATCH)
      await Promise.all(batch.map(dt => generate(dt.id)))
    }
  }

  // Group docs by type — most recent per type
  const docsByType: Record<string, any[]> = {}
  for (const doc of docs) {
    if (!docsByType[doc.type]) docsByType[doc.type] = []
    docsByType[doc.type].push(doc)
  }


  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: C.bg }}>
      <PageHeader
        title="Documentation"
        description="Generate ready-to-share documents for your product — PRD, technical spec, architecture doc, frontend guide, and more."
      >
        <PrimaryButton onClick={generateAll} loading={!!generatingType} loadingText="Generating…">
          <Play style={{ width: 13, height: 13 }} />Generate All Docs
        </PrimaryButton>
      </PageHeader>

      <div style={{ padding: "12px 16px 0 16px" }}>
        <DepErrorBanner error={genError} onClearError={clearGenError} onRetry={() => generate(generatingType ?? selectedType ?? "prd")} />
      </div>

      {/* Doc Type Tab Bar — replaces sidebar */}
      <div style={{ display: "flex", borderBottom: `1px solid ${C.border}`, backgroundColor: C.card, overflowX: "auto", flexShrink: 0, padding: "0 16px", gap: 2 }}>
        {DOC_TYPES.map(dt => {
          const Icon = dt.icon
          const isSelected = selectedType === dt.id
          const hasDocs = (docsByType[dt.id] ?? []).length > 0
          return (
            <button
              key={dt.id}
              onClick={() => {
                setSelectedType(dt.id)
                const existing = docsByType[dt.id]?.[0]
                if (existing) selectDoc(existing)
                else setSelectedDoc(null as any)
              }}
              style={{
                display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
                padding: "11px 14px", fontSize: 11.5, border: "none",
                background: "none", cursor: "pointer",
                fontWeight: isSelected ? 700 : 400,
                color: isSelected ? dt.color : C.muted,
                borderBottom: `2px solid ${isSelected ? dt.color : "transparent"}`,
                marginBottom: -1, position: "relative",
              }}
            >
              <Icon style={{ width: 13, height: 13 }} />
              {dt.label}
              {hasDocs && !isSelected && <span style={{ width: 5, height: 5, borderRadius: "50%", backgroundColor: "#16a34a", position: "absolute", top: 8, right: 6 }} />}
            </button>
          )
        })}
      </div>

      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Main content — full width now */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

          {/* Error banner — shows when generation returns an error (dependency missing, API error, etc.) */}
          {errorMessage && (
            <div style={{ padding: "12px 20px", backgroundColor: "#f59e0b10", borderBottom: `1px solid #fbbf24`, display: "flex", alignItems: "flex-start", gap: 10 }}>
              <div style={{ flexShrink: 0, width: 18, height: 18, borderRadius: "50%", backgroundColor: "#f59e0b", display: "flex", alignItems: "center", justifyContent: "center", marginTop: 1 }}>
                <span style={{ color: "#fff", fontSize: 11, fontWeight: 800 }}>!</span>
              </div>
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 12, fontWeight: 700, color: "#f59e0b", marginBottom: 2 }}>Cannot generate document</p>
                {errorMessage.split("\n").map((line, i) => (
                  <p key={i} style={{ fontSize: 12, color: "#fbbf24", lineHeight: 1.7 }}>{line}</p>
                ))}
              </div>
              <button onClick={() => setErrorMessage(null)} style={{ flexShrink: 0, background: "none", border: "none", cursor: "pointer", color: "#f59e0b", fontSize: 16, lineHeight: 1, padding: "0 4px" }}>×</button>
            </div>
          )}

          {!selectedDoc && !errorMessage ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 40, textAlign: "center" }}>
              <div style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: `${C.accent}15`, border: `1px solid ${C.accent}25`, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 4px 24px ${C.accent}15` }}>
                {(() => { const DT = DOC_TYPES.find(d => d.id === selectedType); const Icon = DT?.icon ?? FileText; return <Icon style={{ width: 22, height: 22, color: DT?.color ?? C.accent }} /> })()}
              </div>
              <div>
                <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 6 }}>{DOC_TYPES.find(d => d.id === selectedType)?.label ?? "Document"} not generated yet</p>
                <p style={{ fontSize: 12, color: C.muted, maxWidth: 360, lineHeight: 1.6 }}>Click Generate to create this document, or Generate All to create all 8 document types.</p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <PrimaryButton onClick={() => generate(selectedType)} loading={generatingType === selectedType} loadingText="Generating…">
                  <Play style={{ width: 13, height: 13 }} />Generate {DOC_TYPES.find(d => d.id === selectedType)?.label}
                </PrimaryButton>
              </div>
            </div>
          ) : !selectedDoc ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <p style={{ fontSize: 13, color: C.muted }}>Select a document type above to view or generate.</p>
            </div>
          ) : showProgress && (selectedDoc.sections?.length ?? 0) === 0 ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
              <div style={{ maxWidth: 480, width: "100%" }}>
                <GenerationProgress active={true} versionStatus="generating" moduleName="documentation" onComplete={() => { setShowProgress(false); mutateDocs() }} />
              </div>
            </div>
          ) : selectedDoc.status === "failed" ? (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 40, textAlign: "center" }}>
              <div style={{ width: 56, height: 56, borderRadius: "50%", backgroundColor: "#dc262615", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <XCircle style={{ width: 26, height: 26, color: "#dc2626" }} />
              </div>
              <div>
                <p style={{ fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 6 }}>Generation failed</p>
                <p style={{ fontSize: 12, color: C.muted, maxWidth: 380, lineHeight: 1.6 }}>
                  {selectedDoc.title?.includes("Failed:") 
                    ? selectedDoc.title.split("Failed:")[1]?.replace(")" , "").trim() 
                    : "The generation encountered an error. Check that your pipeline data (Architecture, Features, Technical Design) has been generated first."}
                </p>
              </div>
              <PrimaryButton onClick={() => generate(selectedType)}><RefreshCw style={{ width: 13, height: 13 }} />Retry</PrimaryButton>
            </div>
          ) : (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", backgroundColor: "var(--card)" }}>

              {/* Premium Toolbar */}
              <div id="doc-toolbar" style={{ padding: isMobile ? "10px 12px" : "10px 20px", borderBottom: `1px solid ${C.border}`, backgroundColor: C.card, display: "flex", alignItems: isMobile ? "stretch" : "center", justifyContent: "space-between", flexShrink: 0, gap: 12, flexDirection: isMobile ? "column" : "row" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                  {(() => { const DT = DOC_TYPES.find(d => d.id === selectedDoc.type); const Icon = DT?.icon ?? FileText; const color = DT?.color ?? C.accent; return (
                    <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Icon style={{ width: 14, height: 14, color }} />
                    </div>
                  ) })()}
                  <div style={{ minWidth: 0 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: C.text, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{selectedDoc.title?.replace(/\s*\(Failed:.*\)$/, "")}</span>
                    <span style={{ fontSize: 10, color: C.muted }}>{selectedDoc.versionTag} · {new Date(selectedDoc.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · {selectedDoc.sections?.length ?? 0} sections</span>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0, alignItems: "center", flexWrap: isMobile ? "wrap" : "nowrap" }}>
                  {/* Meta group: health + version — left of actions */}
                  {selectedDoc.status === "complete" && (selectedDoc.sections?.length ?? 0) > 0 && (
                    <HealthBadge doc={selectedDoc} />
                  )}
                  {(() => {
                    const versions = docsByType[selectedDoc.type] ?? []
                    if (versions.length <= 1) return null
                    return (
                      <select
                        value={selectedDoc.id}
                        onChange={(e) => {
                          const v = versions.find((d: any) => d.id === e.target.value)
                          if (v) selectDoc(v)
                        }}
                        title="Switch version"
                        style={{
                          fontSize: 11.5, fontWeight: 600, padding: "6px 22px 6px 10px",
                          borderRadius: 7, border: `1px solid ${C.border}`,
                          background: `var(--card) url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%23999' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'/></svg>") no-repeat right 6px center`,
                          color: C.text, cursor: "pointer", appearance: "none", WebkitAppearance: "none",
                          width: 80, height: 30,
                        }}
                      >
                        {versions.map((v: any) => (
                          <option key={v.id} value={v.id}>
                            {v.versionTag ?? "v1"}{v.status === "failed" ? " ✗" : v.status === "generating" ? " …" : ""}
                          </option>
                        ))}
                      </select>
                    )
                  })()}

                  {/* Rating — compact, icon-only */}
                  {selectedDoc.status === "complete" && (
                    <div style={{ display: "flex", gap: 1, border: `1px solid ${C.border}`, borderRadius: 7, overflow: "hidden", height: 30 }}>
                      <button
                        onClick={() => rateDoc(selectedDoc.rating === 1 ? 0 : 1)}
                        title="Mark this doc as good"
                        style={{
                          display: "flex", alignItems: "center", justifyContent: "center",
                          width: 30, height: 28, border: "none", cursor: "pointer",
                          background: selectedDoc.rating === 1 ? "#16a34a15" : "transparent",
                          color: selectedDoc.rating === 1 ? "#16a34a" : C.muted,
                        }}
                      >
                        <ThumbsUp style={{ width: 12, height: 12 }} />
                      </button>
                      <button
                        onClick={() => {
                          if (selectedDoc.rating === -1) {
                            // Toggle off — clear rating
                            rateDoc(0)
                          } else {
                            // Open structured feedback modal
                            setFeedbackOpen(true)
                          }
                        }}
                        title={selectedDoc.rating === -1 ? "Clear flag" : "Flag this doc for improvement"}
                        style={{
                          display: "flex", alignItems: "center", justifyContent: "center",
                          width: 30, height: 28, border: "none", cursor: "pointer",
                          borderLeft: `1px solid ${C.border}`,
                          background: selectedDoc.rating === -1 ? "#dc262615" : "transparent",
                          color: selectedDoc.rating === -1 ? "#dc2626" : C.muted,
                        }}
                      >
                        <ThumbsDown style={{ width: 12, height: 12 }} />
                      </button>
                    </div>
                  )}

                  {/* Compact divider */}
                  <div style={{ width: 1, height: 22, background: "var(--border)", margin: "0 2px" }} />

                  {/* Primary actions */}
                  <ExportBtn icon={RefreshCw} label="Regenerate" onClick={() => generate(selectedType)} />
                  {selectedDoc.status === "complete" && (selectedDoc.sections?.length ?? 0) > 0 && (
                    <ExportBtn
                      icon={polishingId === selectedDoc.id ? Loader2 : Sparkles}
                      label={polishingId === selectedDoc.id ? "Polishing…" : "Polish"}
                      onClick={() => polish(selectedDoc.id)}
                    />
                  )}
                  {selectedDoc.parentId && (
                    <ExportBtn
                      icon={GitCompare}
                      label="Compare"
                      onClick={() => setDiffDocId(selectedDoc.id)}
                    />
                  )}

                  {/* Overflow menu: exports */}
                  <MoreMenu items={[
                    { icon: Copy,         label: "Copy markdown",  onClick: () => navigator.clipboard.writeText(buildMarkdown(selectedDoc)) },
                    { icon: Download,     label: "Download .md",   onClick: () => downloadMarkdown(selectedDoc) },
                    { icon: FileDown,     label: "Download .docx", onClick: () => downloadDocx({ ...selectedDoc, typeLabel: DOC_TYPES.find(d => d.id === selectedDoc.type)?.label }) },
                    { icon: ExternalLink, label: "Open in Notion", onClick: exportToNotion, divider: true },
                    { icon: ExternalLink, label: "Open in Google Docs", onClick: exportToGDocs },
                  ]} />

                  <ExportBtn icon={Printer} label="Print / PDF" onClick={() => printDocument(selectedDoc)} primary />
                </div>
              </div>

              {/* A4 document scroll area */}
              <div id="doc-scroll" style={{ flex: 1, overflowY: "auto", padding: isMobile ? "16px 12px" : isTablet ? "28px 20px" : "40px 48px", display: "flex", justifyContent: "center", alignItems: "flex-start", backgroundColor: "var(--card)" }}>
                <div
                  id="doc-a4"
                  style={{
                    width: "100%", maxWidth: isMobile ? "100%" : 720, flexShrink: 0,
                    backgroundColor: "var(--card)",
                    borderRadius: isMobile ? 8 : 4,
                    boxShadow: isMobile ? "none" : "0 2px 32px rgba(0,0,0,0.1), 0 0 0 1px rgba(0,0,0,0.03)",
                    padding: isMobile ? "28px 20px" : isTablet ? "44px 48px" : "60px 68px",
                    fontFamily: DOC_FONT,
                    color: "var(--fg)",
                  }}
                >
                  {/* Document title — premium header with accent bar */}
                  <div style={{ borderBottom: "2.5px solid var(--border)", paddingBottom: 22, marginBottom: 36, position: "relative" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
                      <div style={{ width: 40, height: 4, backgroundColor: "#FF7A00", borderRadius: 2 }} />
                      {isConfidentialDocType(selectedDoc.type) && (
                        <span style={{
                          display: "inline-flex", alignItems: "center", gap: 6,
                          padding: "4px 10px", borderRadius: 999,
                          background: "#b91c1c", color: "#fff",
                          fontSize: 10.5, fontWeight: 800, letterSpacing: "0.08em",
                          textTransform: "uppercase", fontFamily: DOC_FONT_HEADING,
                        }} title="This document contains proprietary information. Handle securely.">
                          <Shield style={{ width: 11, height: 11 }} />
                          Confidential
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", color: "var(--muted-fg)", textTransform: "uppercase", marginBottom: 8, fontFamily: DOC_FONT_HEADING }}>
                      {DOC_TYPES.find(d => d.id === selectedDoc.type)?.desc ?? selectedDoc.type.toUpperCase()}
                    </p>
                    <h1 style={{ fontSize: 28, fontWeight: 800, color: "var(--fg)", lineHeight: 1.25, marginBottom: 12, fontFamily: DOC_FONT_HEADING, letterSpacing: "-0.02em" }}>
                      {selectedDoc.title}
                    </h1>
                    <p style={{ fontSize: 12, color: "var(--muted-fg)", fontFamily: DOC_FONT }}>
                      Generated {new Date(selectedDoc.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} · {selectedDoc.versionTag} · {selectedDoc.sections?.length ?? 0} sections
                    </p>
                  </div>

                  {/* All sections rendered as continuous document */}
                  {(selectedDoc.sections ?? []).length === 0 && (
                    <p style={{ fontSize: 14, color: "var(--muted-fg)", textAlign: "center", padding: "40px 0" }}>No content available</p>
                  )}
                  {(selectedDoc.sections ?? []).map((section: any, si: number) => (
                    <div key={section.id} style={{ marginBottom: 44 }}>
                      {/* Section heading — premium */}
                      {/* Wraps: on a phone the Edit / Comments / Improve buttons
                          drop under the title instead of squeezing it. */}
                      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, rowGap: 8, marginBottom: 16, paddingBottom: 8, borderBottom: "1px solid var(--border)" }}>
                        <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, borderRadius: 7, backgroundColor: "#FF7A0012", color: "#FF7A00", fontSize: 12, fontWeight: 800, fontFamily: DOC_FONT_HEADING, flexShrink: 0 }}>{String(si + 1).padStart(2, "0")}</span>
                        <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", fontFamily: DOC_FONT_HEADING, letterSpacing: "-0.01em", flex: "1 1 200px", minWidth: 0 }}>{section.title}</h2>
                        <SectionToolbar
                          projectId={projectId}
                          sectionId={section.id}
                          sectionTitle={section.title}
                          content={section.content ?? ""}
                          currentUserId={currentUserId}
                          onContentChange={(c, t) => updateSectionLocal(section.id, c, t)}
                        />
                      </div>
                      {/* Section content */}
                      <div style={{ fontSize: 13.5, lineHeight: 1.85, color: "var(--fg)", fontFamily: DOC_FONT }}>
                        {renderDocContent(section.content)}
                      </div>
                    </div>
                  ))}

                  {/* Live progress indicator — shown while the doc is still
                      streaming in sections one-by-one. */}
                  {selectedDoc.status === "generating" && (selectedDoc.sections?.length ?? 0) > 0 && (
                    <div style={{
                      display: "flex", alignItems: "center", gap: 10,
                      padding: "14px 18px", marginTop: 8,
                      border: "1px dashed var(--border)", borderRadius: 10,
                      background: "var(--muted)",
                    }}>
                      <Loader2 className="animate-spin" style={{ width: 14, height: 14, color: "#FF7A00" }} />
                      <div style={{ flex: 1 }}>
                        <p style={{ fontSize: 12, fontWeight: 700, color: "var(--fg)", fontFamily: DOC_FONT_HEADING }}>
                          Writing more sections… <span style={{ color: "var(--muted-fg)", fontWeight: 500 }}>({selectedDoc.sections.length} ready so far)</span>
                        </p>
                        <p style={{ fontSize: 11, color: "var(--muted-fg)", marginTop: 2, fontFamily: DOC_FONT }}>
                          Sections land as soon as they're written — no need to refresh.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

            </div>
          )}
        </div>
      </div>

      {diffDocId && (
        <DiffModal
          projectId={projectId}
          docId={diffDocId}
          onClose={() => setDiffDocId(null)}
        />
      )}

      {feedbackOpen && selectedDoc && (
        <FeedbackModal
          onClose={() => setFeedbackOpen(false)}
          onSubmit={async (note) => { await rateDoc(-1, note) }}
        />
      )}
    </div>
  )
}

// ── Export helpers ────────────────────────────────────────────────────────────
function buildMarkdown(doc: any): string {
  const lines = [
    `# ${doc.title}`,
    `> Generated: ${new Date(doc.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} · ${doc.versionTag}`,
    "",
    ...(doc.sections ?? []).flatMap((s: any) => [
      `## ${s.title}`,
      "",
      s.content,
      "",
    ]),
  ]
  return lines.join("\n")
}

function downloadMarkdown(doc: any) {
  const md = buildMarkdown(doc)
  const blob = new Blob([md], { type: "text/markdown" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `${doc.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.md`
  a.click()
  URL.revokeObjectURL(url)
}

// ── PDF / Print: opens a clean standalone window ────────────────────────────
// Async because we pre-render every ```mermaid block into an inline SVG before
// opening the print window — the mermaid lib needs the DOM to render and the
// new window doesn't bundle the lib.
async function printDocument(doc: any) {
  const docType = DOC_TYPES.find(d => d.id === doc.type)
  const dateStr = new Date(doc.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })

  // Collect every unique mermaid source across all sections, render once.
  const mermaidMap: Record<string, string> = {}
  try {
    const mermaid = (await import("mermaid")).default
    mermaid.initialize({
      startOnLoad: false,
      theme: "neutral",
      themeVariables: {
        primaryColor: "#FF7A00",
        primaryBorderColor: "#FF7A00",
        lineColor: "#6b7280",
        fontFamily: "'Inter', Roboto, system-ui, sans-serif",
      },
      securityLevel: "strict", // security audit 2026-10-14: "loose" allowed script/HTML injection via diagram text
    })
    let i = 0
    for (const section of (doc.sections ?? [])) {
      const content: string = section.content ?? ""
      const re = /```mermaid\n([\s\S]*?)```/g
      let m: RegExpExecArray | null
      while ((m = re.exec(content)) !== null) {
        const src = m[1].trim()
        if (!(src in mermaidMap)) {
          try {
            const id = `print-mmd-${i++}`
            const { svg } = await mermaid.render(id, src)
            mermaidMap[src] = svg
          } catch { mermaidMap[src] = "" }
        }
      }
    }
  } catch { /* mermaid unavailable — fall back to preformatted */ }

  const sectionsHtml = (doc.sections ?? []).map((s: any, si: number) => {
    const num = String(si + 1).padStart(2, "0")
    return `
      <section class="section">
        <h2 class="section-h"><span class="num">${num}</span><span class="section-title">${escHtml(s.title)}</span></h2>
        <div class="body">${sectionToHtml(s.content, mermaidMap)}</div>
      </section>`
  }).join("\n")

  const FONT = "'Inter', 'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${escHtml(doc.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0;}
  html,body{background:#fff;}
  body{font-family:${FONT};color:#1f2937;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-size:13px;line-height:1.7;}
  .page{max-width:794px;margin:0 auto;padding:40px 56px 56px;}

  /* ── Document header ────────────────────────────────────────── */
  .doc-header{border-bottom:2px solid #111827;padding-bottom:20px;margin-bottom:36px;break-after:avoid;page-break-after:avoid;}
  .doc-header-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;}
  .accent-bar{width:42px;height:4px;background:#FF7A00;border-radius:2px;}
  .confidential-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#b91c1c;color:#fff;font-size:9.5px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;}
  .doc-type{font-size:10px;font-weight:700;letter-spacing:.14em;color:#6b7280;text-transform:uppercase;margin-bottom:10px;}
  h1{font-size:26px;font-weight:800;color:#111827;line-height:1.22;margin-bottom:12px;letter-spacing:-0.02em;}
  .doc-meta{font-size:11.5px;color:#6b7280;}

  /* ── Sections ───────────────────────────────────────────────── */
  .section{margin-bottom:36px;}
  .section-h{font-size:15px;font-weight:700;color:#111827;margin:0 0 14px;padding-bottom:8px;border-bottom:1px solid #e5e7eb;display:flex;align-items:center;gap:10px;letter-spacing:-0.01em;break-after:avoid;page-break-after:avoid;}
  .num{color:#FF7A00;font-size:11px;font-weight:800;background:#FF7A0012;min-width:26px;height:26px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;}
  .section-title{flex:1;}

  /* ── Body typography ────────────────────────────────────────── */
  .body h3{font-size:13.5px;font-weight:700;color:#111827;margin:18px 0 6px;break-after:avoid;page-break-after:avoid;}
  .body h4{font-size:11.5px;font-weight:700;color:#374151;margin:14px 0 5px;text-transform:uppercase;letter-spacing:.06em;break-after:avoid;page-break-after:avoid;}
  p{font-size:12.5px;color:#1f2937;line-height:1.78;margin-bottom:11px;orphans:3;widows:3;}
  strong{font-weight:700;color:#0f172a;}
  hr{border:none;border-top:1px solid #e5e7eb;margin:18px 0;}

  /* ── Lists ──────────────────────────────────────────────────── */
  ul,ol{margin:6px 0 14px;padding-left:0;list-style:none;}
  li{display:flex;gap:10px;margin-bottom:6px;font-size:12.5px;color:#1f2937;line-height:1.75;align-items:flex-start;break-inside:avoid;page-break-inside:avoid;}
  .bul{color:#FF7A00;flex-shrink:0;font-size:9px;margin-top:7px;}
  .nc{background:#FF7A00;color:#fff;border-radius:50%;width:20px;height:20px;font-size:10.5px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:2px;}

  /* ── Tables ─────────────────────────────────────────────────── */
  table{width:100%;border-collapse:collapse;margin:14px 0;font-size:11.5px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;break-inside:avoid;page-break-inside:avoid;}
  thead{display:table-header-group;}
  tr{break-inside:avoid;page-break-inside:avoid;}
  th{background:#f9fafb;padding:9px 12px;text-align:left;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#111827;border-bottom:1px solid #e5e7eb;}
  td{padding:9px 12px;border-top:1px solid #f3f4f6;color:#1f2937;line-height:1.6;vertical-align:top;}

  /* ── Blockquotes / callouts ─────────────────────────────────── */
  blockquote{margin:14px 0;padding:11px 15px;border-left:3px solid #FF7A00;background:#fff7ed;border-radius:0 6px 6px 0;break-inside:avoid;page-break-inside:avoid;}
  blockquote p{margin:0;font-size:12.5px;color:#111827;line-height:1.7;}

  /* ── Code / pre ─────────────────────────────────────────────── */
  code{font-size:11px;font-family:'JetBrains Mono','Menlo','Courier New',monospace;background:#f3f4f6;padding:1px 5px;border-radius:3px;color:#c2410c;}
  pre{font-size:10.5px;font-family:'JetBrains Mono','Menlo','Courier New',monospace;background:#f8fafc;border:1px solid #e5e7eb;padding:12px 14px;border-radius:6px;color:#1e293b;line-height:1.6;margin:10px 0;white-space:pre-wrap;word-break:break-word;break-inside:avoid;page-break-inside:avoid;}

  /* ── Q&A ───────────────────────────────────────────────────── */
  .qa-q{font-weight:700;color:#111827;margin-bottom:5px;margin-top:12px;font-size:12.5px;break-after:avoid;page-break-after:avoid;}
  .qa-a{padding-left:14px;border-left:3px solid #e5e7eb;margin-bottom:14px;break-inside:avoid;page-break-inside:avoid;}

  /* ── Charts ─────────────────────────────────────────────────── */
  .chart{break-inside:avoid !important;page-break-inside:avoid !important;}
  .chart svg{display:block;}
  img,svg{break-inside:avoid;page-break-inside:avoid;max-width:100%;}

  /* ── Mermaid (pre-rendered SVG) ─────────────────────────────── */
  .mermaid-block{margin:16px 0;padding:14px;border:1px solid #e5e7eb;border-radius:10px;background:#fafafa;text-align:center;break-inside:avoid;page-break-inside:avoid;overflow-x:auto;}
  .mermaid-block svg{max-width:100%;height:auto;display:inline-block;}

  /* ── Page setup ─────────────────────────────────────────────── */
  @page{
    size:A4;
    margin:18mm 16mm 22mm;
    @bottom-center{
      content:"${escHtml(doc.title)}  ·  Page " counter(page) " / " counter(pages);
      font-family:${FONT};
      font-size:9px;
      color:#9ca3af;
      letter-spacing:.04em;
    }
  }
  @page:first{ @bottom-center{ content:""; } }

  @media print{
    body{font-size:12.5px;}
    .page{padding:8px 0 0;max-width:100%;}
    a{color:inherit;text-decoration:none;}
  }
</style>
</head>
<body>
<div class="page">
  <div class="doc-header">
    <div class="doc-header-top">
      <div class="accent-bar"></div>
      ${isConfidentialDocType(doc.type) ? `<span class="confidential-badge">● Confidential</span>` : ""}
    </div>
    <p class="doc-type">${escHtml(docType?.desc ?? doc.type)}</p>
    <h1>${escHtml(doc.title)}</h1>
    <p class="doc-meta">Generated ${dateStr} &middot; ${escHtml(doc.versionTag)}</p>
  </div>
  ${sectionsHtml}
</div>
<script>window.addEventListener('load',function(){setTimeout(function(){window.print();},350);});<\/script>
</body>
</html>`

  const w = window.open("", "_blank", "width=900,height=720")
  if (w) { w.document.write(html); w.document.close() }
}

/** Generated tables put pipes inside cells ("String | null"), which splits a
 *  row into more cells than the header has — one 3-column table rendered
 *  2,700px wide. Extra cells go back into the last column. */
function fitRow(cells: string[], width: number): string[] {
  if (width < 1 || cells.length <= width) return cells
  return [...cells.slice(0, width - 1), cells.slice(width - 1).join(" | ")]
}

function escHtml(s: string): string {
  return (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

// Print/PDF chart renderer — outputs pure HTML+SVG (no CSS vars, light theme)
function chartToHtml(spec: any): string {
  const ORANGE = "#FF7A00"
  const MUTED = "#f1f5f9"
  const BORDER = "#e4e4e7"
  const FG = "#18181b"
  const SUB = "#71717a"
  const fmt = (v: number) => {
    if (Math.abs(v) >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M"
    if (Math.abs(v) >= 1_000) return (v / 1_000).toFixed(1).replace(/\.0$/, "") + "k"
    return String(v)
  }
  const frame = (title: string | undefined, body: string) =>
    `<div class="chart" style="margin:14px 0;padding:14px 16px;border:1px solid ${BORDER};border-radius:8px;background:#fff;">` +
    (title ? `<p style="font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${SUB};margin:0 0 10px;">${escHtml(title)}</p>` : "") +
    body + "</div>"

  try {
    if (spec?.type === "bar" && Array.isArray(spec.data)) {
      const max = Math.max(...spec.data.map((d: any) => Number(d.value) || 0), 1)
      const unit = spec.unit ?? ""
      const rows = spec.data.map((d: any) => {
        const val = Number(d.value) || 0
        const pct = (val / max) * 100
        return `<div style="display:grid;grid-template-columns:100px 1fr 60px;align-items:center;gap:8px;margin-bottom:7px;">
          <span style="font-size:11px;color:${FG};font-family:system-ui,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(d.label)}</span>
          <div style="height:14px;background:${MUTED};border-radius:3px;"><div style="height:100%;width:${Math.max(pct, 1.5)}%;background:${ORANGE};border-radius:3px;"></div></div>
          <span style="font-size:11px;color:${FG};font-weight:700;text-align:right;font-family:system-ui,sans-serif;">${escHtml(unit)}${fmt(val)}</span>
        </div>`
      }).join("")
      return frame(spec.title, rows)
    }

    if (spec?.type === "metrics" && Array.isArray(spec.data)) {
      const cols = Math.min(spec.data.length, 4)
      const cards = spec.data.map((d: any) =>
        `<div style="padding:10px 12px;border:1px solid ${BORDER};border-radius:6px;background:#fafafa;">
          <p style="font-size:9.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${SUB};margin:0 0 5px;font-family:system-ui,sans-serif;">${escHtml(d.label)}</p>
          <p style="font-size:18px;font-weight:800;color:${FG};margin:0;font-family:system-ui,sans-serif;letter-spacing:-.02em;">${escHtml(String(d.value))}</p>
          ${d.delta ? `<p style="font-size:10px;color:${ORANGE};font-weight:600;margin:3px 0 0;font-family:system-ui,sans-serif;">${escHtml(d.delta)}</p>` : ""}
          ${d.note ? `<p style="font-size:10px;color:${SUB};margin:3px 0 0;line-height:1.4;font-family:system-ui,sans-serif;">${escHtml(d.note)}</p>` : ""}
        </div>`).join("")
      return frame(spec.title, `<div style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:8px;">${cards}</div>`)
    }

    if (spec?.type === "timeline" && Array.isArray(spec.data)) {
      const maxEnd = Math.max(...spec.data.map((d: any) => Number(d.end) || 0), 1)
      const rows = spec.data.map((d: any) => {
        const start = Number(d.start) || 0
        const end = Number(d.end) || start + 1
        const leftPct = (start / maxEnd) * 100
        const widthPct = ((end - start) / maxEnd) * 100
        return `<div style="display:grid;grid-template-columns:120px 1fr;gap:8px;align-items:center;margin-bottom:6px;">
          <div><p style="font-size:11px;font-weight:600;color:${FG};margin:0;font-family:system-ui,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(d.label)}</p>${d.note ? `<p style="font-size:9.5px;color:${SUB};margin:0;font-family:system-ui,sans-serif;">${escHtml(d.note)}</p>` : ""}</div>
          <div style="position:relative;height:18px;background:${MUTED};border-radius:3px;"><div style="position:absolute;left:${leftPct}%;width:${Math.max(widthPct, 2)}%;top:0;bottom:0;background:${ORANGE};border-radius:3px;display:flex;align-items:center;padding-left:6px;"><span style="font-size:9.5px;color:#fff;font-weight:700;font-family:system-ui,sans-serif;white-space:nowrap;">${start}–${end}</span></div></div>
        </div>`
      }).join("")
      return frame(spec.title, rows)
    }

    if (spec?.type === "donut") {
      const value = Math.max(0, Math.min(100, Number(spec.value) || 0))
      const r = 42, c = 2 * Math.PI * r
      const off = c - (value / 100) * c
      const svg = `<svg width="100" height="100" viewBox="0 0 110 110"><circle cx="55" cy="55" r="${r}" fill="none" stroke="${MUTED}" stroke-width="12"/><circle cx="55" cy="55" r="${r}" fill="none" stroke="${ORANGE}" stroke-width="12" stroke-dasharray="${c}" stroke-dashoffset="${off}" stroke-linecap="round" transform="rotate(-90 55 55)"/><text x="55" y="60" text-anchor="middle" font-size="17" font-weight="800" fill="${FG}" font-family="system-ui,sans-serif">${value}%</text></svg>`
      const body = `<div style="display:flex;align-items:center;gap:14px;">${svg}${spec.label ? `<p style="font-size:12px;color:${FG};line-height:1.55;margin:0;font-family:system-ui,sans-serif;flex:1;">${escHtml(spec.label)}</p>` : ""}</div>`
      return frame(spec.title, body)
    }

    if (spec?.type === "progress" && Array.isArray(spec.data)) {
      const rows = spec.data.map((d: any) => {
        const pct = Math.max(0, Math.min(100, Number(d.value) || 0))
        return `<div style="margin-bottom:9px;">
          <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span style="font-size:11px;font-weight:600;color:${FG};font-family:system-ui,sans-serif;">${escHtml(d.label)}</span><span style="font-size:11px;font-weight:700;color:${FG};font-family:system-ui,sans-serif;">${pct}%</span></div>
          <div style="height:5px;background:${MUTED};border-radius:2px;"><div style="height:100%;width:${pct}%;background:${ORANGE};border-radius:2px;"></div></div>
          ${d.note ? `<p style="font-size:9.5px;color:${SUB};margin:2px 0 0;font-family:system-ui,sans-serif;">${escHtml(d.note)}</p>` : ""}
        </div>`
      }).join("")
      return frame(spec.title, rows)
    }
  } catch {}
  return `<pre>${escHtml(JSON.stringify(spec, null, 2))}</pre>`
}

function inlineHtml(text: string): string {
  return escHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
}

function normalizeForPrint(content: string): string {
  let t = content
  t = t.replace(/(\d+\.\s[^.]+\.)\s+(?=\d+\.)/g, "$1\n")
  t = t.replace(/\s+(Q\d*[:.]\s)/g, "\n$1")
  t = t.replace(/\s+(A\d*[:.]\s)/g, "\n$1")
  return t
}

function sectionToHtml(content: string, mermaidMap: Record<string, string> = {}): string {
  const lines = normalizeForPrint(content).split("\n")
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    const t = lines[i].trim()
    if (!t) { out.push("<div style='height:7px'></div>"); i++; continue }

    // Fenced code block
    if (t.startsWith("```")) {
      const lang = t.slice(3).trim().toLowerCase()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith("```")) { codeLines.push(lines[i]); i++ }
      if (i < lines.length) i++
      if (lang === "chart") {
        try { out.push(chartToHtml(JSON.parse(codeLines.join("\n")))); continue } catch {}
      }
      if (lang === "mermaid") {
        const src = codeLines.join("\n").trim()
        const svg = mermaidMap[src]
        if (svg) { out.push(`<div class="mermaid-block">${svg}</div>`); continue }
      }
      out.push(`<pre>${escHtml(codeLines.join("\n"))}</pre>`)
      continue
    }

    // Markdown table
    if (t.startsWith("|") && t.endsWith("|") && i + 1 < lines.length && /^\|[\s\-:|]+\|$/.test(lines[i + 1].trim())) {
      const parseRow = (s: string) => s.trim().slice(1, -1).split("|").map(c => c.trim())
      const header = parseRow(t)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
        rows.push(fitRow(parseRow(lines[i]), header.length)); i++
      }
      const thead = `<thead><tr>${header.map(h => `<th>${escHtml(h)}</th>`).join("")}</tr></thead>`
      const tbody = `<tbody>${rows.map(r => `<tr>${r.map(c => `<td>${inlineHtml(c)}</td>`).join("")}</tr>`).join("")}</tbody>`
      out.push(`<table>${thead}${tbody}</table>`)
      continue
    }

    // Blockquote
    if (t.startsWith("> ")) {
      const qs: string[] = []
      while (i < lines.length && lines[i].trim().startsWith("> ")) { qs.push(lines[i].trim().slice(2)); i++ }
      out.push(`<blockquote>${qs.map(q => `<p>${inlineHtml(q)}</p>`).join("")}</blockquote>`)
      continue
    }

    if ((t.startsWith("{") || t.startsWith("[")) && (t.endsWith("}") || t.endsWith("]"))) {
      try { out.push(`<pre>${escHtml(JSON.stringify(JSON.parse(t), null, 2))}</pre>`); i++; continue } catch {}
    }
    if (t.startsWith("### ")) { out.push(`<h4>${escHtml(t.slice(4))}</h4>`); i++; continue }
    if (t.startsWith("## "))  { out.push(`<h3>${escHtml(t.slice(3))}</h3>`); i++; continue }
    if (t.startsWith("# "))   { out.push(`<h3 style="font-size:15px">${escHtml(t.slice(2))}</h3>`); i++; continue }
    if (/^Q\d*[:.]\s/.test(t)) { out.push(`<p class="qa-q">${escHtml(t)}</p>`); i++; continue }
    if (/^A\d*[:.]\s/.test(t)) { out.push(`<div class="qa-a"><p>${inlineHtml(t.replace(/^A\d*[:.]\s/, ""))}</p></div>`); i++; continue }
    if (t.startsWith("- ") || t.startsWith("• ")) {
      const items: string[] = []
      while (i < lines.length && (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("• "))) {
        items.push(lines[i].trim().replace(/^[-•] /, "")); i++
      }
      out.push(`<ul>${items.map(it => `<li><span class="bul">▸</span><span>${inlineHtml(it)}</span></li>`).join("")}</ul>`)
      continue
    }
    if (/^\d+\.\s/.test(t)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s/, "")); i++
      }
      out.push(`<ol>${items.map((it, ii) => `<li><span class="nc">${ii + 1}</span><span>${inlineHtml(it)}</span></li>`).join("")}</ol>`)
      continue
    }
    if (t === "---") { out.push("<hr/>"); i++; continue }
    out.push(`<p>${inlineHtml(t)}</p>`)
    i++
  }
  return out.join("\n")
}

function ExportBtn({ icon: Icon, label, onClick, primary }: { icon: any; label: string; onClick: () => void; primary?: boolean }) {
  const [flash, setFlash] = useState(false)
  return (
    <button
      onClick={() => { onClick(); setFlash(true); setTimeout(() => setFlash(false), 1200) }}
      style={{
        display: "flex", alignItems: "center", gap: 5,
        padding: "6px 13px", borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: "pointer",
        border: primary ? "none" : `1px solid #e4e4e7`,
        backgroundColor: primary ? (flash ? "#16a34a" : "var(--fg)") : (flash ? "#16a34a15" : "var(--card)"),
        color: primary ? "var(--bg)" : (flash ? "#16a34a" : "var(--muted-fg)"),
        transition: "all 0.2s",
      }}
    >
      <Icon style={{ width: 12, height: 12 }} />{label}
    </button>
  )
}


// ── Chart renderer — premium SVG/CSS, theme-aware, A4-safe ─────────────────────
// Spec format (JSON inside ```chart fenced block):
//   { type:"bar",      title, unit?, data:[{label,value,note?}] }
//   { type:"metrics",  title?, data:[{label,value,delta?,note?}] }
//   { type:"timeline", title, data:[{label,start,end,note?}] }   // start/end in weeks or labels
//   { type:"donut",    title, value /* 0-100 */, label? }
//   { type:"progress", title?, data:[{label,value /*0-100*/,note?}] }
const CHART_COLOR = "#FF7A00"
const CHART_COLOR_SOFT = "#FF7A0018"

function renderChart(spec: any, key: string | number): React.ReactNode {
  try {
    const t = spec?.type
    if (t === "bar") return <BarChart spec={spec} key={key} />
    if (t === "metrics") return <MetricsGrid spec={spec} key={key} />
    if (t === "timeline") return <TimelineChart spec={spec} key={key} />
    if (t === "donut") return <DonutChart spec={spec} key={key} />
    if (t === "progress") return <ProgressChart spec={spec} key={key} />
  } catch {}
  return null
}

function ChartFrame({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div style={{ margin: "16px 0", padding: "16px 18px", border: "1px solid var(--border)", borderRadius: 10, background: "var(--card)" }}>
      {title && (
        <p style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 12, fontFamily: DOC_FONT_HEADING }}>{title}</p>
      )}
      {children}
    </div>
  )
}

function BarChart({ spec }: { spec: any }) {
  const data: any[] = Array.isArray(spec.data) ? spec.data : []
  const max = Math.max(...data.map(d => Number(d.value) || 0), 1)
  const unit = spec.unit ?? ""
  const fmt = (v: number) => {
    if (Math.abs(v) >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M"
    if (Math.abs(v) >= 1_000) return (v / 1_000).toFixed(1).replace(/\.0$/, "") + "k"
    return String(v)
  }
  return (
    <ChartFrame title={spec.title}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {data.map((d, i) => {
          const val = Number(d.value) || 0
          const pct = (val / max) * 100
          return (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "110px 1fr 70px", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 11.5, color: "var(--fg)", fontFamily: DOC_FONT, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.label}</span>
              <div style={{ height: 18, background: "var(--muted)", borderRadius: 4, overflow: "hidden", position: "relative" }}>
                <div style={{ height: "100%", width: `${Math.max(pct, 1.5)}%`, background: CHART_COLOR, borderRadius: 4, transition: "width 0.4s" }} />
              </div>
              <span style={{ fontSize: 11.5, color: "var(--fg)", fontFamily: DOC_FONT_HEADING, fontWeight: 700, textAlign: "right" }}>{unit}{fmt(val)}</span>
            </div>
          )
        })}
      </div>
    </ChartFrame>
  )
}

function MetricsGrid({ spec }: { spec: any }) {
  const data: any[] = Array.isArray(spec.data) ? spec.data : []
  return (
    <ChartFrame title={spec.title}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(data.length, 4)}, 1fr)`, gap: 10 }}>
        {data.map((d, i) => (
          <div key={i} style={{ padding: "12px 14px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--bg)" }}>
            <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 6, fontFamily: DOC_FONT_HEADING }}>{d.label}</p>
            <p style={{ fontSize: 20, fontWeight: 800, color: "var(--fg)", fontFamily: DOC_FONT_HEADING, letterSpacing: "-0.02em", lineHeight: 1.1 }}>{d.value}</p>
            {d.delta && <p style={{ fontSize: 10.5, color: CHART_COLOR, fontWeight: 600, marginTop: 3, fontFamily: DOC_FONT }}>{d.delta}</p>}
            {d.note && <p style={{ fontSize: 10.5, color: "var(--muted-fg)", marginTop: 4, lineHeight: 1.4, fontFamily: DOC_FONT }}>{d.note}</p>}
          </div>
        ))}
      </div>
    </ChartFrame>
  )
}

function TimelineChart({ spec }: { spec: any }) {
  const data: any[] = Array.isArray(spec.data) ? spec.data : []
  const maxEnd = Math.max(...data.map(d => Number(d.end) || 0), 1)
  return (
    <ChartFrame title={spec.title}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {data.map((d, i) => {
          const start = Number(d.start) || 0
          const end = Number(d.end) || start + 1
          const leftPct = (start / maxEnd) * 100
          const widthPct = ((end - start) / maxEnd) * 100
          return (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: 10, alignItems: "center" }}>
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg)", fontFamily: DOC_FONT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.label}</p>
                {d.note && <p style={{ fontSize: 10, color: "var(--muted-fg)", fontFamily: DOC_FONT }}>{d.note}</p>}
              </div>
              <div style={{ position: "relative", height: 22, background: "var(--muted)", borderRadius: 4 }}>
                <div style={{ position: "absolute", left: `${leftPct}%`, width: `${Math.max(widthPct, 2)}%`, top: 0, bottom: 0, background: CHART_COLOR, borderRadius: 4, display: "flex", alignItems: "center", paddingLeft: 8 }}>
                  <span style={{ fontSize: 10, color: "#fff", fontWeight: 700, fontFamily: DOC_FONT_HEADING, whiteSpace: "nowrap" }}>{start}–{end}</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </ChartFrame>
  )
}

function DonutChart({ spec }: { spec: any }) {
  const value = Math.max(0, Math.min(100, Number(spec.value) || 0))
  const r = 42, c = 2 * Math.PI * r
  const offset = c - (value / 100) * c
  return (
    <ChartFrame title={spec.title}>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <svg width="110" height="110" viewBox="0 0 110 110">
          <circle cx="55" cy="55" r={r} fill="none" stroke="var(--muted)" strokeWidth="12" />
          <circle cx="55" cy="55" r={r} fill="none" stroke={CHART_COLOR} strokeWidth="12" strokeDasharray={c} strokeDashoffset={offset} strokeLinecap="round" transform="rotate(-90 55 55)" />
          <text x="55" y="60" textAnchor="middle" fontSize="18" fontWeight="800" fill="var(--fg)" fontFamily={DOC_FONT_HEADING}>{value}%</text>
        </svg>
        {spec.label && <p style={{ fontSize: 12.5, color: "var(--fg)", lineHeight: 1.6, fontFamily: DOC_FONT, flex: 1 }}>{spec.label}</p>}
      </div>
    </ChartFrame>
  )
}

function ProgressChart({ spec }: { spec: any }) {
  const data: any[] = Array.isArray(spec.data) ? spec.data : []
  return (
    <ChartFrame title={spec.title}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {data.map((d, i) => {
          const pct = Math.max(0, Math.min(100, Number(d.value) || 0))
          return (
            <div key={i}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg)", fontFamily: DOC_FONT }}>{d.label}</span>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--fg)", fontFamily: DOC_FONT_HEADING }}>{pct}%</span>
              </div>
              <div style={{ height: 6, background: "var(--muted)", borderRadius: 3, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${pct}%`, background: CHART_COLOR, borderRadius: 3 }} />
              </div>
              {d.note && <p style={{ fontSize: 10.5, color: "var(--muted-fg)", marginTop: 3, fontFamily: DOC_FONT }}>{d.note}</p>}
            </div>
          )
        })}
      </div>
    </ChartFrame>
  )
}

// silence unused warning if any
void CHART_COLOR_SOFT

// ── A4 content renderer (flat, no accordions) ──────────────────────────────────
function normalizeContent(content: string): string {
  let text = content

  // Split inline numbered lists: "1. Foo. 2. Bar. 3. Baz." → newline-separated
  // Only when 3+ consecutive numbered items found inline
  text = text.replace(/(\d+\.\s[^.]+\.)\s+(?=\d+\.)/g, "$1\n")

  // Split "Q1:" / "Q:" / "Q1." patterns onto their own lines
  text = text.replace(/\s+(Q\d*[:.]\s)/g, "\n$1")
  text = text.replace(/\s+(A\d*[:.]\s)/g, "\n$1")

  return text
}

function renderDocContent(content: string) {
  const normalized = normalizeContent(content)
  const lines = normalized.split("\n")
  const els: React.ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const raw = lines[i]
    const trimmed = raw.trim()

    if (!trimmed) { els.push(<div key={i} style={{ height: 8 }} />); i++; continue }

    // Fenced code block ```lang ... ```
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim().toLowerCase()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]); i++
      }
      if (i < lines.length) i++ // consume closing ```

      // Chart block — parse JSON and render as SVG/CSS chart
      if (lang === "chart") {
        try {
          const spec = JSON.parse(codeLines.join("\n"))
          const chart = renderChart(spec, `chart${i}`)
          if (chart) { els.push(chart); continue }
        } catch { /* fall through to code rendering */ }
      }

      // Mermaid diagram block — render as SVG
      if (lang === "mermaid") {
        els.push(<MermaidBlock key={`mmd${i}`} source={codeLines.join("\n")} />)
        continue
      }

      els.push(
        <div key={`code${i}`} style={{ margin: "14px 0", borderRadius: 8, overflow: "hidden", border: "1px solid var(--border)" }}>
          {lang && (
            <div style={{ padding: "6px 14px", fontSize: 10.5, fontFamily: DOC_FONT_HEADING, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted-fg)", background: "var(--muted)", borderBottom: "1px solid var(--border)" }}>{lang}</div>
          )}
          <pre style={{ fontSize: 12, fontFamily: "'JetBrains Mono', 'Fira Code', 'Courier New', monospace", background: "var(--bg)", padding: "14px 16px", margin: 0, overflowX: "auto", color: "var(--fg)", lineHeight: 1.65, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{codeLines.join("\n")}</pre>
        </div>
      )
      continue
    }

    // Markdown table — detect header row followed by separator "| --- |"
    if (trimmed.startsWith("|") && trimmed.endsWith("|") && i + 1 < lines.length && /^\|[\s-:|]+\|$/.test(lines[i + 1].trim())) {
      const parseRow = (s: string) => s.trim().slice(1, -1).split("|").map(c => c.trim())
      const header = parseRow(trimmed)
      i += 2 // skip header + separator
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
        rows.push(fitRow(parseRow(lines[i]), header.length)); i++
      }
      els.push(
        <div key={`tbl${i}`} style={{ margin: "14px 0", borderRadius: 8, border: "1px solid var(--border)", overflow: "hidden", overflowX: "auto" }}>
          {/* A floor of ~170px per column: on a phone the table scrolls
              sideways instead of squeezing every cell into a sliver. */}
          <table style={{ width: "100%", minWidth: header.length * 170, borderCollapse: "collapse", fontFamily: DOC_FONT, fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "var(--muted)" }}>
                {header.map((h, hi) => (
                  <th key={hi} style={{ padding: "10px 14px", textAlign: "left", fontWeight: 700, color: "var(--fg)", fontFamily: DOC_FONT_HEADING, fontSize: 11.5, letterSpacing: "0.03em", textTransform: "uppercase", borderBottom: "1px solid var(--border)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} style={{ borderTop: ri === 0 ? "none" : "1px solid var(--border)" }}>
                  {r.map((c, ci) => (
                    <td key={ci} style={{ padding: "10px 14px", color: "var(--fg)", lineHeight: 1.6, verticalAlign: "top" }}>{inlineRender(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    // Blockquote / callout — "> text"
    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2)); i++
      }
      els.push(
        <div key={`bq${i}`} style={{ margin: "14px 0", padding: "12px 16px", borderLeft: "3px solid #FF7A00", background: "var(--muted)", borderRadius: "0 8px 8px 0" }}>
          {quoteLines.map((q, qi) => (
            <p key={qi} style={{ fontSize: 13, color: "var(--fg)", lineHeight: 1.7, margin: qi === quoteLines.length - 1 ? 0 : "0 0 6px", fontFamily: DOC_FONT }}>{inlineRender(q)}</p>
          ))}
        </div>
      )
      continue
    }

    // JSON block
    if ((trimmed.startsWith("{") || trimmed.startsWith("[")) && (trimmed.endsWith("}") || trimmed.endsWith("]"))) {
      try {
        const pretty = JSON.stringify(JSON.parse(trimmed), null, 2)
        els.push(<pre key={i} style={{ fontSize: 11.5, fontFamily: "'JetBrains Mono', 'Courier New', monospace", background: "var(--bg)", border: "1px solid var(--border)", padding: "12px 16px", borderRadius: 6, overflowX: "auto", color: "var(--muted-fg)", lineHeight: 1.6, margin: "10px 0", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{pretty}</pre>)
        i++; continue
      } catch { /* fall through */ }
    }

    // Markdown headers
    if (trimmed.startsWith("### ")) { els.push(<h4 key={i} style={{ fontSize: 13, fontWeight: 700, color: "var(--fg)", margin: "18px 0 5px", fontFamily: DOC_FONT_HEADING }}>{trimmed.slice(4)}</h4>); i++; continue }
    if (trimmed.startsWith("## "))  { els.push(<h3 key={i} style={{ fontSize: 14.5, fontWeight: 700, color: "var(--fg)", margin: "22px 0 8px", fontFamily: DOC_FONT_HEADING }}>{trimmed.slice(3)}</h3>); i++; continue }
    if (trimmed.startsWith("# "))   { els.push(<h3 key={i} style={{ fontSize: 16, fontWeight: 800, color: "var(--fg)", margin: "24px 0 10px", fontFamily: DOC_FONT_HEADING }}>{trimmed.slice(2)}</h3>); i++; continue }

    // Q&A lines — "Q1: ..." or "Q: ..." style
    if (/^Q\d*[:.]\s/.test(trimmed)) {
      els.push(
        <div key={i} style={{ marginBottom: 14, paddingLeft: 0 }}>
          <p style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)", marginBottom: 4, fontFamily: DOC_FONT_HEADING }}>{trimmed}</p>
        </div>
      )
      i++; continue
    }
    if (/^A\d*[:.]\s/.test(trimmed)) {
      els.push(
        <div key={i} style={{ marginBottom: 16, paddingLeft: 16, borderLeft: "3px solid var(--border)" }}>
          <p style={{ fontSize: 13.5, color: "var(--muted-fg)", lineHeight: 1.8, margin: 0, fontFamily: DOC_FONT }}>{inlineRender(trimmed.replace(/^A\d*[:.]\s/, ""))}</p>
        </div>
      )
      i++; continue
    }

    // Bullet list — gather consecutive bullets
    if (trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
      const items: string[] = []
      while (i < lines.length && (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("• "))) {
        items.push(lines[i].trim().replace(/^[-•] /, ""))
        i++
      }
      els.push(
        <ul key={`ul${i}`} style={{ margin: "6px 0 14px", paddingLeft: 0, listStyle: "none" }}>
          {items.map((it, ii) => (
            <li key={ii} style={{ display: "flex", gap: 10, marginBottom: 6 }}>
              <span style={{ color: "#FF7A00", flexShrink: 0, marginTop: 4, fontSize: 10 }}>▸</span>
              <span style={{ fontSize: 13.5, color: "var(--fg)", lineHeight: 1.8, fontFamily: DOC_FONT }}>{inlineRender(it)}</span>
            </li>
          ))}
        </ul>
      )
      continue
    }

    // Numbered list — gather consecutive
    if (/^\d+\.\s/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s/, ""))
        i++
      }
      els.push(
        <ol key={`ol${i}`} style={{ margin: "6px 0 14px", paddingLeft: 0, listStyle: "none" }}>
          {items.map((it, ii) => (
            <li key={ii} style={{ display: "flex", gap: 12, marginBottom: 8, alignItems: "flex-start" }}>
              <span style={{ color: "#fff", background: "#FF7A00", flexShrink: 0, fontWeight: 700, fontSize: 11, minWidth: 22, height: 22, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", marginTop: 2, fontFamily: DOC_FONT_HEADING }}>{ii + 1}</span>
              <span style={{ fontSize: 13.5, color: "var(--fg)", lineHeight: 1.8, paddingTop: 1, fontFamily: DOC_FONT }}>{inlineRender(it)}</span>
            </li>
          ))}
        </ol>
      )
      continue
    }

    // Horizontal rule
    if (trimmed === "---" || trimmed === "***") {
      els.push(<hr key={i} style={{ border: "none", borderTop: "1px solid var(--border)", margin: "20px 0" }} />)
      i++; continue
    }

    // Plain paragraph
    els.push(<p key={i} style={{ fontSize: 13.5, color: "var(--fg)", lineHeight: 1.85, marginBottom: 12, fontFamily: DOC_FONT }}>{inlineRender(trimmed)}</p>)
    i++
  }
  return els
}

function inlineRender(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={i} style={{ fontWeight: 700, color: "var(--fg)" }}>{p.slice(2, -2)}</strong>
    if (p.startsWith("`") && p.endsWith("`")) return <code key={i} style={{ fontSize: 12, fontFamily: "'JetBrains Mono', 'Fira Code', 'Courier New', monospace", background: "var(--muted)", padding: "1px 6px", borderRadius: 4, color: "#FF9A35" }}>{p.slice(1, -1)}</code>
    return p
  })
}
