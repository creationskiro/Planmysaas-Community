"use client"

import { useParams } from "next/navigation"
import { toast } from "@/lib/toast"
import {
  Package, Download, FileText, Code2,
  Layout, Layers, Zap, BookOpen, FileJson, Wrench, CheckCircle2, File,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"

// ── Design tokens ─────────────────────────────────────────────────────────────
const C = {
  bg: "var(--bg)", card: "var(--card)", border: "var(--border)",
  text: "var(--fg)", sub: "var(--muted-fg)", label: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: "#FF7A00", sidebar: "var(--muted)",
}

// All exportable bundle configs
const BUNDLES = [
  {
    id: "full",
    label: "Full Blueprint",
    icon: Package,
    color: "#FF7A00",
    desc: "Everything — idea, architecture, features, technical design, phases, prompts, docs, and frontend blueprint in one file.",
    includes: ["Idea + Problem", "Architecture", "Features", "Technical Design", "Phases", "AI Prompts", "Documentation", "Frontend Blueprint"],
  },
  {
    id: "idea",
    label: "Idea & Concept",
    icon: Zap,
    color: "#f59e0b",
    desc: "Problem statement, target audience, proposed solution, business model, success metrics, and design direction.",
    includes: ["Problem Statement", "Target Audience", "Solution", "Business Model", "Success Metrics", "Tech Prefs"],
  },
  {
    id: "architecture",
    label: "Architecture",
    icon: Layers,
    color: "#FF9A35",
    desc: "System architecture nodes and module hierarchy from your architecture diagram.",
    includes: ["Module Hierarchy", "Node Descriptions", "Component Relations"],
  },
  {
    id: "features",
    label: "Feature Specs",
    icon: CheckCircle2,
    color: "#10b981",
    desc: "All feature specifications with priority, description, and acceptance criteria.",
    includes: ["Feature List", "Priorities", "Acceptance Criteria"],
  },
  {
    id: "technical",
    label: "Technical Design",
    icon: Wrench,
    color: "#ef4444",
    desc: "Data models, service layer, API endpoints, and background jobs.",
    includes: ["Data Models", "Services", "API Groups + Endpoints", "Background Jobs"],
  },
  {
    id: "phases",
    label: "Implementation Phases",
    icon: Layout,
    color: "#06b6d4",
    desc: "Phase plan with milestones and estimated weeks per phase.",
    includes: ["Phase Names", "Descriptions", "Milestones", "Timeline"],
  },
  {
    id: "prompts",
    label: "AI Prompt Studio",
    icon: Zap,
    color: "#f97316",
    desc: "All generated AI prompt packs with individual prompts and content.",
    includes: ["Prompt Packs", "Raw Prompt Content"],
  },
  {
    id: "docs",
    label: "Documentation",
    icon: BookOpen,
    color: "#0ea5e9",
    desc: "Generated documentation — PRD, API Reference, Technical Spec, Onboarding Guide.",
    includes: ["PRD", "API Reference", "Technical Spec", "Onboarding Guide"],
  },
  {
    id: "frontend",
    label: "Frontend Blueprint",
    icon: FileText,
    color: "#FF7A00",
    desc: "Route map, page specs, component hierarchy, and design system tokens.",
    includes: ["Route Map", "Page Specs", "Component Hierarchy"],
  },
]

// Format configs
const FORMATS = [
  { id: "markdown", label: "Markdown", icon: FileText, color: "#FF7A00", ext: "md", desc: "Readable, formatted document — paste into Notion, GitHub, or any docs tool." },
  { id: "json",     label: "JSON",     icon: FileJson,  color: "#FF9A35", ext: "json", desc: "Structured data — import into other tools or use programmatically." },
  { id: "pdf",      label: "PDF",      icon: File,      color: "#ef4444", ext: "pdf",  desc: "A4 formatted PDF with cover page, sections, and page numbers — ready to print or share." },
]

// ── Download trigger ───────────────────────────────────────────────────────────
function downloadBundle(projectId: string, bundleId: string, format: string) {
  const url = `/api/projects/${projectId}/exports?format=${format}&bundle=${bundleId}`
  const a = document.createElement("a")
  a.href = url
  a.style.display = "none"
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  toast({ kind: "success", title: `${format.toUpperCase()} export downloading...`, duration: 3000 })
}

// ── Bundle card ────────────────────────────────────────────────────────────────
function BundleCard({ bundle, projectId }: { bundle: typeof BUNDLES[0]; projectId: string }) {
  const Icon = bundle.icon

  return (
    <div style={{
      backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12,
      padding: 20, display: "flex", flexDirection: "column", gap: 12,
      transition: "box-shadow 0.15s",
    }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: `${bundle.color}15`, flexShrink: 0 }}>
          <Icon style={{ width: 18, height: 18, color: bundle.color }} />
        </div>
        <div style={{ flex: 1 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 4 }}>{bundle.label}</h3>
          <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.5 }}>{bundle.desc}</p>
        </div>
      </div>

      {/* Includes chips */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
        {bundle.includes.map((inc) => (
          <span key={inc} style={{
            fontSize: 10, padding: "3px 8px", borderRadius: 99,
            backgroundColor: `${bundle.color}10`, color: bundle.color,
            border: `1px solid ${bundle.color}25`, fontWeight: 600,
          }}>{inc}</span>
        ))}
      </div>

      {/* Download buttons */}
      <div style={{ display: "flex", gap: 8 }}>
        {FORMATS.map((fmt) => {
          const FmtIcon = fmt.icon
          const isPrimary = fmt.id === "markdown"
          const isPdf = fmt.id === "pdf"
          return (
            <button
              key={fmt.id}
              onClick={() => downloadBundle(projectId, bundle.id, fmt.id)}
              style={{
                flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
                gap: 6, padding: "8px 0", borderRadius: 8, cursor: "pointer",
                border: `1px solid ${isPrimary ? bundle.color : isPdf ? "#ef4444" : C.border}`,
                backgroundColor: isPrimary ? bundle.color : isPdf ? "#fff1f2" : C.card,
                color: isPrimary ? "#fff" : isPdf ? "#ef4444" : C.sub,
                fontSize: 12, fontWeight: 600, transition: "all 0.12s",
              }}
            >
              <Download style={{ width: 12, height: 12 }} />
              .{fmt.ext}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ── Info card ──────────────────────────────────────────────────────────────────
function FormatInfo() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginBottom: 24 }}>
      {FORMATS.map((fmt) => {
        const Icon = fmt.icon
        return (
          <div key={fmt.id} style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14, display: "flex", gap: 12, alignItems: "flex-start" }}>
            <div style={{ width: 34, height: 34, borderRadius: 8, backgroundColor: `${fmt.color}12`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Icon style={{ width: 15, height: 15, color: fmt.color }} />
            </div>
            <div>
              <p style={{ fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 3 }}>{fmt.label} (.{fmt.ext})</p>
              <p style={{ fontSize: 11, color: C.muted, lineHeight: 1.5 }}>{fmt.desc}</p>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────
export default function ExportsPage() {
  const params = useParams()
  const projectId = params?.id as string

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: C.bg }}>
      <PageHeader
        title="Export Center"
        description="Download your complete blueprint as Markdown or JSON — pick a bundle and format."
      />

      <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
        {/* Format explainer */}
        <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 12 }}>Export Formats</p>
        <FormatInfo />

        {/* Bundles */}
        <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 12 }}>Export Bundles</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
          {BUNDLES.map((bundle) => (
            <BundleCard key={bundle.id} bundle={bundle} projectId={projectId} />
          ))}
        </div>
      </div>
    </div>
  )
}
