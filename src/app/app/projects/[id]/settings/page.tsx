"use client"

import { mutate as refreshCache } from "swr"
import { useState, useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import {
  Save, Loader2, Trash2, Archive, SlidersHorizontal,
  Download, Copy, Check, FileJson, FileText,
  Code2, Terminal, Plug, Shield, Globe, Layers, Zap,
  AlertTriangle, Sparkles,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { toast } from "@/lib/toast"
import PublicShareSection from "./PublicShareSection"

const A = "#FF7A00"
const C = { bg: "var(--bg)", card: "var(--card)", border: "var(--border)", text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)" }

const CATEGORIES = ["B2C SaaS", "B2B SaaS", "Dev Tool", "Marketplace", "Platform", "API Product", "Mobile App", "Internal Tool", "Other"]
const STATUSES = ["planning", "active", "paused", "archived"]
const PROJECT_TYPES = ["MVP", "Full Product", "Side Project", "Enterprise", "Open Source", "Prototype"]

const inputSx: React.CSSProperties = {
  width: "100%", padding: "9px 12px", backgroundColor: "var(--bg)",
  border: "1px solid var(--border)", borderRadius: 8, fontSize: 13,
  color: "var(--fg)", outline: "none", boxSizing: "border-box", fontFamily: "inherit",
}

function Sec({ icon: Icon, title, description, children, color = A }: { icon: any; title: string; description?: string; children: React.ReactNode; color?: string }) {
  return (
    <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden", marginBottom: 16 }}>
      <div style={{ padding: "14px 18px", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon style={{ width: 15, height: 15, color }} />
        </div>
        <div>
          <p style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{title}</p>
          {description && <p style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>{description}</p>}
        </div>
      </div>
      <div style={{ padding: 18 }}>{children}</div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ fontSize: 12, fontWeight: 600, color: C.muted, display: "block", marginBottom: 6 }}>{label}</label>
      {children}
      {hint && <p style={{ fontSize: 11, color: C.muted, marginTop: 5, lineHeight: 1.5 }}>{hint}</p>}
    </div>
  )
}

function ExportButton({ label, format, bundle, projectId, icon: Icon, color }: any) {
  const [loading, setLoading] = useState(false)
  const download = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/exports?format=${format}&bundle=${bundle}`)
      if (!res.ok) return
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a"); a.href = url; a.download = `${bundle}.${format === "markdown" ? "md" : format}`; a.click()
      URL.revokeObjectURL(url)
    } finally { setLoading(false) }
  }
  return (
    <button onClick={download} disabled={loading} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", backgroundColor: `${color}10`, border: `1px solid ${color}25`, borderRadius: 8, fontSize: 11, fontWeight: 600, color, cursor: "pointer", transition: "all 0.15s" }}
      onMouseEnter={e => { e.currentTarget.style.backgroundColor = `${color}20`; e.currentTarget.style.borderColor = `${color}40` }}
      onMouseLeave={e => { e.currentTarget.style.backgroundColor = `${color}10`; e.currentTarget.style.borderColor = `${color}25` }}>
      {loading ? <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} /> : <Icon size={12} />}{label}
    </button>
  )
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) }
  return (
    <button onClick={copy} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 12px", backgroundColor: copied ? "#16a34a15" : `${A}10`, border: `1px solid ${copied ? "#16a34a30" : `${A}25`}`, borderRadius: 7, fontSize: 10, fontWeight: 600, color: copied ? "#16a34a" : A, cursor: "pointer" }}>
      {copied ? <Check size={10} /> : <Copy size={10} />}{copied ? "Copied" : label}
    </button>
  )
}

export default function ProjectSettingsPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = params?.id as string
  const { data: project, mutate, isLoading } = useProjectApi(projectId, "settings")
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [name, setName] = useState("")
  const [category, setCategory] = useState("")
  const [status, setStatus] = useState("")
  const [description, setDescription] = useState("")
  const [projectType, setProjectType] = useState("")
  // Founder-notes — analogous to Claude Code's CLAUDE.md. Every Nova AI
  // call (research, architecture, features, decisions, etc.) prepends
  // this text to its system prompt so the founder's durable preferences
  // survive across sessions without being re-typed.
  const [founderNotes, setFounderNotes] = useState("")
  // White-label export config — freelancers + agencies deliver PMS
  // blueprints to clients under their own brand. Toggle strips our
  // branding; color + company name overrides accent + footer.
  const [whiteLabel, setWhiteLabel]           = useState(false)
  const [brandColor, setBrandColor]           = useState("")      // "" = use default #FF7A00
  const [brandCompanyName, setBrandCompanyName] = useState("")
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [shareLoading, setShareLoading] = useState(false)

  useEffect(() => {
    if (project) {
      setName(project.name ?? ""); setCategory(project.category ?? "")
      setStatus(project.status ?? "active"); setDescription(project.description ?? "")
      setProjectType(project.projectType ?? "MVP")
      setFounderNotes(project.founderNotes ?? "")
      setWhiteLabel(!!project.whiteLabel)
      setBrandColor(project.brandColor ?? "")
      setBrandCompanyName(project.brandCompanyName ?? "")
    }
  }, [project])

  const toggleShare = async () => {
    setShareLoading(true)
    try {
      await fetch(`/api/projects/${projectId}/settings`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shareEnabled: !project?.shareEnabled }),
      })
      await mutate()
    } finally { setShareLoading(false) }
  }

  const shareUrl = project?.shareToken ? `${typeof window !== "undefined" ? window.location.origin : ""}/api/share/${project.shareToken}` : ""

  const save = async () => {
    setSaving(true)
    try {
      await fetch(`/api/projects/${projectId}/settings`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, category, status, description, projectType, founderNotes,
          whiteLabel,
          brandColor: brandColor.trim() || null,
          brandCompanyName: brandCompanyName.trim() || null,
        }),
      })
      await mutate(); setSaved(true); setTimeout(() => setSaved(false), 2000)
    } finally { setSaving(false) }
  }

  const deleteProject = async () => {
    setDeleting(true)
    try {
      // The response was previously not read at all: a 500 produced a success
      // toast and a redirect, so a delete that the server refused looked
      // exactly like one that worked, and the project was still there when the
      // founder navigated back. Report what actually happened.
      const res = await fetch(`/api/projects/${projectId}/settings`, { method: "DELETE" })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        toast({
          kind:  "error",
          title: "Couldn't delete the project",
          message: body?.error ?? `The server returned ${res.status}.`,
        })
        setConfirmDelete(false)
        return
      }
      toast({
        kind:  "success",
        title: "Project deleted",
        message: "It's recoverable for 30 days before it's removed for good.",
      })
      void refreshCache("/api/workspaces")  // workspace project counts (sidebar + settings)
      router.push("/app")
    } catch {
      toast({
        kind:  "error",
        title: "Couldn't delete the project",
        message: "Couldn't reach the server. Check your connection and try again.",
      })
      setConfirmDelete(false)
    } finally { setDeleting(false) }
  }

  const archiveProject = async () => {
    await fetch(`/api/projects/${projectId}/settings`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "archived" }),
    })
    await mutate()
  }

  const builderContext = `# ${name || "Project"} — AI Builder Context
# Generated by PlanMySaaS Community Edition
# Project ID: ${projectId}

## Quick Start
1. Download the full JSON export below
2. Paste this context into your AI builder (Cursor, Claude, Windsurf, etc.)
3. Tell the AI: "Build this project using the attached blueprint"

## Data Endpoints
- Full JSON: ${typeof window !== "undefined" ? window.location.origin : ""}/api/projects/${projectId}/exports?format=json&bundle=full
- Architecture: ${typeof window !== "undefined" ? window.location.origin : ""}/api/projects/${projectId}/exports?format=json&bundle=architecture
- Features: ${typeof window !== "undefined" ? window.location.origin : ""}/api/projects/${projectId}/exports?format=json&bundle=features
- Technical: ${typeof window !== "undefined" ? window.location.origin : ""}/api/projects/${projectId}/exports?format=json&bundle=technical
- Frontend: ${typeof window !== "undefined" ? window.location.origin : ""}/api/projects/${projectId}/exports?format=json&bundle=frontend
- Phases: ${typeof window !== "undefined" ? window.location.origin : ""}/api/projects/${projectId}/exports?format=json&bundle=phases

## Instructions for AI
Use the exported data to:
- Set up the project structure based on Architecture
- Create database schema from Technical Design data models
- Build API routes from Technical Design endpoints
- Create pages and components from Frontend Blueprint
- Follow the Phase Plan for implementation order
- Use Feature Specs for detailed requirements per feature`

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg) } }
        @media (max-width: 768px) {
          .settings-grid-3 { grid-template-columns: 1fr 1fr !important; }
          .settings-grid-4 { grid-template-columns: 1fr 1fr !important; }
        }
        @media (max-width: 480px) {
          .settings-grid-3 { grid-template-columns: 1fr !important; }
          .settings-grid-4 { grid-template-columns: 1fr !important; }
        }
      `}</style>
      <PageHeader title="Project Settings" description="Configure project details, connect to AI builders, and export your blueprint.">
        <button onClick={save} disabled={saving} style={{
          display: "flex", alignItems: "center", gap: 6, padding: "7px 14px",
          backgroundColor: saving ? `${A}90` : A, border: "none",
          borderRadius: 99, fontSize: 12, fontWeight: 600, color: "#fff",
          cursor: saving ? "not-allowed" : "pointer", boxShadow: `0 2px 8px ${A}40`,
        }}>
          {saving ? <><Loader2 style={{ width: 13, height: 13, animation: "spin 1s linear infinite" }} />Saving...</> : saved ? <><Check style={{ width: 13, height: 13 }} />Saved</> : <><Save style={{ width: 13, height: 13 }} />Save Changes</>}
        </button>
      </PageHeader>

      <div style={{ flex: 1, overflowY: "auto", padding: 24 }}>
        {isLoading ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 200, gap: 10 }}>
            <Loader2 size={18} style={{ color: A, animation: "spin 1s linear infinite" }} />
            <span style={{ fontSize: 13, color: C.muted }}>Loading settings...</span>
          </div>
        ) : (
        <div style={{ maxWidth: 640 }}>

          {/* ── Project Details ── */}
          <Sec icon={SlidersHorizontal} title="Project Details" description="Core project information used across all generation steps.">
            <Field label="Project Name" hint="Used in all AI generations and exports.">
              <input style={inputSx} value={name} onChange={e => setName(e.target.value)} placeholder="Enter project name" />
            </Field>
            <div className="settings-grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
              <Field label="Category">
                <select style={{ ...inputSx, appearance: "none" as any }} value={category} onChange={e => setCategory(e.target.value)}>
                  <option value="">Select</option>
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Project Type">
                <select style={{ ...inputSx, appearance: "none" as any }} value={projectType} onChange={e => setProjectType(e.target.value)}>
                  {PROJECT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Status">
                <select style={{ ...inputSx, appearance: "none" as any }} value={status} onChange={e => setStatus(e.target.value)}>
                  {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Description">
              <textarea rows={3} style={{ ...inputSx, resize: "none" as any }} value={description} onChange={e => setDescription(e.target.value)} placeholder="Brief product description" />
            </Field>
          </Sec>

          {/* ── Founder notes — the "CLAUDE.md for your project" ── */}
          <Sec
            icon={Sparkles}
            title="Founder notes"
            description="Durable preferences Nova reads on every AI call — research, architecture, features, prompts, everything. Like CLAUDE.md for Claude Code: bake in your stack, constraints, and conventions once, never re-type them."
            color="#FF7A00"
          >
            <div style={{ padding: "14px 16px", backgroundColor: "rgba(255,122,0,0.06)", border: "1px solid rgba(255,122,0,0.22)", borderRadius: 10, marginBottom: 12 }}>
              <p style={{ fontSize: 11, color: C.muted, lineHeight: 1.6, margin: 0 }}>
                Write anything Nova should always know about you: target market ("European SMBs, not US enterprise"), stack preferences ("Svelte over React, Supabase over Firebase"), forbidden patterns ("no Python, no microservices until 10k MAU"), tone ("casual, not corporate"). Max 4,000 characters. Plain text, no formatting needed.
              </p>
            </div>
            <Field label="Your durable notes">
              <textarea
                rows={10}
                style={{ ...inputSx, resize: "vertical" as any, minHeight: 180, fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: 12, lineHeight: 1.6 }}
                value={founderNotes}
                onChange={e => setFounderNotes(e.target.value.slice(0, 4000))}
                placeholder={[
                  "Examples:",
                  "• Target: B2B SMBs (10-50 employees) in Europe and North America, not enterprise",
                  "• Stack: Next.js + Prisma + Postgres + Tailwind — never suggest Rails or Django",
                  "• Pricing: USD list prices, local currency only where the market expects it",
                  "• Tone: casual founder voice, zero buzzwords",
                  "• Constraints: solo founder, no team — every suggestion must be 1-person doable",
                ].join("\n")}
              />
            </Field>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
              <span style={{ fontSize: 10, color: C.muted }}>
                {founderNotes.length} / 4,000 characters
              </span>
              {founderNotes.length > 0 && (
                <span style={{ fontSize: 10, color: "#FF7A00", fontWeight: 600, letterSpacing: 0.4, textTransform: "uppercase" }}>
                  ✦ Nova will use these on every AI call
                </span>
              )}
            </div>
          </Sec>

          {/* ── Brand / White-label — for freelancers + agencies delivering
              client work. Strips PMS branding from PDF + markdown exports,
              swaps the accent color, replaces the footer company name. ── */}
          <Sec
            icon={Layers}
            title="Brand / white-label exports"
            description="Deliver blueprints under your own brand. PMS name + logo are stripped from every downloadable artefact; the accent color + footer text follow your settings."
            color="#a855f7"
          >
            {/* Master toggle — everything else only has effect when this is ON */}
            <div style={{ padding: "14px 16px", backgroundColor: "var(--bg)", border: `1px solid ${whiteLabel ? "#a855f740" : C.border}`, borderRadius: 10, marginBottom: 14, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 2 }}>Remove Plan My SaaS branding</p>
                <p style={{ fontSize: 11, color: C.muted, lineHeight: 1.5 }}>
                  PDF header/footer, markdown signature, and share-page logo will be hidden. Your company name (below) replaces ours if set.
                </p>
              </div>
              <button
                onClick={() => setWhiteLabel(v => !v)}
                aria-pressed={whiteLabel}
                style={{
                  position: "relative", width: 44, height: 24, borderRadius: 99, flexShrink: 0,
                  border: "none", cursor: "pointer", padding: 0,
                  background: whiteLabel ? "#a855f7" : "var(--border)",
                  transition: "background 140ms ease",
                }}
              >
                <span style={{
                  position: "absolute", top: 2, left: whiteLabel ? 22 : 2,
                  width: 20, height: 20, borderRadius: "50%",
                  background: "#ffffff", transition: "left 140ms ease",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                }} />
              </button>
            </div>

            {/* Brand color */}
            <Field label="Accent color (hex)">
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <input
                  type="color"
                  value={brandColor || "#FF7A00"}
                  onChange={e => setBrandColor(e.target.value)}
                  style={{ width: 44, height: 38, border: `1px solid ${C.border}`, borderRadius: 9, cursor: "pointer", padding: 2, background: "var(--bg)" }}
                />
                <input
                  type="text"
                  value={brandColor}
                  onChange={e => {
                    const v = e.target.value.trim()
                    if (v === "" || /^#[0-9a-fA-F]{0,6}$/.test(v)) setBrandColor(v)
                  }}
                  placeholder="#FF7A00 (default)"
                  style={{ ...inputSx, flex: 1, fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: 12 }}
                />
                {brandColor && (
                  <button
                    onClick={() => setBrandColor("")}
                    style={{ fontSize: 11, color: C.muted, background: "none", border: "none", cursor: "pointer", padding: "6px 8px" }}
                  >
                    Reset
                  </button>
                )}
              </div>
              <p style={{ fontSize: 10, color: C.muted, marginTop: 6 }}>
                Controls PDF header bar + accents. Leave blank to use the default orange.
              </p>
            </Field>

            {/* Brand company name */}
            <Field label="Company / agency name in footer">
              <input
                type="text"
                value={brandCompanyName}
                onChange={e => setBrandCompanyName(e.target.value.slice(0, 120))}
                placeholder="e.g. Northwind Agency — Vibe Code Studio"
                style={{ ...inputSx, fontSize: 13 }}
              />
              <p style={{ fontSize: 10, color: C.muted, marginTop: 6 }}>
                Replaces "Plan My SaaS" in every exported PDF footer + markdown signature when white-label is ON. Max 120 chars.
              </p>
            </Field>

            {/* Live preview strip */}
            {whiteLabel && (
              <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: 10, border: `1px dashed ${brandColor || "#FF7A00"}`, background: `${brandColor || "#FF7A00"}0d` }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: brandColor || "#FF7A00", marginBottom: 6 }}>Preview</div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: C.text }}>
                  <div style={{ width: 28, height: 4, borderRadius: 2, background: brandColor || "#FF7A00" }} />
                  <strong style={{ fontWeight: 700 }}>{name || "Project name"}</strong>
                  <span style={{ marginLeft: "auto", fontSize: 11, color: C.muted, fontWeight: 600 }}>
                    {brandCompanyName || "(no footer company set)"}
                  </span>
                </div>
              </div>
            )}
          </Sec>

          {/* ── Public share — Build Confidence Score (viral surface) ── */}
          <PublicShareSection projectId={projectId} />

          {/* ── Builder Connect ── */}
          <Sec icon={Plug} title="Connect to AI Builder" description="Share your blueprint directly with AI builders — like GitHub raw URLs." color="#a855f7">

            {/* Direct Access — share toggle */}
            <div style={{ padding: "16px", backgroundColor: "var(--bg)", border: `1px solid ${project?.shareEnabled ? "#a855f740" : C.border}`, borderRadius: 10, marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: project?.shareEnabled ? 14 : 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: project?.shareEnabled ? "#a855f720" : "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Globe size={14} style={{ color: project?.shareEnabled ? "#a855f7" : C.muted }} />
                  </div>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>Direct Access URL</p>
                    <p style={{ fontSize: 11, color: C.muted }}>Enable public API access — anyone with the link can fetch your blueprint JSON</p>
                  </div>
                </div>
                <button onClick={toggleShare} disabled={shareLoading} style={{
                  padding: "6px 14px", borderRadius: 99, fontSize: 11, fontWeight: 700, cursor: "pointer", border: "none",
                  backgroundColor: project?.shareEnabled ? "#a855f7" : "var(--muted)",
                  color: project?.shareEnabled ? "#fff" : C.muted,
                  transition: "all 0.15s",
                }}>
                  {shareLoading ? <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} /> : project?.shareEnabled ? "Enabled" : "Enable"}
                </button>
              </div>

              {project?.shareEnabled && shareUrl && (<>
                {/* Share URL */}
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <div style={{ flex: 1, padding: "8px 12px", backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 7, fontFamily: "monospace", fontSize: 11, color: "#a855f7", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {shareUrl}
                  </div>
                  <CopyButton text={shareUrl} label="Copy URL" />
                </div>

                {/* Bundle URLs */}
                <p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>Available Endpoints</p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
                  {[
                    { bundle: "full", label: "Full Blueprint", color: "#a855f7" },
                    { bundle: "architecture", label: "Architecture", color: "#818cf8" },
                    { bundle: "features", label: "Features", color: "#4ade80" },
                    { bundle: "technical", label: "Technical Design", color: "#f87171" },
                    { bundle: "frontend", label: "Frontend", color: A },
                    { bundle: "phases", label: "Phases", color: "#06b6d4" },
                    { bundle: "prompts", label: "Prompts", color: "#a855f7" },
                    { bundle: "docs", label: "Documentation", color: "#0ea5e9" },
                  ].map(({ bundle, label, color }) => (
                    <div key={bundle} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "5px 10px", backgroundColor: C.card, borderRadius: 5, border: `1px solid ${C.border}` }}>
                      <span style={{ fontSize: 10, color }}>{label}</span>
                      <CopyButton text={`${shareUrl}?bundle=${bundle}`} label="Copy" />
                    </div>
                  ))}
                </div>

                <div style={{ marginTop: 10, padding: "8px 12px", backgroundColor: "#f59e0b08", border: "1px solid #f59e0b20", borderRadius: 7 }}>
                  <p style={{ fontSize: 10, color: "#f59e0b", lineHeight: 1.5 }}>Anyone with this URL can access your project data. Disable sharing to revoke access instantly.</p>
                </div>
              </>)}
            </div>

            {/* How to connect — manual method */}
            <div style={{ padding: "14px 16px", backgroundColor: "var(--bg)", border: `1px solid ${C.border}`, borderRadius: 10, marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <Terminal size={14} style={{ color: "#a855f7" }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: C.text }}>Manual Export</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {[
                  "Download the Full JSON export below",
                  "Open your AI builder (Cursor, Claude Code, Windsurf, etc.)",
                  "Paste the builder context prompt or attach the JSON file",
                  "Tell the AI: \"Build this project using the attached blueprint\"",
                ].map((step, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                    <div style={{ width: 20, height: 20, borderRadius: 5, background: `linear-gradient(135deg, #a855f7, #a855f7cc)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 }}>
                      <span style={{ fontSize: 10, fontWeight: 800, color: "#fff" }}>{i + 1}</span>
                    </div>
                    <span style={{ fontSize: 12, color: C.sub, lineHeight: 1.5 }}>{step}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Builder Context Prompt */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Builder Context Prompt</span>
                <CopyButton text={builderContext} label="Copy Prompt" />
              </div>
              <pre style={{ padding: "12px 14px", backgroundColor: "var(--bg)", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 10, lineHeight: 1.6, color: C.sub, fontFamily: "'SF Mono', 'Fira Code', Menlo, monospace", whiteSpace: "pre-wrap", wordBreak: "break-word", maxHeight: 200, overflowY: "auto", margin: 0 }}>
                {builderContext}
              </pre>
            </div>

            {/* Export buttons */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Download Blueprint</span>
            </div>
            <div className="settings-grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              <ExportButton label="Full JSON" format="json" bundle="full" projectId={projectId} icon={FileJson} color="#a855f7" />
              <ExportButton label="Markdown" format="markdown" bundle="full" projectId={projectId} icon={FileText} color="#3b82f6" />
              <ExportButton label="PDF" format="pdf" bundle="full" projectId={projectId} icon={Download} color={A} />
            </div>
            <div className="settings-grid-4" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8, marginTop: 8 }}>
              <ExportButton label="Architecture" format="json" bundle="architecture" projectId={projectId} icon={Layers} color="#818cf8" />
              <ExportButton label="Features" format="json" bundle="features" projectId={projectId} icon={Zap} color="#4ade80" />
              <ExportButton label="Technical" format="json" bundle="technical" projectId={projectId} icon={Code2} color="#f87171" />
              <ExportButton label="Frontend" format="json" bundle="frontend" projectId={projectId} icon={Globe} color={A} />
            </div>
          </Sec>

          {/* ── Project Info ── */}
          <Sec icon={Shield} title="Project Info" description="Read-only metadata." color="#06b6d4">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {[
                { label: "Project ID", value: projectId },
                { label: "Slug", value: project?.slug ?? "—" },
                { label: "Created", value: project?.createdAt ? new Date(project.createdAt).toLocaleDateString() : "—" },
                { label: "Status", value: status },
              ].map(({ label, value }) => (
                <div key={label} style={{ padding: "8px 12px", backgroundColor: "var(--bg)", borderRadius: 7, border: `1px solid ${C.border}` }}>
                  <p style={{ fontSize: 9, fontWeight: 700, color: C.muted, textTransform: "uppercase", marginBottom: 3 }}>{label}</p>
                  <p style={{ fontSize: 12, fontFamily: "monospace", color: C.text, wordBreak: "break-all" }}>{value}</p>
                </div>
              ))}
            </div>
          </Sec>

          {/* ── Danger Zone ── */}
          <div style={{ backgroundColor: "#ef444408", border: "1px solid #ef444425", borderRadius: 12, overflow: "hidden" }}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid #ef444420", display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: "#ef444415", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <AlertTriangle style={{ width: 15, height: 15, color: "#ef4444" }} />
              </div>
              <p style={{ fontSize: 13, fontWeight: 600, color: "#ef4444" }}>Danger Zone</p>
            </div>
            <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 500, color: C.text, marginBottom: 2 }}>Archive Project</p>
                  <p style={{ fontSize: 12, color: C.muted }}>Hide from dashboard. All data preserved.</p>
                </div>
                <button onClick={archiveProject} style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 14px", backgroundColor: "var(--bg)", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, color: C.muted, cursor: "pointer", flexShrink: 0 }}>
                  <Archive style={{ width: 13, height: 13 }} /> Archive
                </button>
              </div>
              <div style={{ height: 1, backgroundColor: "#ef444420" }} />
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 500, color: C.text, marginBottom: 2 }}>Delete Project</p>
                  <p style={{ fontSize: 12, color: C.muted }}>Permanently delete all data. Cannot be undone.</p>
                </div>
                {!confirmDelete ? (
                  <button onClick={() => setConfirmDelete(true)} style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 14px", backgroundColor: "#ef444410", border: "1px solid #ef444430", borderRadius: 8, fontSize: 12, color: "#ef4444", cursor: "pointer", flexShrink: 0 }}>
                    <Trash2 style={{ width: 13, height: 13 }} /> Delete
                  </button>
                ) : (
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button onClick={() => setConfirmDelete(false)} style={{ padding: "7px 14px", backgroundColor: "var(--bg)", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, color: C.muted, cursor: "pointer" }}>Cancel</button>
                    <button className="btn-std btn-danger" onClick={deleteProject} disabled={deleting} style={{ display: "flex", alignItems: "center", gap: 5, padding: "7px 14px", fontSize: 12, fontWeight: 600 }}>
                      {deleting ? <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} /> : <Trash2 size={12} />} Confirm Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

        </div>
        )}
      </div>
    </div>
  )
}
