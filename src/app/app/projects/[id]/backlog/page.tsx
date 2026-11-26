"use client"

import { useState, useEffect, useMemo } from "react"
import { useParams, useRouter } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import { toast } from "@/lib/toast"
import {
  MessageSquare, Bug, Sparkles, GitPullRequest, Plus, Trash2,
  ChevronRight, Loader2, AlertTriangle, CheckCircle2, Clock,
  XCircle, ArrowRight, Filter, Play, X,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"

const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", teal: "#14b8a6", pink: "#ec4899",
}

const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12,
  padding: "16px 18px", position: "relative", overflow: "hidden",
  transition: "all 0.15s ease", ...extra,
})

// ── Type config ──────────────────────────────────────────────────────────
type BacklogType = "feedback" | "bugs" | "improvements" | "change-requests"

const TYPE_CONFIG: Record<BacklogType, { label: string; icon: any; color: string; apiKey: string; addLabel: string }> = {
  feedback:          { label: "Feedback",         icon: MessageSquare,   color: "#8b5cf6", apiKey: "feedback",         addLabel: "Log Feedback" },
  bugs:              { label: "Bugs",             icon: Bug,             color: "#ef4444", apiKey: "bugs",             addLabel: "Report Bug" },
  improvements:      { label: "Improvements",     icon: Sparkles,        color: "#14b8a6", apiKey: "improvements",     addLabel: "Add Improvement" },
  "change-requests": { label: "Change Requests",  icon: GitPullRequest,  color: "#f59e0b", apiKey: "change-requests",  addLabel: "New Request" },
}

const PRIORITY_COLORS: Record<string, string> = { low: "#22c55e", medium: "#f59e0b", high: "#f97316", critical: "#ef4444" }
const STATUS_COLORS: Record<string, string> = {
  open: "#f97316", proposed: "#94a3b8", accepted: "#6366f1", in_progress: "#f59e0b",
  done: "#22c55e", fixed: "#22c55e", wont_fix: "#94a3b8", wont_do: "#94a3b8",
  duplicate: "#94a3b8", rejected: "#ef4444", converted: "#6366f1",
}

function statusLabel(s: string) { return s.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()) }

