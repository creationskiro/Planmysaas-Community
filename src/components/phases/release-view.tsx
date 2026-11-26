"use client"

import { useState, useEffect } from "react"
import { useParams } from "next/navigation"
import { useProjectApi } from "@/hooks/use-api"
import {
  Rocket, Play, CheckCircle2, XCircle, RefreshCw, Clock,
  AlertTriangle, Shield, CalendarDays, ListChecks, ChevronRight, Flag,
} from "lucide-react"
import { PrimaryButton } from "@/components/shared/buttons"
import { EmptyState } from "@/components/shared/empty-state"
import { GenerationProgress } from "@/components/generation/generation-progress"

const ACCENT = "#FF7A00"
const C = {
  text: "var(--fg)", sub: "var(--muted-fg)", muted: "var(--muted-fg)",
  accent: ACCENT, success: "#22c55e", warning: "#f59e0b", error: "#ef4444",
  info: "#6366f1", teal: "#14b8a6",
}

const card = (extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 14,
  padding: "20px 22px", position: "relative", overflow: "hidden",
  transition: "all 0.2s ease", ...extra,
})

function PremiumCard({ title, children, color, glowColor, icon: Icon }: {
  title: string; children: React.ReactNode; color: string; glowColor?: string; icon: any
}) {
  return (
    <div style={{ ...card(), ...(glowColor ? { boxShadow: `0 0 30px -10px ${glowColor}20` } : {}) }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = `${color}50`; e.currentTarget.style.transform = "translateY(-1px)" }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.transform = "none" }}
    >
      {glowColor && <div style={{ position: "absolute", top: -30, right: -30, width: 100, height: 100, borderRadius: "50%", background: `radial-gradient(circle, ${glowColor}15, transparent 70%)`, pointerEvents: "none" }} />}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, position: "relative" }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: `${color}15`, border: `1px solid ${color}25`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon size={13} style={{ color }} />
        </div>
        <p style={{ fontSize: 10, fontWeight: 700, color, textTransform: "uppercase", letterSpacing: "0.09em" }}>{title}</p>
      </div>
      <div style={{ position: "relative" }}>{children}</div>
    </div>
  )
}

function parse(v: any): any[] {
  if (!v) return []
  if (Array.isArray(v)) return v
  try { return JSON.parse(v) } catch { return [] }
}

/**
 * Release planning view — embeddable inside the Phases page.
 */
