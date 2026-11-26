"use client"

import { useState, useEffect, useCallback } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import { useNovaTaskEvents } from "@/hooks/use-nova-task-events"
import { ShieldAlert, AlertTriangle, Link as LinkIcon } from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import Link from "next/link"

const C = {
  bg: "var(--bg)", card: "var(--card)", border: "var(--border)",
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)", accent: "#FF7A00",
}

const PHASE_COLORS = ["#FF7A00", "#3b82f6", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6"]

type Tab = "all" | string

export default function RiskRegisterPage() {
  const params = useParams()
  const projectId = params?.id as string

  const [phases, setPhases] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<Tab>("all")

  const loadPhases = useCallback(() => {
    fetch(`/api/projects/${projectId}/phases`)
      .then(r => r.json())
      .then(data => {
        setPhases(data?.[0]?.phases ?? [])
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [projectId])

  useEffect(() => { loadPhases() }, [loadPhases])

  // Auto-refresh on Nova task complete (especially phases.regenerate).
  useNovaTaskEvents(projectId, [], { onComplete: () => loadPhases() })

  const allRisks = phases.flatMap((p: any, i: number) =>
    (p.risks ?? []).map((r: string) => ({
      phase: p.name, phaseNum: p.phaseNumber, phaseId: p.id,
      color: PHASE_COLORS[i % PHASE_COLORS.length], text: r,
    }))
  )

  const phasesWithRisks = phases.filter(p => p.risks?.length > 0)

  // Sidebar tabs: "all" + one per phase that has risks
  const TABS = [
    { key: "all", label: "All Risks", count: allRisks.length },
    ...phasesWithRisks.map((p, i) => ({
      key: p.id,
      label: `Phase ${p.phaseNumber}`,
      count: p.risks?.length ?? 0,
      color: PHASE_COLORS[phases.indexOf(p) % PHASE_COLORS.length],
    })),
  ]

  const visibleRisks = activeTab === "all"
    ? allRisks
    : allRisks.filter(r => r.phaseId === activeTab)

  const activePhase = activeTab !== "all"
    ? phases.find(p => p.id === activeTab)
    : null

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", backgroundColor: C.bg }}>
      <PageHeader title="Risk Register" description="All the risks across every build phase in one place — so you can spot and address problems before they happen.">
        <Link
          href={`/app/projects/${projectId}/phases`}
          style={{
            display: "flex", alignItems: "center", gap: 6, textDecoration: "none",
            fontSize: 12, fontWeight: 600, color: C.accent,
            padding: "7px 14px", border: `1px solid ${C.accent}33`,
            borderRadius: 8, backgroundColor: `${C.accent}0a`,
          }}
        >
          <LinkIcon style={{ width: 12, height: 12 }} />Manage Phases
        </Link>
      </PageHeader>

      {loading ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: C.muted, fontSize: 13 }}>
          Loading risks…
        </div>
      ) : phases.length === 0 ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <EmptyState
            icon={ShieldAlert}
            title="No risks yet"
            description="Generate your Build Plan first. Risks from each phase will be pulled together automatically into this register."
            action={
              <Link href={`/app/projects/${projectId}/phases`} style={{ textDecoration: "none", fontSize: 13, fontWeight: 600, color: C.accent }}>
                → Go to Build Plan
              </Link>
            }
          />
        </div>
      ) : (
        <div style={{ flex: 1, overflow: "hidden" }}>
          {/* ── Main content ── */}
          <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
            {/* Phase filter pills */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
              {TABS.map(tab => {
                const isActive = activeTab === tab.key
                const color = (tab as any).color ?? "#dc2626"
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    style={{
                      padding: "5px 14px", borderRadius: 99,
                      border: `1px solid ${isActive ? color + "40" : C.border}`,
                      backgroundColor: isActive ? `${color}0d` : "transparent",
                      cursor: "pointer", transition: "all 0.15s",
                      display: "flex", alignItems: "center", gap: 6,
                      fontSize: 12, fontWeight: isActive ? 700 : 500,
                      color: isActive ? color : C.text,
                    }}
                  >
                    {tab.label}
                    <span style={{
                      fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 99,
                      backgroundColor: isActive ? `${color}15` : "#f4f4f5",
                      color: isActive ? color : C.muted,
                    }}>{tab.count}</span>
                  </button>
                )
              })}
            </div>
            {/* Active phase context */}
            {activePhase && (
              <div style={{
                padding: "10px 14px", backgroundColor: C.card,
                border: `1px solid ${C.border}`, borderRadius: 10,
                display: "flex", alignItems: "center", gap: 10, marginBottom: 4,
              }}>
                <div style={{
                  width: 28, height: 28, borderRadius: 8,
                  backgroundColor: `${PHASE_COLORS[phases.indexOf(activePhase) % PHASE_COLORS.length]}15`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 12, fontWeight: 800, color: PHASE_COLORS[phases.indexOf(activePhase) % PHASE_COLORS.length],
                }}>
                  {activePhase.phaseNumber}
                </div>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{activePhase.name}</p>
                  {activePhase.description && (
                    <p style={{ fontSize: 11, color: C.muted }}>{activePhase.description}</p>
                  )}
                </div>
              </div>
            )}

            {/* Risk items */}
            {visibleRisks.length === 0 ? (
              <div style={{ textAlign: "center", marginTop: 40 }}>
                <p style={{ fontSize: 13, color: C.muted }}>No risks in this phase.</p>
              </div>
            ) : (
              <div style={{ backgroundColor: C.card, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
                {/* Header row */}
                <div style={{
                  padding: "10px 16px", borderBottom: `1px solid ${C.border}`,
                  backgroundColor: "#fef2f2", display: "flex", alignItems: "center", gap: 8,
                }}>
                  <AlertTriangle style={{ width: 14, height: 14, color: "#dc2626" }} />
                  <p style={{ fontSize: 12, fontWeight: 700, color: "#dc2626", flex: 1 }}>
                    {activeTab === "all" ? "All Risks — Consolidated" : `Phase ${activePhase?.phaseNumber} Risks`}
                  </p>
                  <span style={{ fontSize: 11, color: "#dc2626" }}>{visibleRisks.length} risk{visibleRisks.length !== 1 ? "s" : ""}</span>
                </div>

                {visibleRisks.map((r, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex", alignItems: "flex-start", gap: 12,
                      padding: "11px 16px",
                      borderBottom: i < visibleRisks.length - 1 ? `1px solid ${C.border}` : "none",
                    }}
                  >
                    <div style={{
                      width: 6, height: 6, borderRadius: "50%",
                      backgroundColor: "#dc2626", flexShrink: 0, marginTop: 6,
                    }} />
                    <p style={{ flex: 1, fontSize: 13, color: C.sub, lineHeight: 1.5 }}>{r.text}</p>
                    <span style={{
                      fontSize: 10, fontWeight: 700, padding: "2px 8px",
                      backgroundColor: `${r.color}12`, color: r.color, borderRadius: 99, flexShrink: 0,
                    }}>
                      Phase {r.phaseNum}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Per-phase summary when showing all */}
            {activeTab === "all" && phasesWithRisks.length > 0 && (
              <div style={{ marginTop: 4 }}>
                <p style={{ fontSize: 10, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
                  BY PHASE
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {phasesWithRisks.map((p, i) => {
                    const color = PHASE_COLORS[phases.indexOf(p) % PHASE_COLORS.length]
                    return (
                      <button
                        key={p.id}
                        onClick={() => setActiveTab(p.id)}
                        style={{
                          display: "flex", alignItems: "center", gap: 7, padding: "7px 12px",
                          backgroundColor: C.card, border: `1px solid ${C.border}`,
                          borderLeft: `3px solid ${color}`, borderRadius: 9, cursor: "pointer",
                          transition: "all 0.15s",
                        }}
                      >
                        <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>Phase {p.phaseNumber} — {p.name}</span>
                        <span style={{
                          fontSize: 10, fontWeight: 700, padding: "1px 6px",
                          backgroundColor: `${color}12`, color, borderRadius: 99,
                        }}>{p.risks?.length ?? 0}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
