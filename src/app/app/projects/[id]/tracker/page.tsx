"use client"

import { useState, useEffect, useCallback } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import {
  Activity, CheckCircle, XCircle, Clock, Loader2,
  CheckCircle2, Circle, Lock, LockOpen, Shield,
} from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"

const BLUE = "#FF7A00"
const C = {
  card: "var(--card)", border: "var(--border)", bg: "var(--bg)",
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
}

// ── Pipeline stages definition ────────────────────────────────────────────────
const STAGES = [
  { key: "idea",            label: "Idea",             href: "idea",             required: true },
  { key: "research",        label: "Research",          href: "research",         required: false },
  { key: "analysis",        label: "Analysis",          href: "analysis",         required: true },
  { key: "architecture",    label: "Architecture",      href: "architecture",     required: true },
  { key: "features",        label: "Features",          href: "features",         required: true },
  { key: "technical",       label: "Technical Design",  href: "technical-design", required: true },
  { key: "frontend",        label: "Frontend Blueprint",href: "frontend-blueprint",required: false },
  { key: "phases",          label: "Phase Plan",        href: "phases",           required: false },
  { key: "prompts",         label: "Prompt Pack",       href: "prompts",          required: true },
  { key: "documentation",   label: "Documentation",     href: "documentation",    required: false },
]

const EVENT_LABELS: Record<string, string> = {
  project_created:            "Project created",
  research_started:           "Research started",
  research_completed:         "Research completed",
  research_failed:            "Research failed",
  architecture_generated:     "Architecture generated",
  features_generated:         "Features generated",
  technical_design_generated: "Technical design generated",
  phases_generated:           "Phase plan generated",
  prompts_generated:          "Prompt pack generated",
  frontend_blueprint_generated: "Frontend blueprint generated",
  documentation_generated:    "Documentation generated",
  analysis_completed:         "Analysis completed",
}

const cfg = {
  success: { Icon: CheckCircle, color: "#22c55e", bg: "rgba(34,197,94,0.12)",  border: "rgba(34,197,94,0.25)",  label: "Success" },
  failed:  { Icon: XCircle,     color: "#ef4444", bg: "rgba(239,68,68,0.12)",  border: "rgba(239,68,68,0.25)",  label: "Failed" },
  pending: { Icon: Clock,       color: "#f59e0b", bg: "rgba(245,158,11,0.12)", border: "rgba(245,158,11,0.25)", label: "Pending" },
}

