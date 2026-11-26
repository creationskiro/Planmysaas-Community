"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  Zap, CheckCircle2, Circle, XCircle,
  ChevronRight, X, AlertTriangle, RefreshCw, SkipForward,
} from "lucide-react"
import { usePipelineFor, PIPELINE_STEPS, confirmBriefGaps } from "./pipeline-context"
import { NovaButton } from "@/components/ui/nova-button"

interface PreflightStage {
  stage:         string
  label:         string
  exists:        boolean
  isComplete:    boolean
  lastUpdatedAt: string | null
}
interface PreflightData {
  stages:  PreflightStage[]
  summary: {
    totalStages:       number
    existingCount:     number
    missingCount:      number
    reconfirmRequired: boolean
  }
  modes: {
    skipExisting: { stages: string[]; estimatedCredits: number }
    fullRerun:    { stages: string[]; estimatedCredits: number }
  }
  brief?: { gaps: string[]; href: string }
}

export function AutoPilotButton({ projectId, hasIdea, projectName }: {
  projectId: string
  hasIdea: boolean
  projectName: string
}) {
  const router = useRouter()
  const {
    state, steps, doneCount, totalSteps,
    progressPct, elapsedSeconds, startPipeline, dismiss,
  } = usePipelineFor(projectId)

  const [open,    setOpen]    = useState(false)
  const [confirm, setConfirm] = useState<PreflightData | null>(null)
  const [loading, setLoading] = useState(false)
  // Two-step destructive confirmation for the "re-run everything" CTA —
  // replaces the prior native `window.confirm()` which broke the premium
  // surface every time it fired. Click once to arm, again to commit.
  const [armRerun, setArmRerun] = useState(false)

  // Preflight first — if any stage already exists, show confirmation
  // modal with breakdown + cost estimate. Otherwise proceed straight away.
  const start = async () => {
    if (!hasIdea) return
    setLoading(true)
    try {
      const res = await fetch(`/api/projects/${projectId}/autopilot/preflight`, { cache: "no-store" })
      const data = res.ok ? (await res.json() as PreflightData) : null
      // Same open-decisions check as the sidebar's Generate All.
      if (!(await confirmBriefGaps(data?.brief))) return
      if (data?.summary.reconfirmRequired) {
        setConfirm(data)
        return
      }
      setOpen(true)
      // Mode already decided here (nothing exists yet) — skip the context's
      // own preflight dialog, which is for triggers without one.
      await startPipeline(projectId, { skipExisting: true })
    } finally { setLoading(false) }
  }

  // Called from the confirmation modal — user picked which mode to run.
  const startWithMode = async (skipExisting: boolean) => {
    setConfirm(null)
    setArmRerun(false)
    setOpen(true)
    await startPipeline(projectId, { skipExisting })
  }

  // ── Step icon resolver ──
  // Idle / success / error stay simple. The "running" branch picks a
  // pulse-dot rather than the spinner so the row reads as living without
  // dragging the whole modal into perpetual-motion territory. The dot
  // ring expands + fades on a 1.3s loop — same rhythm as the progress
  // bar shimmer so the eye reads them as one motion system.
  const stepIcon = (key: string) => {
    const s = steps[key]?.status ?? "idle"
    if (s === "success") return (
      <span className="ap-step-icon ap-step-success">
        <CheckCircle2 style={{ width: 16, height: 16, color: "var(--success)", flexShrink: 0 }} />
      </span>
    )
    if (s === "running")  return (
      <span className="ap-step-icon ap-step-running" aria-hidden="true">
        <span className="ap-step-pulse" />
        <span className="ap-step-pulse-core" />
      </span>
    )
    if (s === "error")    return (
      <span className="ap-step-icon">
        <XCircle style={{ width: 16, height: 16, color: "var(--destructive)", flexShrink: 0 }} />
      </span>
    )
    return (
      <span className="ap-step-icon">
        <Circle style={{ width: 16, height: 16, color: "var(--border)", flexShrink: 0 }} />
      </span>
    )
  }

  // ── Trigger label resolver ──
  // Single-icon enforcement (per design rule): the trigger never carries
  // both a leading and trailing icon — the leading one carries the
  // semantic weight (Zap = generate, RefreshCw = retry).
  const triggerLabel = state === "running"
    ? `Generating · ${progressPct}%`
    : loading
      ? "Checking…"
      // One action, one name: the sidebar's button says the same.
      : "Generate All"

  return (
    <>
      {/* ── Trigger button ── */}
      {/* Outline + md keeps the trigger visually weighted equal to the
          rest of the dashboard pipeline buttons — the user's premium ask
          was "no filled CTAs, all transparent". Loading state still
          carries the brand pulse via NovaButton's spinner. */}
      <NovaButton
        variant="outline"
        size="md"
        icon={Zap}
        loading={state === "running" || loading}
        loadingLabel={triggerLabel}
        disabled={!hasIdea || state === "running"}
        onClick={start}
        title={!hasIdea ? "Complete your project idea first" : "Generate the full blueprint"}
      >
        {triggerLabel}
      </NovaButton>

      {/* ── Confirmation modal — only when stages already exist ── */}
      {confirm && (
        <div onClick={() => setConfirm(null)} style={{
          position: "fixed", inset: 0, zIndex: 1001,
          background: "rgba(0,0,0,0.5)", backdropFilter: "blur(6px)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
        }}>
          <div onClick={e => e.stopPropagation()} style={{
            width: 560, maxHeight: "90vh", overflowY: "auto",
            background: "var(--card)", borderRadius: 16, padding: 24,
            border: "1px solid var(--border)",
          }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
              <div style={{
                width: 36, height: 36, borderRadius: 8,
                background: "rgba(245,158,11,0.15)", color: "#f59e0b",
                display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}>
                <AlertTriangle style={{ width: 18, height: 18 }} />
              </div>
              <div style={{ flex: 1 }}>
                <h2 style={{ fontSize: 17, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
                  Already generated — choose carefully
                </h2>
                <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "4px 0 0 0" }}>
                  {confirm.summary.existingCount} of {confirm.summary.totalStages} stages already exist for <b>{projectName}</b>. Re-running uses significant AI tokens.
                </p>
              </div>
              <button
                onClick={() => { setConfirm(null); setArmRerun(false) }}
                aria-label="Close"
                style={{ background: "none", border: "none", color: "var(--muted-fg)", cursor: "pointer", padding: 4 }}
              >
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>

            {/* Per-stage checklist */}
            <div style={{
              padding: 12, borderRadius: 8, backgroundColor: "var(--bg)", border: "1px solid var(--border)",
              marginBottom: 16, maxHeight: 280, overflowY: "auto",
            }}>
              {confirm.stages.map(s => (
                <div key={s.stage} style={{
                  display: "flex", alignItems: "center", gap: 8, padding: "5px 0", fontSize: 12,
                }}>
                  {s.isComplete
                    ? <CheckCircle2 style={{ width: 14, height: 14, color: "var(--success)" }} />
                    : <Circle style={{ width: 14, height: 14, color: "var(--muted-fg)" }} />}
                  <span style={{ flex: 1, color: s.isComplete ? "var(--fg)" : "var(--muted-fg)" }}>
                    {s.label}
                  </span>
                  {s.isComplete && (
                    <span style={{ fontSize: 10, color: "var(--muted-fg)" }}>
                      {s.lastUpdatedAt ? new Date(s.lastUpdatedAt).toLocaleDateString() : ""}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* Two CTAs — skip-existing (cheap) vs full re-run (expensive).
                Both render outline so the modal is one consistent transparent
                surface. The arming pattern on re-run replaces native
                window.confirm() that was breaking the premium surface. */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <NovaButton
                variant="outline"
                size="md"
                icon={SkipForward}
                onClick={() => startWithMode(true)}
                block
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                  Generate only what&rsquo;s missing
                  <span style={{
                    fontSize: 10.5, fontWeight: 600, opacity: 0.8,
                    padding: "1px 7px", borderRadius: 999,
                    background: "rgba(255,122,0,0.10)",
                    border: "1px solid rgba(255,122,0,0.22)",
                  }}>
                    {confirm.modes.skipExisting.stages.length} stages
                  </span>
                </span>
              </NovaButton>

              <NovaButton
                variant="outline"
                size="md"
                icon={RefreshCw}
                onClick={() => {
                  if (armRerun) startWithMode(false)
                  else setArmRerun(true)
                }}
                block
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                  {armRerun ? "Tap again to confirm — overwrites everything" : "Re-generate everything (overwrite)"}
                  <span style={{
                    fontSize: 10.5, fontWeight: 600, opacity: 0.8,
                    padding: "1px 7px", borderRadius: 999,
                    background: "rgba(255,122,0,0.10)",
                    border: "1px solid rgba(255,122,0,0.22)",
                  }}>
                    {confirm.modes.fullRerun.stages.length} stages
                  </span>
                </span>
              </NovaButton>

              <NovaButton
                variant="ghost"
                size="sm"
                onClick={() => { setConfirm(null); setArmRerun(false) }}
                block
              >
                Cancel
              </NovaButton>
            </div>

            <p style={{ fontSize: 10, color: "var(--muted-fg)", margin: "12px 0 0 0", textAlign: "center" }}>
              Costs are estimates. Actual usage tracked in /admin/nova + footer.
            </p>
          </div>
        </div>
      )}

      {/* ── Overlay modal ── */}
      {open && (
        <div style={{
          position: "fixed", inset: 0, zIndex: 1000,
          background: "rgba(0,0,0,0.45)", backdropFilter: "blur(6px)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <div style={{
            width: 520, maxHeight: "90vh", overflow: "auto",
            background: "var(--card)", borderRadius: 20,
            boxShadow: "0 24px 80px rgba(0,0,0,0.18)",
            padding: 32, position: "relative",
            border: "1px solid var(--border)",
          }}>
            {/* Close — only when done/error */}
            {state !== "running" && (
              <button
                onClick={() => { setOpen(false); if (state === "done") { dismiss(); router.refresh() } }}
                aria-label="Close"
                style={{ position: "absolute", top: 16, right: 16, background: "none", border: "none", cursor: "pointer", color: "var(--muted-fg)" }}
              >
                <X style={{ width: 18, height: 18 }} />
              </button>
            )}

            {/* Header */}
            <div style={{ marginBottom: 24 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center",
                  background: state === "done" ? "var(--success)" : state === "error" ? "var(--destructive)" : "linear-gradient(135deg, #FF7A00, #FF9A35)",
                }}>
                  {state === "done" ? <CheckCircle2 style={{ width: 18, height: 18, color: "#fff" }} />
                    : state === "error" ? <XCircle style={{ width: 18, height: 18, color: "#fff" }} />
                    : <Zap style={{ width: 18, height: 18, color: "#fff" }} />}
                </div>
                <div>
                  <p style={{ fontSize: 17, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
                    {state === "done" ? "Generation Complete!" : state === "error" ? "Generation Failed" : "Generating Everything"}
                  </p>
                  <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: 0 }}>{projectName}</p>
                </div>
              </div>

              {/* Progress bar */}
              <div style={{ marginTop: 16, background: "var(--muted)", borderRadius: 8, height: 6, overflow: "hidden" }}>
                <div style={{
                  height: "100%", borderRadius: 8,
                  width: `${progressPct}%`,
                  background: state === "error" ? "var(--destructive)" : state === "done" ? "var(--success)" : "#FF7A00",
                  transition: "width 0.5s ease",
                  ...(state === "running" ? {
                    backgroundImage: "linear-gradient(90deg, #FF7A00 0%, rgba(255,255,255,0.3) 50%, #FF7A00 100%)",
                    backgroundSize: "200% 100%",
                    animation: "ap-shimmer 2s infinite linear",
                  } : {}),
                }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
                <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>{doneCount} of {totalSteps} steps</span>
                {state === "running" && (
                  <span style={{ fontSize: 11, color: "var(--muted-fg)" }}>{elapsedSeconds}s elapsed</span>
                )}
              </div>
            </div>

            {/* Steps list — completed steps fade-in via the .ap-step-row
                animation; running step has a pulsing dot + soft brand-tint
                background; idle stays neutral. */}
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {PIPELINE_STEPS.map((step, i) => {
                const s = steps[step.key]?.status ?? "idle"
                const isActive = s === "running"
                return (
                  <div
                    key={step.key}
                    className={`ap-step-row ap-step-row-${s}`}
                    style={{
                      display: "flex", alignItems: "center", gap: 12,
                      padding: "10px 12px", borderRadius: 10,
                      transition: "background 0.25s ease, border-color 0.25s ease",
                    }}
                  >
                    <span style={{ fontSize: 11, color: "var(--muted-fg)", width: 16, textAlign: "center", flexShrink: 0 }}>{i + 1}</span>
                    {stepIcon(step.key)}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{
                        fontSize: 13,
                        fontWeight: isActive ? 600 : 400,
                        color: isActive ? "#FF7A00" : s === "success" ? "var(--success)" : s === "error" ? "var(--destructive)" : "var(--muted-fg)",
                        margin: 0,
                        transition: "color 0.25s ease, font-weight 0.25s ease",
                      }}>
                        {step.label}
                      </p>
                      <p style={{ fontSize: 11, color: "var(--muted-fg)", margin: 0 }}>{step.desc}</p>
                    </div>
                    {s === "success" && steps[step.key]?.meta && (
                      <ChevronRight style={{ width: 12, height: 12, color: "var(--muted-fg)", flexShrink: 0 }} />
                    )}
                  </div>
                )
              })}
            </div>

            {/* Footer */}
            {state === "done" && (
              <div style={{ marginTop: 20, padding: "14px 16px", background: "var(--success-muted)", borderRadius: 12, border: "1px solid rgba(34,197,94,0.2)" }}>
                <p style={{ fontSize: 13, fontWeight: 600, color: "var(--success)", margin: "0 0 4px" }}>All {totalSteps} systems generated</p>
                <p style={{ fontSize: 12, color: "var(--success)", margin: 0, opacity: 0.85 }}>Full first-version blueprint ready — research, analysis, product definition, architecture, features, tech design, phases, event flows, decisions, initiatives, release plan, frontend, prompts, and PRD.</p>
              </div>
            )}
            {state === "error" && (
              <div style={{ marginTop: 20, padding: "14px 16px", background: "var(--destructive-muted)", borderRadius: 12, border: "1px solid rgba(239,68,68,0.2)" }}>
                <p style={{ fontSize: 13, fontWeight: 600, color: "var(--destructive)", margin: "0 0 4px" }}>Generation encountered an error</p>
                <p style={{ fontSize: 12, color: "var(--destructive)", margin: 0, opacity: 0.85 }}>Completed steps were saved. Try generating individual studios that failed.</p>
              </div>
            )}
            {state === "running" && (
              <p style={{ marginTop: 16, fontSize: 12, color: "var(--muted-fg)", textAlign: "center" }}>
                This takes 2–5 minutes. You can close this modal — progress is tracked in the header bar.
              </p>
            )}
            {state !== "running" && (
              <div style={{ marginTop: 16 }}>
                <NovaButton
                  variant={state === "done" ? "outline" : "ghost"}
                  size="md"
                  icon={state === "done" ? ChevronRight : undefined}
                  block
                  onClick={() => { setOpen(false); if (state === "done") { dismiss(); router.refresh() } }}
                >
                  {state === "done" ? "View Your Blueprint" : "Close"}
                </NovaButton>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Animations — scoped to this overlay so we don't accidentally collide
          with the global shimmer on other progress surfaces. */}
      <style jsx global>{`
        @keyframes ap-shimmer { 0% { background-position: -200% 0 } 100% { background-position: 200% 0 } }

        /* Step icon container — fixed 16px so the row layout doesn't shift
           when an idle Circle becomes a running pulse-dot. */
        .ap-step-icon {
          position: relative;
          display: inline-flex; align-items: center; justify-content: center;
          width: 16px; height: 16px; flex-shrink: 0;
        }

        /* Running step — concentric pulse: core dot (6px) holds steady while
           the outer ring expands + fades. Loops at 1.3s to feel alive without
           strobing. */
        .ap-step-pulse {
          position: absolute; inset: 0;
          width: 16px; height: 16px;
          border-radius: 50%;
          background: rgba(255,122,0,0.35);
          animation: ap-step-pulse 1.3s ease-out infinite;
        }
        .ap-step-pulse-core {
          width: 6px; height: 6px;
          border-radius: 50%;
          background: #FF7A00;
          box-shadow: 0 0 6px rgba(255,122,0,0.6);
        }
        @keyframes ap-step-pulse {
          0%   { transform: scale(0.6); opacity: 0.7; }
          80%  { transform: scale(1.4); opacity: 0;   }
          100% { transform: scale(1.4); opacity: 0;   }
        }

        /* Success — subtle scale-up bounce on first transition, then settle.
           Captures the moment the step flips green. */
        .ap-step-success {
          animation: ap-step-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        @keyframes ap-step-pop {
          0%   { transform: scale(0.7); }
          60%  { transform: scale(1.15); }
          100% { transform: scale(1); }
        }

        /* Step row backgrounds — bound to status class so the transition
           between idle → running → success animates cleanly. */
        .ap-step-row-idle    { background: transparent;                  border: 1px solid transparent; }
        .ap-step-row-running {
          background: rgba(255,122,0,0.06);
          border: 1px solid rgba(255,122,0,0.20);
        }
        .ap-step-row-success {
          background: var(--success-muted);
          border: 1px solid rgba(34,197,94,0.20);
        }
        .ap-step-row-error {
          background: var(--destructive-muted);
          border: 1px solid rgba(239,68,68,0.20);
        }
      `}</style>
    </>
  )
}
