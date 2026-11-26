"use client"

import { useState } from "react"
import { useProjectApi } from "@/hooks/use-api"
import { useParams, useRouter } from "next/navigation"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  GitBranch, Clock, CheckCircle2, Lock, Unlock,
  PlusCircle, Layers, FileCode2,
  Wrench, BookOpen, Zap, Package, Layout,
  ChevronRight, Shield, Target, BarChart3, Search,
  Activity, Play,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { PageLoader } from "@/components/shared/page-loader"
import { EmptyState } from "@/components/shared/empty-state"
import { PrimaryButton } from "@/components/shared/buttons"

// ── Design Tokens ────────────────────────────────────────────────────────────
const ACCENT = "#FF7A00"
const C = {
  bg: "var(--bg)", card: "var(--card)", border: "var(--border)",
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", teal: "#14b8a6",
}

const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 14,
  padding: "20px 22px", position: "relative", overflow: "hidden",
  transition: "all 0.2s ease", ...extra,
})

// ── Artifact Config ─────────────────────────────────────────────────────────
const ARTIFACTS = [
  { key: "architectureVersions",      label: "Architecture",        icon: Layers,      color: "#FF9A35" },
  { key: "featureSpecVersions",       label: "Feature Specs",       icon: CheckCircle2, color: "#10b981" },
  { key: "technicalDesignVersions",   label: "Technical Design",    icon: Wrench,      color: "#ef4444" },
  { key: "phasePlanVersions",         label: "Phases",              icon: GitBranch,   color: "#06b6d4" },
  { key: "frontendBlueprintVersions", label: "Frontend Blueprint",  icon: Layout,      color: ACCENT },
  { key: "documents",                 label: "Documentation",       icon: BookOpen,    color: "#0ea5e9" },
  { key: "analysisRuns",              label: "Analysis",            icon: BarChart3,   color: C.info },
]

// ── Premium Components ──────────────────────────────────────────────────────