function relTime(date: string) {
  const diff = Date.now() - new Date(date).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return "just now"
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

// ── Phase Status Board ────────────────────────────────────────────────────────
function PhaseBoardCard({
  stage, done, locked, onToggleLock,
}: {
  stage: typeof STAGES[0]; done: boolean; locked: boolean; onToggleLock: () => void
}) {
  return (
    <div style={{
      border: `1px solid ${locked ? "#fde68a" : done ? "#bbf7d0" : C.border}`,
      borderRadius: 10, padding: "12px 14px",
      display: "flex", alignItems: "center", gap: 10,
      backgroundColor: locked ? "#fffbeb" : done ? "#f0fdf4" : C.card,
    }}>
      {/* Status icon */}
      <div style={{ flexShrink: 0 }}>
        {done
          ? <CheckCircle2 style={{ width: 16, height: 16, color: "#16a34a" }} />
          : <Circle style={{ width: 16, height: 16, color: C.muted }} />
        }
      </div>

      {/* Label */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 12, fontWeight: 600, color: done ? "#15803d" : C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {stage.label}
        </p>
        {stage.required && !done && (
          <p style={{ fontSize: 10, color: "#dc2626", fontWeight: 600, marginTop: 1 }}>Required</p>
        )}
      </div>

      {/* Status chip */}
      <span style={{
        fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 99,
        backgroundColor: locked ? "#fef9c3" : done ? "#dcfce7" : "#f4f4f5",
        color: locked ? "#92400e" : done ? "#166534" : C.muted,
      }}>
        {locked ? "Locked" : done ? "Done" : "Pending"}
      </span>

      {/* Lock toggle — only for done stages */}
      {done && (
        <button
          onClick={onToggleLock}
          title={locked ? "Unlock this stage" : "Lock this stage to protect it"}
          style={{
            flexShrink: 0, background: "none", border: `1px solid ${locked ? "#fde68a" : C.border}`,
            borderRadius: 6, padding: "3px 6px", cursor: "pointer", display: "flex", alignItems: "center",
          }}
        >
          {locked
            ? <Lock style={{ width: 11, height: 11, color: "#d97706" }} />
            : <LockOpen style={{ width: 11, height: 11, color: C.muted }} />
          }
        </button>
      )}
    </div>
  )
}

export default function TrackerPage() {
  const params = useParams()
  const projectId = params?.id as string

  const [events, setEvents] = useState<any[]>([])
  const [pipeline, setPipeline] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  // Locked stages — stored in localStorage per project
  const [lockedStages, setLockedStages] = useState<Set<string>>(new Set())

  const storageKey = `plan-locked-${projectId}`

  useEffect(() => {
    const saved = localStorage.getItem(storageKey)
    if (saved) {
      try { setLockedStages(new Set(JSON.parse(saved))) } catch {}
    }
  }, [storageKey])

  const loadTracker = useCallback(() => {
    Promise.all([
      fetch(`/api/projects/${projectId}/tracker`).then(r => r.ok ? r.json() : []),
      fetch(`/api/projects/${projectId}/pipeline-status`).then(r => r.ok ? r.json() : null),
    ]).then(([evts, pipe]) => {
      setEvents(evts)
      setPipeline(pipe)
      setLoading(false)
    })
  }, [projectId])

  useEffect(() => { loadTracker() }, [loadTracker])

  // Auto-refresh on Nova task complete — Build Tracker shows pipeline events.
  useNovaTaskEvents(projectId, [], { onComplete: () => loadTracker() })

  const toggleLock = (key: string) => {
    setLockedStages(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      localStorage.setItem(storageKey, JSON.stringify([...next]))
      return next
    })
  }

  // Map pipeline stage keys → STAGES keys
  const doneKeys = new Set<string>()
  if (pipeline?.stages) {
    for (const s of pipeline.stages) {
      if (s.done) {
        // map pipeline stage href to our STAGES key
        const match = STAGES.find(st => st.href === s.href || st.key === s.key)
        if (match) doneKeys.add(match.key)
      }
    }
  }

  const lockedCount = lockedStages.size
  const doneCount = doneKeys.size

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: C.bg }}>
      <PageHeader
        title="Activity Tracker"
        description="Track what's been generated, what's in progress, and a full history of everything that's happened in this project."
      />

      {loading ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: C.muted, opacity: 0.5 }} />
            <p style={{ fontSize: 13, color: C.muted }}>Loading tracker…</p>
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

          {/* ── Left panel: Phase Status Board (≈3 screens) ── */}
          <div style={{
            width: 280, flexShrink: 0, borderRight: `1px solid ${C.border}`,
            overflowY: "auto", padding: "16px 12px",
          }}>

            {/* ── Phase Status Board ── */}
            <div>
              {/* Header row */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Shield style={{ width: 14, height: 14, color: BLUE }} />
                  <p style={{ fontSize: 11, fontWeight: 700, color: C.text }}>Phase Status Board</p>
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <span style={{ fontSize: 11, color: "#15803d", fontWeight: 600 }}>{doneCount}/{STAGES.length} done</span>
                  {lockedCount > 0 && (
                    <span style={{ fontSize: 11, color: "#d97706", fontWeight: 600 }}>· {lockedCount} locked</span>
                  )}
                </div>
              </div>

              {/* Lock explainer banner */}
              {lockedCount === 0 && doneCount > 0 && (
                <div style={{
                  marginBottom: 10, padding: "8px 12px", backgroundColor: "#eff6ff",
                  border: "1px solid #bfdbfe", borderRadius: 8, display: "flex", gap: 8, alignItems: "flex-start",
                }}>
                  <Lock style={{ width: 12, height: 12, color: BLUE, marginTop: 1, flexShrink: 0 }} />
                  <p style={{ fontSize: 11, color: "#1e40af", lineHeight: 1.5 }}>
                    <strong>Tip:</strong> Lock completed phases to protect them. A locked phase reminds you not to regenerate it, preserving your architecture decisions.
                  </p>
                </div>
              )}

              {/* Grid */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 8 }}>
                {STAGES.map(stage => (
                  <PhaseBoardCard
                    key={stage.key}
                    stage={stage}
                    done={doneKeys.has(stage.key)}
                    locked={lockedStages.has(stage.key)}
                    onToggleLock={() => toggleLock(stage.key)}
                  />
                ))}
              </div>

              {/* Locked stages alert */}
              {lockedCount > 0 && (
                <div style={{
                  marginTop: 10, padding: "10px 14px", backgroundColor: "#fffbeb",
                  border: "1px solid #fde68a", borderRadius: 8, display: "flex", gap: 8, alignItems: "flex-start",
                }}>
                  <Lock style={{ width: 13, height: 13, color: "#d97706", marginTop: 1, flexShrink: 0 }} />
                  <div>
                    <p style={{ fontSize: 12, fontWeight: 700, color: "#92400e", marginBottom: 2 }}>
                      {lockedCount} phase{lockedCount > 1 ? "s" : ""} locked — protected from accidental regeneration
                    </p>
                    <p style={{ fontSize: 11, color: "#78350f", lineHeight: 1.5 }}>
                      Locked: {[...lockedStages].map(k => STAGES.find(s => s.key === k)?.label).filter(Boolean).join(", ")}
                    </p>
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* ── Right panel: Build Timeline ── */}
          <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}>
            {/* Header row */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <Activity style={{ width: 14, height: 14, color: BLUE }} />
              <p style={{ fontSize: 12, fontWeight: 700, color: C.text }}>Build Timeline</p>
              {events.length > 0 && (
                <span style={{ fontSize: 11, color: C.muted, marginLeft: "auto" }}>{events.length} events</span>
              )}
            </div>

            {events.length === 0 ? (
              <EmptyState
                icon={Activity}
                badge="No Events Yet"
                title="Build events will appear here"
                description="Run Auto-Pilot or trigger individual generation steps to see a live timeline of all AI build events."
                color={BLUE}
                action={
                  <a className="btn-std" href={`/app/projects/${projectId}/overview`} style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "8px 16px", fontSize: 12, fontWeight: 600, textDecoration: "none" }}>
                    Go to Overview to start generating
                  </a>
                }
              />
            ) : (
              <>
                {/* Stats strip */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 14 }}>
                  {[
                    { label: "Total",      value: events.length,                                    color: BLUE },
                    { label: "Successful", value: events.filter(e => e.status === "success").length, color: "#22c55e" },
                    { label: "Failed",     value: events.filter(e => e.status === "failed").length,  color: "#ef4444" },
                  ].map(({ label, value, color }) => (
                    <div key={label} style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px" }}>
                      <p style={{ fontSize: 18, fontWeight: 700, color, marginBottom: 2 }}>{value}</p>
                      <p style={{ fontSize: 11, color: "var(--muted-fg)" }}>{label}</p>
                    </div>
                  ))}
                </div>

                {/* Timeline */}
                <div style={{ position: "relative" }}>
                  <div style={{ position: "absolute", left: 15, top: 0, bottom: 0, width: 1, backgroundColor: "var(--border)" }} />
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {events.map((event) => {
                      const status = (event.status ?? "success") as keyof typeof cfg
                      const { Icon, color, bg, border, label } = cfg[status] ?? cfg.success
                      return (
                        <div key={event.id} style={{ display: "flex", gap: 14, paddingLeft: 44, position: "relative" }}>
                          <div style={{
                            position: "absolute", left: 0, width: 31, height: 31, borderRadius: "50%",
                            backgroundColor: bg, border: `1.5px solid ${border}`,
                            display: "flex", alignItems: "center", justifyContent: "center",
                          }}>
                            <Icon style={{ width: 13, height: 13, color }} />
                          </div>
                          <div style={{ backgroundColor: C.card, border: "1px solid var(--border)", borderRadius: 10, padding: "10px 14px", flex: 1, marginBottom: 6 }}>
                            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                              <div style={{ flex: 1 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: event.meta ? 7 : 0 }}>
                                  <p style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)" }}>
                                    {EVENT_LABELS[event.type] ?? event.type.replace(/_/g, " ")}
                                  </p>
                                  <span style={{ padding: "1px 7px", backgroundColor: bg, border: `1px solid ${border}`, borderRadius: 99, fontSize: 10, color, fontWeight: 500 }}>{label}</span>
                                </div>
                                {event.meta && typeof event.meta === "object" && (
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                    {Object.entries(event.meta as Record<string, any>).slice(0, 4).map(([k, v]) => (
                                      <span key={k} style={{ padding: "2px 7px", backgroundColor: "var(--muted)", border: "1px solid var(--border)", borderRadius: 4, fontSize: 10, color: "var(--muted-fg)", fontFamily: "monospace" }}>
                                        {k}: {String(v).slice(0, 24)}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <span style={{ fontSize: 10, color: "var(--muted-fg)", flexShrink: 0 }}>
                                {relTime(event.createdAt)}
                              </span>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
