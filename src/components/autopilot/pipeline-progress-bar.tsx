"use client"

import { useParams, useRouter } from "next/navigation"
import {
  Zap, CheckCircle2, Loader2, XCircle, X, ChevronDown, ChevronUp,
} from "lucide-react"
import { useState, useEffect } from "react"
import { usePipelineFor, PIPELINE_STEPS } from "./pipeline-context"

export function PipelineProgressBar() {
  const router = useRouter()
  const params = useParams()
  const {
    state, steps, doneCount, totalSteps,
    progressPct, currentStepLabel, elapsedSeconds, dismiss,
  } = usePipelineFor(params?.id as string | undefined)

  const [expanded, setExpanded] = useState(false)
  const [tick, setTick] = useState(0)

  // Force re-render for elapsed time display
  useEffect(() => {
    if (state !== "running") return
    const t = setInterval(() => setTick(p => p + 1), 1000)
    return () => clearInterval(t)
  }, [state])

  if (state === "idle") return null

  const isRunning = state === "running"
  const isDone = state === "done"
  const isError = state === "error"

  // Time formatting
  const mins = Math.floor(elapsedSeconds / 60)
  const secs = elapsedSeconds % 60
  const timeStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`

  // ETA estimation (rough: ~30s per step average)
  const remainingSteps = totalSteps - doneCount
  const avgTimePerStep = doneCount > 0 ? elapsedSeconds / doneCount : 30
  const etaSeconds = Math.round(remainingSteps * avgTimePerStep)
  const etaMins = Math.floor(etaSeconds / 60)
  const etaSecs = etaSeconds % 60
  const etaStr = etaMins > 0 ? `~${etaMins}m ${etaSecs}s` : `~${etaSecs}s`

  // Colors
  const barColor = isError ? "var(--destructive)" : isDone ? "var(--success)" : "#FF7A00"
  const barGlow = isError ? "rgba(239,68,68,0.3)" : isDone ? "rgba(34,197,94,0.3)" : "rgba(255,122,0,0.4)"

  return (
    <div style={{
      position: "relative", zIndex: 40,
      borderBottom: "1px solid var(--border)",
      background: "var(--card)",
      overflow: "hidden",
      transition: "all 0.3s ease",
    }}>
      {/* ── Animated progress bar (top edge) ── */}
      <div style={{
        position: "absolute", top: 0, left: 0, height: 3, width: "100%",
        backgroundColor: "var(--border)", overflow: "hidden",
      }}>
        <div style={{
          height: "100%", width: `${progressPct}%`,
          backgroundColor: barColor,
          boxShadow: `0 0 12px ${barGlow}`,
          transition: "width 0.6s cubic-bezier(0.4,0,0.2,1)",
          ...(isRunning ? {
            backgroundImage: `linear-gradient(90deg, ${barColor} 0%, rgba(255,255,255,0.3) 50%, ${barColor} 100%)`,
            backgroundSize: "200% 100%",
            animation: "shimmer 2s infinite linear",
          } : {}),
        }} />
      </div>

      {/* ── Main bar content ── */}
      <div style={{
        display: "flex", alignItems: "center", gap: 12,
        padding: "10px 16px 10px 16px",
        paddingTop: 13, // account for the 3px progress bar
        minHeight: 44,
      }}>
        {/* Icon */}
        <div style={{
          width: 30, height: 30, borderRadius: 8,
          background: isRunning ? "linear-gradient(135deg, #FF7A00, #FF9A35)" : isDone ? "var(--success)" : "var(--destructive)",
          display: "flex", alignItems: "center", justifyContent: "center",
          flexShrink: 0,
          boxShadow: `0 2px 8px ${barGlow}`,
        }}>
          {isRunning ? (
            <Loader2 style={{ width: 15, height: 15, color: "#fff", animation: "spin 1s linear infinite" }} />
          ) : isDone ? (
            <CheckCircle2 style={{ width: 15, height: 15, color: "#fff" }} />
          ) : (
            <XCircle style={{ width: 15, height: 15, color: "#fff" }} />
          )}
        </div>

        {/* Status text */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <p style={{
              fontSize: 13, fontWeight: 600, color: "var(--fg)", margin: 0,
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {isRunning ? "Generating Blueprint" : isDone ? "Blueprint Complete" : "Generation Failed"}
            </p>
            {isRunning && currentStepLabel && (
              <span style={{
                fontSize: 11, fontWeight: 500, color: "#FF7A00",
                padding: "1px 8px", borderRadius: 99,
                backgroundColor: "rgba(255,122,0,0.08)",
                border: "1px solid rgba(255,122,0,0.15)",
                flexShrink: 0, whiteSpace: "nowrap",
              }}>
                {currentStepLabel}
              </span>
            )}
          </div>
          <p style={{ fontSize: 11, color: "var(--muted-fg)", margin: 0, marginTop: 1 }}>
            {isRunning
              ? `Step ${doneCount + 1} of ${totalSteps} · ${timeStr} elapsed · ETA ${etaStr}`
              : isDone
              ? `All ${totalSteps} steps completed in ${timeStr}`
              : `${doneCount} of ${totalSteps} steps completed · Failed after ${timeStr}`
            }
          </p>
        </div>

        {/* Progress percentage */}
        <div style={{
          display: "flex", alignItems: "center", gap: 8,
          flexShrink: 0,
        }}>
          <span style={{
            fontSize: 18, fontWeight: 700, color: barColor,
            fontFamily: "'Inter Tight', sans-serif",
            fontVariantNumeric: "tabular-nums",
            minWidth: 46, textAlign: "right",
          }}>
            {progressPct}%
          </span>

          {/* Expand/collapse button */}
          <button
            onClick={() => setExpanded(p => !p)}
            style={{
              background: "none", border: "1px solid var(--border)", borderRadius: 6,
              width: 28, height: 28, cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "var(--muted-fg)", transition: "all 0.15s",
            }}
            title={expanded ? "Collapse" : "Show steps"}
          >
            {expanded
              ? <ChevronUp style={{ width: 14, height: 14 }} />
              : <ChevronDown style={{ width: 14, height: 14 }} />
            }
          </button>

          {/* Dismiss (only when done or error) */}
          {!isRunning && (
            <button
              onClick={() => { dismiss(); router.refresh() }}
              style={{
                background: "none", border: "none", cursor: "pointer",
                color: "var(--muted-fg)", display: "flex", padding: 4,
              }}
              title="Dismiss"
            >
              <X style={{ width: 14, height: 14 }} />
            </button>
          )}
        </div>
      </div>

      {/* ── Expandable step list ── */}
      <div style={{
        maxHeight: expanded ? 400 : 0,
        overflow: "hidden",
        transition: "max-height 0.3s ease",
      }}>
        <div style={{
          padding: "0 16px 12px",
          display: "flex", flexDirection: "column", gap: 2,
        }}>
          {PIPELINE_STEPS.map((step, i) => {
            const s = steps[step.key]?.status ?? "idle"
            const isActive = s === "running"
            return (
              <div key={step.key} style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "6px 10px", borderRadius: 8,
                backgroundColor: isActive ? "rgba(255,122,0,0.06)" : "transparent",
                transition: "background 0.2s",
              }}>
                <span style={{
                  fontSize: 10, color: "var(--muted-fg)", width: 14, textAlign: "center",
                  fontVariantNumeric: "tabular-nums", flexShrink: 0,
                }}>
                  {i + 1}
                </span>
                {s === "success" ? (
                  <CheckCircle2 style={{ width: 14, height: 14, color: "var(--success)", flexShrink: 0 }} />
                ) : s === "running" ? (
                  <Loader2 style={{ width: 14, height: 14, color: "#FF7A00", flexShrink: 0, animation: "spin 1s linear infinite" }} />
                ) : s === "error" ? (
                  <XCircle style={{ width: 14, height: 14, color: "var(--destructive)", flexShrink: 0 }} />
                ) : (
                  <div style={{
                    width: 14, height: 14, borderRadius: "50%",
                    border: "2px solid var(--border)", flexShrink: 0,
                  }} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{
                    fontSize: 12, margin: 0,
                    fontWeight: isActive ? 600 : 400,
                    color: isActive ? "#FF7A00" : s === "success" ? "var(--success)" : s === "error" ? "var(--destructive)" : "var(--muted-fg)",
                  }}>
                    {step.label}
                  </p>
                </div>
                {s === "success" && steps[step.key]?.meta && (
                  <span style={{ fontSize: 10, color: "var(--muted-fg)" }}>
                    {Object.entries(steps[step.key]!.meta)
                      .filter(([k]) => k !== "error")
                      .map(([k, v]) => `${v}`)
                      .join(" · ")
                    }
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Animations */}
      <style>{`
        @keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
        @keyframes shimmer { 0% { background-position: -200% 0 } 100% { background-position: 200% 0 } }
      `}</style>
    </div>
  )
}
