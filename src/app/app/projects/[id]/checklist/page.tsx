"use client"

import { useState, useEffect } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  CheckSquare, Plus, Trash2, Zap, Search, Layers, Rocket, FileText,
  Target, ChevronDown, ChevronRight, Loader2,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"

const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", teal: "#14b8a6", pink: "#ec4899",
  card: "var(--card)", border: "var(--border)", bg: "var(--bg)",
}

const CATEGORY_META: Record<string, { color: string; icon: any }> = {
  Planning:  { color: ACCENT,    icon: Target },
  Research:  { color: C.info,    icon: Search },
  Build:     { color: C.teal,    icon: Layers },
  Documents: { color: "#f59e0b", icon: FileText },
  Launch:    { color: C.success, icon: Rocket },
  Custom:    { color: C.pink,    icon: Zap },
}

const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14,
  padding: "20px 22px", position: "relative", overflow: "hidden",
  transition: "all 0.2s ease", ...extra,
})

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

export default function ChecklistPage() {
  const params = useParams()
  const projectId = params?.id as string

  const { data, mutate } = useProjectApi(projectId, "checklist")
  // Auto-refresh on Nova task complete — checklist aggregates across stages.
  useNovaTaskEvents(projectId, [], { onComplete: () => { void mutate() } })
  const items: any[] = data?.items ?? []
  const stats = data?.stats ?? { total: 0, checked: 0, percentage: 0 }

  const [addingTo, setAddingTo] = useState<string | null>(null)
  const [newLabel, setNewLabel] = useState("")
  const [toggling, setToggling] = useState<string | null>(null)

  // Group by category
  const categories: Record<string, any[]> = {}
  for (const item of items) {
    if (!categories[item.category]) categories[item.category] = []
    categories[item.category].push(item)
  }
  const categoryOrder = ["Planning", "Research", "Build", "Documents", "Launch", "Custom"]
  const sortedCategories = categoryOrder.filter(c => categories[c]?.length > 0)
  // Add any extra categories not in the predefined order
  Object.keys(categories).forEach(c => { if (!sortedCategories.includes(c)) sortedCategories.push(c) })

  const toggle = async (key: string, checked: boolean) => {
    setToggling(key)
    // Optimistic update
    mutate({ ...data, items: items.map((i: any) => i.key === key ? { ...i, checked } : i), stats: { ...stats, checked: checked ? stats.checked + 1 : stats.checked - 1, percentage: Math.round(((checked ? stats.checked + 1 : stats.checked - 1) / stats.total) * 100) } }, { revalidate: false })
    try {
      await fetch(`/api/projects/${projectId}/checklist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, checked }),
      })
      await mutate()
    } catch { await mutate() }
    setToggling(null)
  }

  const addItem = async (category: string) => {
    if (!newLabel.trim()) return
    await fetch(`/api/projects/${projectId}/checklist`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: newLabel.trim(), category }),
    })
    setNewLabel("")
    setAddingTo(null)
    await mutate()
  }

  const deleteItem = async (key: string) => {
    mutate({ ...data, items: items.filter((i: any) => i.key !== key) }, { revalidate: false })
    await fetch(`/api/projects/${projectId}/checklist`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    })
    await mutate()
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: "var(--bg)" }}>
      <style>{`@media (max-width: 768px) { .cl-grid-3 { grid-template-columns: 1fr 1fr !important; } }`}</style>

      <PageHeader title="Founder Checklist" description="Track every step from idea to launch. Auto-detected items update as you build." />

      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 40px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

          {/* ── Hero Progress ── */}
          <div style={{ ...card() }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = `${stats.percentage === 100 ? C.success : ACCENT}50`; e.currentTarget.style.boxShadow = `0 8px 30px -8px ${stats.percentage === 100 ? C.success : ACCENT}25` }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
          >
            <div style={{ position: "absolute", top: -40, right: -40, width: 150, height: 150, borderRadius: "50%", background: `radial-gradient(circle, ${stats.percentage === 100 ? C.success : ACCENT}12, transparent 70%)` }} />
            <div style={{ display: "flex", alignItems: "center", gap: 24, position: "relative" }}>
              <ScoreRing score={stats.percentage} size={90} color={stats.percentage === 100 ? C.success : ACCENT} label="complete" />
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Launch Readiness</p>
                <p style={{ fontSize: 20, fontWeight: 800, color: C.text, marginTop: 4 }}>{stats.checked}/{stats.total} Steps Complete</p>
                <p style={{ fontSize: 12, color: C.sub, marginTop: 4 }}>
                  {stats.percentage === 100 ? "You're ready to launch!" :
                   stats.percentage >= 75 ? "Almost there — finish the final steps." :
                   stats.percentage >= 50 ? "Good progress — keep building." :
                   stats.percentage >= 25 ? "Getting started — keep going." :
                   "Start by filling in your product idea."}
                </p>
              </div>
            </div>

            {/* Progress bar */}
            <div style={{ marginTop: 16, height: 8, backgroundColor: "var(--muted)", borderRadius: 99, overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${stats.percentage}%`, borderRadius: 99, background: `linear-gradient(90deg, ${ACCENT}, ${stats.percentage === 100 ? C.success : ACCENT}cc)`, boxShadow: `0 0 10px ${ACCENT}40`, transition: "width 0.8s ease" }} />
            </div>

            {/* Category mini-progress */}
            <div className="cl-grid-3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginTop: 14 }}>
              {sortedCategories.slice(0, 6).map(cat => {
                const catItems = categories[cat] ?? []
                const catDone = catItems.filter((i: any) => i.checked).length
                const meta = CATEGORY_META[cat] ?? CATEGORY_META.Custom
                const Icon = meta.icon
                return (
                  <div key={cat} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", backgroundColor: "var(--bg)", borderRadius: 8, border: "1px solid var(--border)" }}>
                    <Icon size={12} style={{ color: meta.color, flexShrink: 0 }} />
                    <span style={{ fontSize: 11, color: C.text, flex: 1 }}>{cat}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: catDone === catItems.length ? C.success : meta.color }}>{catDone}/{catItems.length}</span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* ── Category Sections ── */}
          {sortedCategories.map(cat => {
            const catItems = categories[cat] ?? []
            const catDone = catItems.filter((i: any) => i.checked).length
            const meta = CATEGORY_META[cat] ?? CATEGORY_META.Custom
            const Icon = meta.icon
            const allDone = catDone === catItems.length

            return (
              <div key={cat} style={{
                ...card({ padding: 0, borderTop: `4px solid ${allDone ? C.success : meta.color}` }),
              }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = `${meta.color}50`; e.currentTarget.style.borderTopColor = allDone ? C.success : meta.color }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.borderTopColor = allDone ? C.success : meta.color }}
              >
                {/* Category header */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
                  <div style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: `${meta.color}15`, border: `1px solid ${meta.color}25`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Icon size={14} style={{ color: meta.color }} />
                  </div>
                  <p style={{ flex: 1, fontSize: 13, fontWeight: 700, color: C.text }}>{cat}</p>
                  <span style={{ fontSize: 12, fontWeight: 800, color: allDone ? C.success : meta.color }}>{catDone}/{catItems.length}</span>
                  {/* Mini bar */}
                  <div style={{ width: 60, height: 4, backgroundColor: "var(--muted)", borderRadius: 99, overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${catItems.length > 0 ? (catDone / catItems.length) * 100 : 0}%`, borderRadius: 99, backgroundColor: allDone ? C.success : meta.color, transition: "width 0.5s ease" }} />
                  </div>
                </div>

                {/* Items */}
                <div>
                  {catItems.map((item: any, i: number) => (
                    <div key={item.key} style={{
                      display: "flex", alignItems: "center", gap: 12,
                      padding: "12px 18px",
                      borderBottom: i < catItems.length - 1 ? `1px solid ${C.border}` : "none",
                      transition: "background 0.1s",
                    }}
                      onMouseEnter={e => e.currentTarget.style.backgroundColor = "var(--muted)"}
                      onMouseLeave={e => e.currentTarget.style.backgroundColor = "transparent"}
                    >
                      {/* Checkbox */}
                      <button
                        onClick={() => toggle(item.key, !item.checked)}
                        style={{
                          width: 22, height: 22, borderRadius: 6, flexShrink: 0, cursor: "pointer",
                          border: `2px solid ${item.checked ? C.success : "var(--border)"}`,
                          backgroundColor: item.checked ? C.success : "transparent",
                          display: "flex", alignItems: "center", justifyContent: "center",
                          transition: "all 0.2s",
                        }}
                      >
                        {item.checked && (
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                            <path d="M2.5 6L5 8.5L9.5 3.5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </button>

                      {/* Label */}
                      <p style={{
                        flex: 1, fontSize: 13, color: item.checked ? C.muted : C.text,
                        textDecoration: item.checked ? "line-through" : "none",
                        fontWeight: item.checked ? 400 : 500,
                        transition: "all 0.2s",
                      }}>
                        {item.label}
                      </p>

                      {/* Badges */}
                      {item.autoDetect && (
                        <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 6px", borderRadius: 99, backgroundColor: `${C.info}15`, color: C.info }}>Auto</span>
                      )}

                      {/* Delete for custom items */}
                      {!item.autoDetect && item.key.startsWith("custom_") && (
                        <button onClick={() => deleteItem(item.key)} style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: C.muted, display: "flex", alignItems: "center" }}>
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  ))}

                  {/* Add custom item */}
                  {addingTo === cat ? (
                    <div style={{ display: "flex", gap: 8, padding: "10px 18px", borderTop: `1px solid ${C.border}` }}>
                      <input
                        autoFocus
                        value={newLabel}
                        onChange={e => setNewLabel(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") addItem(cat); if (e.key === "Escape") { setAddingTo(null); setNewLabel("") } }}
                        placeholder="Add a task..."
                        style={{ flex: 1, padding: "6px 12px", borderRadius: 8, border: `1px solid ${C.border}`, backgroundColor: "var(--bg)", color: C.text, fontSize: 12, outline: "none" }}
                      />
                      <button className="btn-std" onClick={() => addItem(cat)} style={{ padding: "6px 12px", fontSize: 11, fontWeight: 600 }}>Add</button>
                      <button onClick={() => { setAddingTo(null); setNewLabel("") }} style={{ padding: "6px 8px", borderRadius: 8, border: `1px solid ${C.border}`, background: "none", color: C.muted, fontSize: 11, cursor: "pointer" }}>Cancel</button>
                    </div>
                  ) : (
                    <button onClick={() => setAddingTo(cat)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "10px 18px", width: "100%", border: "none", borderTop: `1px solid ${C.border}`, background: "none", cursor: "pointer", color: C.muted, fontSize: 12, transition: "color 0.1s" }}
                      onMouseEnter={e => e.currentTarget.style.color = meta.color}
                      onMouseLeave={e => e.currentTarget.style.color = C.muted}
                    >
                      <Plus size={12} /> Add task
                    </button>
                  )}
                </div>
              </div>
            )
          })}

        </div>
      </div>
    </div>
  )
}