// ── Main Page ────────────────────────────────────────────────────────────
export default function BacklogPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = params?.id as string
  const [activeType, setActiveType] = useState<BacklogType>("feedback")
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string>("all")

  // ── Form state (shared across types) ──
  const [formTitle, setFormTitle] = useState("")
  const [formDesc, setFormDesc] = useState("")
  const [formPriority, setFormPriority] = useState("medium")
  // Type-specific
  const [formSentiment, setFormSentiment] = useState("neutral")
  const [formSource, setFormSource] = useState("")
  const [formSeverity, setFormSeverity] = useState("medium")
  const [formModule, setFormModule] = useState("")
  const [formCategory, setFormCategory] = useState("Feature")
  const [formType, setFormType] = useState("improvement")
  const [submitting, setSubmitting] = useState(false)

  const cfg = TYPE_CONFIG[activeType]
  const { data: items = [], mutate } = useProjectApi(projectId, cfg.apiKey)

  // Auto-refresh on Nova task complete (any kind).
  useNovaTaskEvents(projectId, [], { onComplete: () => { void mutate() } })

  // Reset form when switching types
  useEffect(() => {
    setExpandedId(null)
    setCreating(false)
    setStatusFilter("all")
    setFormTitle("")
    setFormDesc("")
  }, [activeType])

  // ── Filter items by status ──
  const filtered = useMemo(() => {
    if (statusFilter === "all") return items
    return items.filter((i: any) => i.status === statusFilter)
  }, [items, statusFilter])

  // ── Status counts ──
  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: items.length }
    items.forEach((i: any) => { counts[i.status] = (counts[i.status] ?? 0) + 1 })
    return counts
  }, [items])

  const statuses = Object.keys(statusCounts).filter(s => s !== "all")

  // ── Create item ──
  const handleCreate = async () => {
    if (!formTitle.trim()) return
    setSubmitting(true)
    try {
      const body: any = { title: formTitle.trim(), description: formDesc.trim(), priority: formPriority }

      if (activeType === "feedback") {
        body.sentiment = formSentiment
        body.source = formSource || "Manual"
        body.category = formCategory
      } else if (activeType === "bugs") {
        body.severity = formSeverity
        body.module = formModule
      } else if (activeType === "improvements") {
        body.category = formCategory
      } else if (activeType === "change-requests") {
        body.type = formType
      }

      await fetch(`/api/projects/${projectId}/${cfg.apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      await mutate()
      setCreating(false)
      setFormTitle("")
      setFormDesc("")
    } finally { setSubmitting(false) }
  }

  // ── Update status ──
  const updateStatus = async (itemId: string, status: string) => {
    await fetch(`/api/projects/${projectId}/${cfg.apiKey}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: itemId, status }),
    })
    await mutate()
  }

  // ── Convert to Change Request ──
  const convertToChangeRequest = async (item: any) => {
    const typeMap: Record<string, string> = { feedback: "improvement", bugs: "fix", improvements: "improvement" }
    await fetch(`/api/projects/${projectId}/change-requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: item.title,
        description: item.description || item.rationale || "",
        type: typeMap[activeType] ?? "improvement",
        priority: item.priority ?? "medium",
        [`linked${activeType === "feedback" ? "Feedback" : activeType === "bugs" ? "Bug" : "Improvement"}Id`]: item.id,
      }),
    })
    toast({ kind: "success", title: "Converted to change request", duration: 3000 })
    // Switch to change-requests tab to show the new item
    setActiveType("change-requests")
  }

  // Applying is the step that was missing: until now a change request could be
  // written, converted and marked accepted while the project it described
  // stayed exactly as it was. This asks which records the change actually
  // touches and stages an edit to each for review — it writes nothing itself.
  const [applying, setApplying] = useState<string | null>(null)
  const applyChangeRequest = async (item: any) => {
    setApplying(item.id)
    try {
      const res = await fetch(`/api/projects/${projectId}/change-requests/${item.id}/apply`, { method: "POST" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error ?? "Could not apply this change request")
      if (data.staged > 0) {
        toast({
          kind: "success",
          title: `${data.staged} proposed edit${data.staged === 1 ? "" : "s"} ready to review`,
          message: data.summary,
          duration: 6000,
        })
        router.push(data.reviewHref)
      } else {
        toast({ kind: "info", title: "Nothing needed changing", message: data.summary, duration: 6000 })
      }
      await mutate()
    } catch (e: any) {
      toast({ kind: "error", title: e?.message ?? "Could not apply this change request" })
    } finally {
      setApplying(null)
    }
  }

  // ── Delete item ──
  const deleteItem = async (itemId: string) => {
    // The response used to be discarded, so a delete that failed looked
    // identical to one that worked — the row simply came back.
    const res = await fetch(`/api/projects/${projectId}/${cfg.apiKey}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: itemId }),
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      toast({ kind: "error", title: body?.error ?? `Could not delete this ${cfg.label.toLowerCase()}` })
      return
    }
    await mutate()
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`
        @media (max-width: 768px) {
          .bl-type-tabs { gap: 2px !important; }
          .bl-type-tabs button { padding: 8px 10px !important; font-size: 11px !important; }
          .bl-content { padding: 14px !important; }
          .bl-item-badges > span:nth-child(n+3) { display: none; }
        }
        .bl-status-btn { transition: all 0.12s; }
        .bl-status-btn:hover { transform: translateY(-1px); box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
      `}</style>

      <PageHeader title="Backlog" description="Track feedback, bugs, improvements, and change requests — all in one place.">
        <button className="btn-std"
          onClick={() => setCreating(true)}
          style={{
            display: "flex", alignItems: "center", gap: 6,
            padding: "8px 16px",
            fontSize: 12, fontWeight: 700 }}
        >
          <Plus size={13} />{cfg.addLabel}
        </button>
      </PageHeader>

      {/* ═══ Type Tabs ═══ */}
      <div className="bl-type-tabs" style={{
        display: "flex", gap: 4, padding: "8px 16px",
        borderBottom: "1px solid var(--border)", backgroundColor: "var(--card)",
        overflowX: "auto", flexShrink: 0,
      }}>
        {(Object.entries(TYPE_CONFIG) as [BacklogType, typeof TYPE_CONFIG[BacklogType]][]).map(([key, t]) => {
          const isActive = activeType === key
          const Icon = t.icon
          return (
            <button key={key} onClick={() => setActiveType(key)} style={{
              display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
              padding: "9px 14px", fontSize: 12, border: "none",
              borderRadius: 8, cursor: "pointer", fontWeight: isActive ? 700 : 500,
              backgroundColor: isActive ? `${t.color}15` : "transparent",
              color: isActive ? t.color : C.muted,
              transition: "all 0.15s",
            }}>
              <Icon size={13} />{t.label}
              <span style={{
                fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 99, marginLeft: 2,
                backgroundColor: isActive ? `${t.color}20` : "var(--muted)",
                color: isActive ? t.color : C.muted,
              }}>{items.length}</span>
            </button>
          )
        })}
      </div>

      {/* ═══ Status Filter ═══ */}
      {items.length > 0 && (
        <div style={{
          display: "flex", gap: 4, padding: "6px 16px",
          borderBottom: "1px solid var(--border)", backgroundColor: "var(--card)",
          overflowX: "auto", flexShrink: 0,
        }}>
          <button onClick={() => setStatusFilter("all")} style={{
            padding: "5px 10px", fontSize: 10, fontWeight: statusFilter === "all" ? 700 : 500,
            borderRadius: 6, border: "none", cursor: "pointer",
            backgroundColor: statusFilter === "all" ? `${cfg.color}15` : "transparent",
            color: statusFilter === "all" ? cfg.color : C.muted,
          }}>All ({statusCounts.all})</button>
          {statuses.map(s => (
            <button key={s} onClick={() => setStatusFilter(s)} style={{
              padding: "5px 10px", fontSize: 10, fontWeight: statusFilter === s ? 700 : 500,
              borderRadius: 6, border: "none", cursor: "pointer",
              backgroundColor: statusFilter === s ? `${STATUS_COLORS[s] ?? cfg.color}15` : "transparent",
              color: statusFilter === s ? (STATUS_COLORS[s] ?? cfg.color) : C.muted,
            }}>{statusLabel(s)} ({statusCounts[s]})</button>
          ))}
        </div>
      )}

      {/* ═══ Content ═══ */}
      <div className="bl-content" style={{ flex: 1, overflowY: "auto", padding: "16px 20px 40px" }}>

        {/* Create Form */}
        {creating && (
          <div style={{ ...card({ marginBottom: 14, borderLeft: `4px solid ${cfg.color}` }) }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: cfg.color, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 12 }}>New {cfg.label.replace(/s$/, "")}</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input value={formTitle} onChange={e => setFormTitle(e.target.value)} placeholder="Title" style={{ width: "100%", padding: "10px 12px", fontSize: 13, borderRadius: 8, border: "1px solid var(--border)", backgroundColor: "var(--bg)", color: C.text, outline: "none" }} />
              <textarea value={formDesc} onChange={e => setFormDesc(e.target.value)} placeholder="Description (optional)" rows={3} style={{ width: "100%", padding: "10px 12px", fontSize: 12, borderRadius: 8, border: "1px solid var(--border)", backgroundColor: "var(--bg)", color: C.text, outline: "none", resize: "vertical" }} />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <select value={formPriority} onChange={e => setFormPriority(e.target.value)} style={{ padding: "8px 12px", fontSize: 11, borderRadius: 7, border: "1px solid var(--border)", backgroundColor: "var(--bg)", color: C.text }}>
                  <option value="low">Low Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="high">High Priority</option>
                  <option value="critical">Critical</option>
                </select>
                {/* Type-specific fields */}
                {activeType === "feedback" && (
                  <>
                    <select value={formSentiment} onChange={e => setFormSentiment(e.target.value)} style={{ padding: "8px 12px", fontSize: 11, borderRadius: 7, border: "1px solid var(--border)", backgroundColor: "var(--bg)", color: C.text }}>
                      <option value="positive">Positive</option>
                      <option value="neutral">Neutral</option>
                      <option value="negative">Negative</option>
                    </select>
                    <input value={formSource} onChange={e => setFormSource(e.target.value)} placeholder="Source (e.g. Interview)" style={{ padding: "8px 12px", fontSize: 11, borderRadius: 7, border: "1px solid var(--border)", backgroundColor: "var(--bg)", color: C.text, width: 140 }} />
                  </>
                )}
                {activeType === "bugs" && (
                  <>
                    <select value={formSeverity} onChange={e => setFormSeverity(e.target.value)} style={{ padding: "8px 12px", fontSize: 11, borderRadius: 7, border: "1px solid var(--border)", backgroundColor: "var(--bg)", color: C.text }}>
                      <option value="low">Low Severity</option>
                      <option value="medium">Medium Severity</option>
                      <option value="high">High Severity</option>
                      <option value="critical">Critical Severity</option>
                    </select>
                    <input value={formModule} onChange={e => setFormModule(e.target.value)} placeholder="Affected module" style={{ padding: "8px 12px", fontSize: 11, borderRadius: 7, border: "1px solid var(--border)", backgroundColor: "var(--bg)", color: C.text, width: 140 }} />
                  </>
                )}
                {activeType === "improvements" && (
                  <select value={formCategory} onChange={e => setFormCategory(e.target.value)} style={{ padding: "8px 12px", fontSize: 11, borderRadius: 7, border: "1px solid var(--border)", backgroundColor: "var(--bg)", color: C.text }}>
                    {["UI/UX", "Performance", "Architecture", "Feature", "Security", "DX", "Other"].map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}
                {activeType === "change-requests" && (
                  <select value={formType} onChange={e => setFormType(e.target.value)} style={{ padding: "8px 12px", fontSize: 11, borderRadius: 7, border: "1px solid var(--border)", backgroundColor: "var(--bg)", color: C.text }}>
                    {["feature", "improvement", "fix", "removal", "breaking_change"].map(t => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
                  </select>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button onClick={() => setCreating(false)} style={{ padding: "8px 14px", fontSize: 12, borderRadius: 7, border: "1px solid var(--border)", backgroundColor: "transparent", color: C.muted, cursor: "pointer" }}>Cancel</button>
                <button className="btn-std" onClick={handleCreate} disabled={submitting || !formTitle.trim()} style={{ padding: "8px 16px", fontSize: 12, fontWeight: 700, opacity: submitting ? 0.6 : 1 }}>
                  {submitting ? "Saving..." : "Save"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Empty State */}
        {items.length === 0 && !creating && (
          <EmptyState
            icon={cfg.icon}
            title={`No ${cfg.label.toLowerCase()} yet`}
            description={`Start tracking ${cfg.label.toLowerCase()} for this project. Click "${cfg.addLabel}" to add your first entry.`}
            action={
              <button className="btn-std" onClick={() => setCreating(true)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "10px 18px", fontSize: 13, fontWeight: 700 }}>
                <Plus size={13} />{cfg.addLabel}
              </button>
            }
          />
        )}

        {/* Item List */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map((item: any) => {
            const isExpanded = expandedId === item.id
            const pColor = PRIORITY_COLORS[item.priority] ?? C.muted
            const sColor = STATUS_COLORS[item.status] ?? C.muted

            return (
              <div key={item.id}>
                <div
                  onClick={() => setExpandedId(isExpanded ? null : item.id)}
                  style={{
                    ...card({
                      cursor: "pointer",
                      borderLeft: `3px solid ${cfg.color}`,
                      ...(isExpanded ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottom: "none" } : {}),
                    }),
                  }}
                  onMouseEnter={e => { if (!isExpanded) e.currentTarget.style.borderColor = `${cfg.color}40` }}
                  onMouseLeave={e => { if (!isExpanded) e.currentTarget.style.borderColor = "var(--border)" }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: C.text, flex: 1 }}>{item.title}</p>
                    <div className="bl-item-badges" style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 9, fontWeight: 700, padding: "2px 7px", borderRadius: 99, backgroundColor: `${sColor}15`, color: sColor, border: `1px solid ${sColor}25` }}>{statusLabel(item.status)}</span>
                      <span style={{ fontSize: 9, fontWeight: 700, padding: "2px 7px", borderRadius: 99, backgroundColor: `${pColor}15`, color: pColor, border: `1px solid ${pColor}25` }}>{item.priority}</span>
                      {/* Type-specific badges */}
                      {item.sentiment && <span style={{ fontSize: 9, padding: "2px 6px", borderRadius: 99, backgroundColor: item.sentiment === "positive" ? "#22c55e15" : item.sentiment === "negative" ? "#ef444415" : "var(--muted)", color: item.sentiment === "positive" ? "#22c55e" : item.sentiment === "negative" ? "#ef4444" : C.muted }}>{item.sentiment}</span>}
                      {item.severity && <span style={{ fontSize: 9, padding: "2px 6px", borderRadius: 99, backgroundColor: `${PRIORITY_COLORS[item.severity] ?? C.muted}15`, color: PRIORITY_COLORS[item.severity] ?? C.muted }}>{item.severity}</span>}
                      {item.type && activeType === "change-requests" && <span style={{ fontSize: 9, padding: "2px 6px", borderRadius: 99, backgroundColor: "var(--muted)", color: C.muted }}>{item.type.replace(/_/g, " ")}</span>}
                      {item.category && <span style={{ fontSize: 9, padding: "2px 6px", borderRadius: 99, backgroundColor: "var(--muted)", color: C.muted }}>{item.category}</span>}
                    </div>
                    <ChevronRight size={14} style={{ color: C.muted, transition: "transform 0.15s", transform: isExpanded ? "rotate(90deg)" : "none" }} />
                  </div>
                </div>

                {/* Expanded Detail */}
                {isExpanded && (
                  <div style={{
                    backgroundColor: "var(--card)", border: "1px solid var(--border)", borderTop: "none",
                    borderBottomLeftRadius: 12, borderBottomRightRadius: 12,
                    borderLeft: `3px solid ${cfg.color}`, padding: "14px 18px",
                  }}>
                    {/* Description */}
                    {(item.description || item.rationale) && (
                      <p style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.65, marginBottom: 14 }}>
                        {item.description || item.rationale}
                      </p>
                    )}
                    {/* Reproduction notes for bugs */}
                    {item.reproductionNotes && (
                      <div style={{ padding: "10px 12px", backgroundColor: "var(--bg)", borderRadius: 8, border: "1px solid var(--border)", marginBottom: 14 }}>
                        <p style={{ fontSize: 10, fontWeight: 700, color: C.error, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>Reproduction Notes</p>
                        <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{item.reproductionNotes}</p>
                      </div>
                    )}
                    {/* Module / Source / Author */}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
                      {item.module && <span style={{ fontSize: 10, padding: "3px 8px", borderRadius: 6, backgroundColor: "var(--bg)", border: "1px solid var(--border)", color: C.muted }}>Module: {item.module}</span>}
                      {item.source && <span style={{ fontSize: 10, padding: "3px 8px", borderRadius: 6, backgroundColor: "var(--bg)", border: "1px solid var(--border)", color: C.muted }}>Source: {item.source}</span>}
                      {item.authorName && <span style={{ fontSize: 10, padding: "3px 8px", borderRadius: 6, backgroundColor: "var(--bg)", border: "1px solid var(--border)", color: C.muted }}>By: {item.authorName}</span>}
                      {item.estimatedEffort && <span style={{ fontSize: 10, padding: "3px 8px", borderRadius: 6, backgroundColor: "var(--bg)", border: "1px solid var(--border)", color: C.muted }}>Effort: {item.estimatedEffort}</span>}
                      {item.affectedModules?.length > 0 && <span style={{ fontSize: 10, padding: "3px 8px", borderRadius: 6, backgroundColor: "var(--bg)", border: "1px solid var(--border)", color: C.muted }}>Modules: {item.affectedModules.join(", ")}</span>}
                    </div>
                    {/* Status Actions */}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <span style={{ fontSize: 10, color: C.muted, marginRight: 4 }}>Set status:</span>
                      {activeType === "feedback" && ["open", "converted"].map(s => (
                        <button key={s} onClick={() => updateStatus(item.id, s)} className="bl-status-btn" style={{ padding: "4px 10px", fontSize: 10, fontWeight: item.status === s ? 700 : 500, borderRadius: 6, border: `1px solid ${item.status === s ? (STATUS_COLORS[s] ?? cfg.color) + "40" : "var(--border)"}`, backgroundColor: item.status === s ? `${STATUS_COLORS[s] ?? cfg.color}15` : "transparent", color: item.status === s ? (STATUS_COLORS[s] ?? cfg.color) : C.muted, cursor: "pointer" }}>{statusLabel(s)}</button>
                      ))}
                      {activeType === "bugs" && ["open", "in_progress", "fixed", "wont_fix", "duplicate"].map(s => (
                        <button key={s} onClick={() => updateStatus(item.id, s)} className="bl-status-btn" style={{ padding: "4px 10px", fontSize: 10, fontWeight: item.status === s ? 700 : 500, borderRadius: 6, border: `1px solid ${item.status === s ? (STATUS_COLORS[s] ?? cfg.color) + "40" : "var(--border)"}`, backgroundColor: item.status === s ? `${STATUS_COLORS[s] ?? cfg.color}15` : "transparent", color: item.status === s ? (STATUS_COLORS[s] ?? cfg.color) : C.muted, cursor: "pointer" }}>{statusLabel(s)}</button>
                      ))}
                      {activeType === "improvements" && ["open", "accepted", "in_progress", "done", "wont_do"].map(s => (
                        <button key={s} onClick={() => updateStatus(item.id, s)} className="bl-status-btn" style={{ padding: "4px 10px", fontSize: 10, fontWeight: item.status === s ? 700 : 500, borderRadius: 6, border: `1px solid ${item.status === s ? (STATUS_COLORS[s] ?? cfg.color) + "40" : "var(--border)"}`, backgroundColor: item.status === s ? `${STATUS_COLORS[s] ?? cfg.color}15` : "transparent", color: item.status === s ? (STATUS_COLORS[s] ?? cfg.color) : C.muted, cursor: "pointer" }}>{statusLabel(s)}</button>
                      ))}
                      {activeType === "change-requests" && ["proposed", "accepted", "rejected", "in_progress", "done"].map(s => (
                        <button key={s} onClick={() => updateStatus(item.id, s)} className="bl-status-btn" style={{ padding: "4px 10px", fontSize: 10, fontWeight: item.status === s ? 700 : 500, borderRadius: 6, border: `1px solid ${item.status === s ? (STATUS_COLORS[s] ?? cfg.color) + "40" : "var(--border)"}`, backgroundColor: item.status === s ? `${STATUS_COLORS[s] ?? cfg.color}15` : "transparent", color: item.status === s ? (STATUS_COLORS[s] ?? cfg.color) : C.muted, cursor: "pointer" }}>{statusLabel(s)}</button>
                      ))}
                      <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                        {activeType === "change-requests" && item.status !== "rejected" && (
                          <button
                            onClick={() => applyChangeRequest(item)}
                            disabled={applying === item.id}
                            style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 10px", fontSize: 10, fontWeight: 700, borderRadius: 6, border: `1px solid ${ACCENT}40`, backgroundColor: `${ACCENT}10`, color: ACCENT, cursor: applying === item.id ? "default" : "pointer", opacity: applying === item.id ? 0.6 : 1 }}
                          >
                            <ArrowRight size={10} />{applying === item.id ? "Working…" : "Apply to project"}
                          </button>
                        )}
                        {activeType !== "change-requests" && (
                          <button onClick={() => { convertToChangeRequest(item); setExpandedId(null) }} style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 10px", fontSize: 10, fontWeight: 600, borderRadius: 6, border: `1px solid ${C.info}30`, backgroundColor: `${C.info}08`, color: C.info, cursor: "pointer" }}>
                            <ArrowRight size={10} />Convert to CR
                          </button>
                        )}
                        <button onClick={() => { deleteItem(item.id); setExpandedId(null) }} style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 10px", fontSize: 10, borderRadius: 6, border: "1px solid var(--border)", backgroundColor: "transparent", color: C.error, cursor: "pointer" }}>
                          <Trash2 size={10} />Delete
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {filtered.length === 0 && items.length > 0 && (
            <div style={{ ...card(), textAlign: "center", padding: "30px 16px" }}>
              <p style={{ fontSize: 13, color: C.muted }}>No items with status "{statusLabel(statusFilter)}"</p>
              <button onClick={() => setStatusFilter("all")} style={{ marginTop: 8, fontSize: 12, color: cfg.color, background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>Show all</button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