function KPICard({ label, value, icon: Icon, color, sub }: {
  label: string; value: string | number; icon: React.ElementType; color: string; sub?: string
}) {
  const str = String(value)
  const isShort = str.length <= 12
  return (
    <div
      style={{ ...card(), cursor: "default" }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}50`; e.currentTarget.style.boxShadow = `0 8px 24px -8px ${color}30` }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.boxShadow = "none" }}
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

function VersionBadge({ status }: { status: string }) {
  const s: Record<string, { bg: string; text: string; label: string }> = {
    draft:    { bg: `${C.warning}15`, text: C.warning, label: "Draft" },
    active:   { bg: `${ACCENT}15`,    text: ACCENT,    label: "Active" },
    locked:   { bg: `${C.success}15`, text: C.success, label: "Locked" },
    archived: { bg: "var(--muted)",   text: C.muted,   label: "Archived" },
  }
  const style = s[status] ?? s.draft
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 99, backgroundColor: style.bg, color: style.text, border: `1px solid ${style.text}30` }}>
      {status === "locked" ? <Lock size={9} /> : status === "active" ? <CheckCircle2 size={9} /> : <Clock size={9} />}
      {style.label}
    </span>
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
        <span style={{ fontSize: 18, fontWeight: 800, color: C.text }}>{s}</span>
        {label && <span style={{ fontSize: 9, color: C.muted, textAlign: "center", marginTop: 1 }}>{label}</span>}
      </div>
    </div>
  )
}

// ── Main Page ───────────────────────────────────────────────────────────────

export default function VersionsPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = params?.id as string

  // Cached across visits (SWR): a return renders at once and revalidates.
  const { data, isLoading: loading, mutate: fetchAll } = useProjectApi(projectId, "versions")
  const versions: any[] = data?.versions ?? []
  const artifacts: any = data ? (data.artifacts ?? {}) : null

  // Auto-refresh on Nova task complete — new draft versions land here.
  // (router.refresh() did nothing here: the data never came from the server render.)
  useNovaTaskEvents(projectId, [], { onComplete: () => { void fetchAll() } })

  const [picked, setSelected] = useState<any>(null)
  const selected = picked ?? versions[0] ?? null
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const createVersion = async () => {
    setCreating(true)
    setError(null)
    try {
      const res = await fetch(`/api/projects/${projectId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "minor" }),
      })
      if (res.ok) {
        await fetchAll()
      } else {
        const data = await res.json().catch(() => ({ error: "Failed to create version" }))
        setError(data.error)
      }
    } finally { setCreating(false) }
  }

  const lockVersion = async (versionId: string) => {
    await fetch(`/api/projects/${projectId}/versions/${versionId}/lock`, { method: "POST" })
    await fetchAll()
  }

  if (loading) return <PageLoader label="Loading versions..." />

  // Derived stats
  const totalArtifacts = artifacts ? Object.values(artifacts).reduce((a: number, b: any) => a + (b ?? 0), 0) : 0
  const lockedCount = versions.filter((v: any) => v.status === "locked").length
  const completionPct = artifacts ? Math.round((ARTIFACTS.filter(a => (artifacts[a.key] ?? 0) > 0).length / ARTIFACTS.length) * 100) : 0

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: C.bg }}>
      <PageHeader title="Version Manager" description="Track, lock, and compare product versions across your blueprint evolution.">
        <PrimaryButton onClick={createVersion} loading={creating} loadingText="Creating...">
          <PlusCircle style={{ width: 13, height: 13 }} />New Version
        </PrimaryButton>
      </PageHeader>

      {/* Error toast */}
      {error && (
        <div style={{ margin: "0 20px", padding: "10px 16px", borderRadius: 10, backgroundColor: `${C.error}12`, border: `1px solid ${C.error}30`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 12, color: C.error, fontWeight: 500 }}>{error}</span>
          <button onClick={() => setError(null)} style={{ background: "none", border: "none", color: C.error, cursor: "pointer", fontSize: 16, padding: "0 4px" }}>×</button>
        </div>
      )}

      {versions.length === 0 && !artifacts ? (
        <EmptyState
          icon={GitBranch}
          title="No versions yet"
          description="Create your first version to start tracking blueprint evolution. Each version captures a snapshot of your product's architecture, features, and design."
          action={<PrimaryButton onClick={createVersion}><PlusCircle style={{ width: 13, height: 13 }} />Create v1</PrimaryButton>}
        />
      ) : (
        <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
          {/* ── KPI Row ── */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 20 }}>
            <KPICard label="Versions" value={versions.length} icon={GitBranch} color={ACCENT} sub={`${lockedCount} locked`} />
            <KPICard label="Total Artifacts" value={totalArtifacts} icon={Package} color={C.info} sub={`${ARTIFACTS.filter(a => (artifacts?.[a.key] ?? 0) > 0).length} of ${ARTIFACTS.length} types`} />
            <KPICard label="Locked Versions" value={lockedCount} icon={Lock} color={C.success} sub="Production-ready snapshots" />
            <KPICard label="Blueprint Coverage" value={`${completionPct}%`} icon={Shield} color={completionPct >= 80 ? C.success : completionPct >= 50 ? C.warning : ACCENT} sub={`${ARTIFACTS.filter(a => (artifacts?.[a.key] ?? 0) > 0).length} of ${ARTIFACTS.length} generated`} />
          </div>

          {/* ── Artifact Coverage Grid ── */}
          <div style={{ ...card({ marginBottom: 20 }) }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 16 }}>Artifact Coverage</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10 }}>
              {ARTIFACTS.map(({ key, label, icon: Icon, color }) => {
                const count = artifacts?.[key] ?? 0
                const active = count > 0
                return (
                  <div
                    key={key}
                    style={{
                      display: "flex", alignItems: "center", gap: 10,
                      padding: "10px 14px", borderRadius: 10,
                      border: `1px solid ${active ? `${color}30` : C.border}`,
                      backgroundColor: active ? `${color}08` : "transparent",
                      transition: "all 0.2s",
                    }}
                  >
                    <div style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: active ? `${color}18` : "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Icon size={13} style={{ color: active ? color : C.muted }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 12, fontWeight: 600, color: active ? C.text : C.muted }}>{label}</p>
                      <p style={{ fontSize: 10, color: active ? color : C.muted }}>{count > 0 ? `${count} version${count > 1 ? "s" : ""}` : "Not generated"}</p>
                    </div>
                    {active && <CheckCircle2 size={14} style={{ color, flexShrink: 0 }} />}
                  </div>
                )
              })}
            </div>
          </div>

          {/* ── Changelog (auto-generated from snapshots) ── */}
          {selected && (
            <div style={{ ...card({ marginBottom: 20 }) }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.09em", margin: 0 }}>
                  Changelog — {selected.tag}
                </p>
                <VersionBadge status={selected.status} />
              </div>

              {(() => {
                const snap = selected.snapshot as any
                if (!snap) return <p style={{ fontSize: 12, color: C.muted, padding: "12px 0" }}>No snapshot data — create a new version to capture changelog.</p>

                // Find previous version to compare
                const idx = versions.findIndex((v: any) => v.id === selected.id)
                const prev = idx < versions.length - 1 ? versions[idx + 1] : null
                const prevSnap = (prev?.snapshot as any) ?? {}
                const details = snap.details as any

                const changes: Array<{ label: string; icon: any; color: string; prev: number; curr: number; diff: number; items?: string[] }> = []
                for (const a of ARTIFACTS) {
                  const curr = snap[a.key] ?? 0
                  const p = prevSnap[a.key] ?? 0
                  if (curr !== p || curr > 0) {
                    changes.push({ label: a.label, icon: a.icon, color: a.color, prev: p, curr, diff: curr - p })
                  }
                }

                // Attach detail items
                if (details) {
                  const detailMap: Record<string, string[]> = {
                    "Feature Specs": details.features ?? [],
                    "Documentation": details.documents ?? [],
                    "Phases": details.phases ?? [],
                    "Architecture": details.architecture ?? [],
                  }
                  for (const c of changes) {
                    if (detailMap[c.label]) c.items = detailMap[c.label]
                  }
                }

                if (changes.length === 0) return <p style={{ fontSize: 12, color: C.muted, padding: "12px 0" }}>No artifact changes in this version.</p>

                const added = changes.filter(c => c.diff > 0)
                const unchanged = changes.filter(c => c.diff === 0 && c.curr > 0)

                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {added.map((c) => {
                      const Icon = c.icon
                      return (
                        <div key={c.label} style={{ padding: "12px 14px", borderRadius: 10, backgroundColor: `${c.color}08`, border: `1px solid ${c.color}20` }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: c.items?.length ? 8 : 0 }}>
                            <div style={{ width: 26, height: 26, borderRadius: 7, backgroundColor: `${c.color}18`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                              <Icon size={12} style={{ color: c.color }} />
                            </div>
                            <span style={{ fontSize: 12, fontWeight: 700, color: C.text, flex: 1 }}>{c.label}</span>
                            <span style={{ fontSize: 11, fontWeight: 700, color: C.success, backgroundColor: `${C.success}12`, padding: "2px 8px", borderRadius: 6 }}>+{c.diff} new</span>
                            <span style={{ fontSize: 10, color: C.muted }}>{c.prev} → {c.curr}</span>
                          </div>
                          {c.items && c.items.length > 0 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 3, paddingLeft: 36 }}>
                              {c.items.slice(0, 6).map((item: string, i: number) => (
                                <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: C.sub }}>
                                  <span style={{ color: c.color, fontSize: 5 }}>●</span>{item}
                                </div>
                              ))}
                              {c.items.length > 6 && <span style={{ fontSize: 10, color: C.muted, paddingLeft: 11 }}>+{c.items.length - 6} more</span>}
                            </div>
                          )}
                        </div>
                      )
                    })}
                    {unchanged.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, paddingTop: 4 }}>
                        <span style={{ fontSize: 10, color: C.muted, marginRight: 4 }}>Unchanged:</span>
                        {unchanged.map((c) => (
                          <span key={c.label} style={{ fontSize: 10, color: C.muted, padding: "2px 8px", borderRadius: 6, backgroundColor: "var(--muted)", border: `1px solid ${C.border}` }}>
                            {c.label} ({c.curr})
                          </span>
                        ))}
                      </div>
                    )}
                    {prev ? (
                      <p style={{ fontSize: 10, color: C.muted, marginTop: 4 }}>
                        Compared to {prev.tag} ({new Date(prev.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })})
                      </p>
                    ) : (
                      <p style={{ fontSize: 10, color: C.muted, marginTop: 4, fontStyle: "italic" }}>
                        Initial version — no previous version to compare
                      </p>
                    )}
                  </div>
                )
              })()}
            </div>
          )}

          {/* ── Version Timeline ── */}
          <div style={{ ...card() }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.09em", marginBottom: 16 }}>Version History</p>
            {versions.length === 0 ? (
              <p style={{ fontSize: 12, color: C.muted, padding: "20px 0", textAlign: "center" }}>No versions created yet.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                {versions.map((v: any, i: number) => (
                  <div
                    key={v.id}
                    onClick={() => setSelected(v)}
                    style={{
                      display: "flex", gap: 14, alignItems: "flex-start", cursor: "pointer",
                      padding: "12px 0",
                      borderBottom: i < versions.length - 1 ? `1px solid ${C.border}` : "none",
                    }}
                  >
                    {/* Timeline dot + line */}
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 2 }}>
                      <div style={{
                        width: 12, height: 12, borderRadius: "50%", flexShrink: 0,
                        backgroundColor: v.status === "locked" ? C.success : v.id === selected?.id ? ACCENT : C.border,
                        border: `2px solid ${v.status === "locked" ? `${C.success}50` : v.id === selected?.id ? `${ACCENT}50` : C.border}`,
                        boxShadow: v.id === selected?.id ? `0 0 8px ${ACCENT}40` : "none",
                      }} />
                    </div>

                    {/* Content */}
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: v.id === selected?.id ? ACCENT : C.text }}>{v.tag}</span>
                        <VersionBadge status={v.status} />
                        <span style={{ fontSize: 10, color: C.muted }}>({v.type ?? "minor"})</span>
                      </div>
                      {v.goal && <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.5, marginBottom: 4 }}>{v.goal}</p>}
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 11, color: C.muted, display: "flex", alignItems: "center", gap: 4 }}>
                          <Clock size={10} />{new Date(v.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                        </span>
                        {v.status !== "locked" && v.id === selected?.id && (
                          <button
                            onClick={(e) => { e.stopPropagation(); lockVersion(v.id) }}
                            style={{ display: "flex", alignItems: "center", gap: 4, padding: "3px 10px", borderRadius: 6, border: `1px solid ${C.success}40`, background: `${C.success}10`, color: C.success, fontSize: 10, fontWeight: 600, cursor: "pointer" }}
                          >
                            <Lock size={9} />Lock
                          </button>
                        )}
                      </div>
                    </div>

                    <ChevronRight size={14} style={{ color: v.id === selected?.id ? ACCENT : C.muted, flexShrink: 0, marginTop: 4 }} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