export default function ReleaseView() {
  const params = useParams()
  const projectId = params?.id as string

  const { data: plans = [], mutate: mutatePlans } = useProjectApi(projectId, "release-planning")
  const [selected, setSelected] = useState<any>(null)
  const [generating, setGenerating] = useState(false)
  const [showProgress, setShowProgress] = useState(false)

  useEffect(() => {
    if (plans.length > 0 && !selected) {
      const complete = plans.find((p: any) => p.status === "complete")
      setSelected(complete ?? plans[0])
    } else if (selected) {
      const fresh = plans.find((p: any) => p.id === selected.id)
      if (fresh && fresh.status !== selected.status) setSelected(fresh)
    }
  }, [plans, selected])

  useEffect(() => {
    const running = plans.find((p: any) => p.status === "generating")
    if (!running) return
    const t = setInterval(async () => {
      const fresh = await mutatePlans()
      if (!fresh) return
      const updated = fresh.find((p: any) => p.id === running.id)
      if (updated && updated.status !== "generating") {
        setSelected(updated)
        setShowProgress(false)
        clearInterval(t)
      }
    }, 4000)
    return () => clearInterval(t)
  }, [plans, mutatePlans])

  const generate = async () => {
    setGenerating(true)
    setShowProgress(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/release-planning`, { method: "POST" })
      if (res.ok) { const plan = await res.json(); setSelected(plan); await mutatePlans() }
    } finally { setGenerating(false) }
  }

  const isGenerating = selected?.status === "generating"
  const included = parse(selected?.includedChanges)
  const excluded = parse(selected?.excludedChanges)
  const risks = parse(selected?.riskAreas)
  const goLive = parse(selected?.goLiveChecklist)

  if (!selected) {
    return (
      <EmptyState icon={Rocket} title="No release plans yet" description="Generate a release plan — AI analyzes your features, phases, and risks to create an actionable release strategy."
        action={<PrimaryButton onClick={generate}><Play style={{ width: 13, height: 13 }} />Generate Release Plan</PrimaryButton>} />
    )
  }

  if (showProgress && included.length === 0) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
        <div style={{ maxWidth: 480, width: "100%" }}>
          <GenerationProgress active={true} versionStatus="generating" moduleName="release-planning" onComplete={() => { setShowProgress(false); mutatePlans() }} steps={["Analyzing phases & milestones", "Reviewing change requests", "Assessing risks", "Building release timeline", "Creating go-live checklist"]} />
        </div>
      </div>
    )
  }

  if (selected.status === "failed") {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 60 }}>
        <div style={{ width: 56, height: 56, borderRadius: "50%", backgroundColor: `${C.error}15`, border: `2px solid ${C.error}30`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <XCircle size={24} style={{ color: C.error }} />
        </div>
        <p style={{ fontSize: 15, fontWeight: 700, color: C.text }}>Generation failed</p>
        <PrimaryButton onClick={generate}><RefreshCw style={{ width: 13, height: 13 }} />Retry</PrimaryButton>
      </div>
    )
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header row with generate + plan selector */}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {plans.length > 1 && (
          <select value={selected?.id ?? ""} onChange={e => { const p = plans.find((p: any) => p.id === e.target.value); if (p) setSelected(p) }}
            style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid var(--border)", backgroundColor: "var(--card)", color: "var(--fg)", fontSize: 12, cursor: "pointer" }}
          >
            {plans.map((p: any, i: number) => (
              <option key={p.id} value={p.id}>{p.title ?? `Plan #${plans.length - i}`}</option>
            ))}
          </select>
        )}
        <PrimaryButton onClick={generate} loading={generating || isGenerating} loadingText="Generating...">
          <Play style={{ width: 13, height: 13 }} />{plans.length > 0 ? "Regenerate" : "Generate"} Release Plan
        </PrimaryButton>
      </div>

      {/* Hero */}
      <div style={{ ...card() }}
        onMouseEnter={e => { e.currentTarget.style.borderColor = `${ACCENT}50`; e.currentTarget.style.boxShadow = `0 8px 30px -8px ${ACCENT}25` }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" }}
      >
        <div style={{ position: "absolute", top: -30, right: -30, width: 120, height: 120, borderRadius: "50%", background: `radial-gradient(circle, ${ACCENT}12, transparent 70%)` }} />
        <div style={{ display: "flex", alignItems: "flex-start", gap: 14, position: "relative" }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: ACCENT, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, boxShadow: `0 4px 12px ${ACCENT}30` }}>
            <Rocket size={20} style={{ color: "#fff" }} />
          </div>
          <div style={{ flex: 1 }}>
            <h2 style={{ fontSize: 17, fontWeight: 800, color: C.text, marginBottom: 4 }}>{selected.title ?? "Release Plan"}</h2>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
              {selected.releaseWindow && <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, color: ACCENT, backgroundColor: `${ACCENT}15`, padding: "3px 10px", borderRadius: 99 }}><CalendarDays size={11} />{selected.releaseWindow}</span>}
              <span style={{ fontSize: 11, fontWeight: 700, color: C.success, backgroundColor: `${C.success}15`, padding: "3px 10px", borderRadius: 99 }}>{included.length} included</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: C.muted, backgroundColor: "var(--muted)", padding: "3px 10px", borderRadius: 99 }}>{excluded.length} deferred</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: C.warning, backgroundColor: `${C.warning}15`, padding: "3px 10px", borderRadius: 99 }}>{risks.length} risks</span>
            </div>
            {selected.objective && <p style={{ fontSize: 13, color: C.sub, lineHeight: 1.7 }}>{selected.objective}</p>}
          </div>
        </div>
      </div>

      {/* Included */}
      {included.length > 0 && (
        <PremiumCard title="Included in This Release" icon={ListChecks} color={C.success} glowColor={C.success}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {included.map((item: any, i: number) => (
              <div key={i} style={{ display: "flex", gap: 12, padding: "10px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)", transition: "border-color 0.15s" }}
                onMouseEnter={e => e.currentTarget.style.borderColor = `${C.success}40`}
                onMouseLeave={e => e.currentTarget.style.borderColor = "var(--border)"}
              >
                <CheckCircle2 size={14} style={{ color: C.success, flexShrink: 0, marginTop: 2 }} />
                <div>
                  <p style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{typeof item === "string" ? item : item.title ?? item.name}</p>
                  {item.description && <p style={{ fontSize: 12, color: C.muted, marginTop: 2, lineHeight: 1.5 }}>{item.description}</p>}
                  {item.priority && <span style={{ display: "inline-block", marginTop: 4, fontSize: 10, fontWeight: 700, padding: "1px 8px", borderRadius: 99, backgroundColor: item.priority === "must-have" ? `${C.error}15` : item.priority === "should-have" ? `${C.warning}15` : `${C.info}15`, color: item.priority === "must-have" ? C.error : item.priority === "should-have" ? C.warning : C.info }}>{item.priority}</span>}
                </div>
              </div>
            ))}
          </div>
        </PremiumCard>
      )}

      {/* Excluded */}
      {excluded.length > 0 && (
        <PremiumCard title="Deferred to Next Release" icon={Clock} color={C.muted}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {excluded.map((item: any, i: number) => (
              <div key={i} style={{ display: "flex", gap: 10, padding: "8px 12px", backgroundColor: "var(--bg)", borderRadius: 8, border: "1px solid var(--border)" }}>
                <ChevronRight size={12} style={{ color: C.muted, flexShrink: 0, marginTop: 2 }} />
                <div>
                  <p style={{ fontSize: 12.5, color: C.text }}>{typeof item === "string" ? item : item.title ?? item.name}</p>
                  {item.reason && <p style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{item.reason}</p>}
                </div>
              </div>
            ))}
          </div>
        </PremiumCard>
      )}

      {/* Risks */}
      {risks.length > 0 && (
        <PremiumCard title="Risk Areas" icon={AlertTriangle} color={C.warning} glowColor={C.warning}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {risks.map((risk: any, i: number) => {
              const sevColor = risk.severity === "high" ? C.error : risk.severity === "medium" ? C.warning : C.success
              return (
                <div key={i} style={{ padding: "12px 14px", backgroundColor: "var(--bg)", borderRadius: 10, border: "1px solid var(--border)", borderLeft: `3px solid ${sevColor}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: C.text, flex: 1 }}>{typeof risk === "string" ? risk : risk.area ?? risk.title}</p>
                    {risk.severity && <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 99, backgroundColor: `${sevColor}15`, color: sevColor }}>{risk.severity}</span>}
                  </div>
                  {risk.mitigation && <p style={{ fontSize: 12, color: C.sub, lineHeight: 1.5 }}>Mitigation: {risk.mitigation}</p>}
                </div>
              )
            })}
          </div>
        </PremiumCard>
      )}

      {/* Implementation Notes */}
      {selected.implementationNotes && (
        <PremiumCard title="Implementation Notes" icon={Shield} color={C.info} glowColor={C.info}>
          <div style={{ fontSize: 13, color: C.sub, lineHeight: 1.75, whiteSpace: "pre-wrap" }}>{selected.implementationNotes}</div>
        </PremiumCard>
      )}

      {/* Go-Live Checklist */}
      {goLive.length > 0 && (
        <PremiumCard title="Go-Live Checklist" icon={Flag} color={C.success} glowColor={C.success}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {goLive.map((item: any, i: number) => (
              <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 12px", backgroundColor: "var(--bg)", borderRadius: 8, border: "1px solid var(--border)" }}>
                <div style={{ width: 18, height: 18, borderRadius: 5, border: `2px solid ${C.success}`, flexShrink: 0, marginTop: 1 }} />
                <span style={{ fontSize: 12.5, color: C.sub, lineHeight: 1.5 }}>{typeof item === "string" ? item : (item.task ?? item.title)}</span>
              </div>
            ))}
          </div>
        </PremiumCard>
      )}
    </div>
  )
}
