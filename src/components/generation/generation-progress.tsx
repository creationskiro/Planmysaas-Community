"use client"

import { useState, useEffect, useRef } from "react"
import { Loader2, CheckCircle2, XCircle, Sparkles, Clock, Zap } from "lucide-react"

interface Props {
  /** Is generation currently active (version status === "draft")? */
  active: boolean
  /** Current version status from DB */
  versionStatus?: string | null
  /** Module name for display */
  moduleName: string
  /** Steps specific to this module */
  steps?: string[]
  /** Called when generation completes */
  onComplete?: () => void
  /** Error message if failed */
  error?: string | null
}

const DEFAULT_STEPS: Record<string, string[]> = {
  architecture: ["Analyzing product definition", "Designing system modules", "Mapping data flows", "Defining security boundaries", "Saving architecture"],
  features: ["Reading architecture", "Generating feature specs", "Defining workflows", "Adding edge cases", "Saving specifications"],
  "technical-design": ["Loading architecture", "Designing data models", "Defining services", "Building API groups", "Saving technical design"],
  "frontend-blueprint": ["Reading features", "Designing routes", "Defining page specs", "Building component tree", "Saving blueprint"],
  phases: ["Analyzing scope", "Building phase roadmap", "Assigning milestones", "Mapping risks", "Saving plan"],
  prompts: ["Reading all artifacts", "Generating prompt pack", "Formatting for export", "Saving prompts"],
  documentation: ["Compiling product data", "Writing PRD sections", "Formatting document", "Saving documentation"],
}

const STEP_DURATION_MS = 8000

const C = {
  bg: "rgba(255, 122, 0, 0.04)",
  border: "rgba(255, 122, 0, 0.15)",
  accent: "#FF7A00",
  green: "#22c55e",
  red: "#ef4444",
  text: "var(--fg, #e0e0e0)",
  muted: "var(--muted-fg, #888)",
}

export function GenerationProgress({ active, versionStatus, moduleName, steps, onComplete, error }: Props) {
  const moduleSteps = steps ?? DEFAULT_STEPS[moduleName] ?? ["Processing...", "Generating...", "Saving..."]
  const [currentStep, setCurrentStep] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const startTime = useRef<number>(Date.now())
  const completeCalled = useRef(false)

  // Determine status directly from props — no stale ref tracking
  const status = error || versionStatus === "failed"
    ? "error"
    : active
    ? "generating"
    : "complete"

  // Reset timer when generation starts (active becomes true on mount or re-mount)
  useEffect(() => {
    if (active) {
      startTime.current = Date.now()
      setCurrentStep(0)
      setElapsed(0)
      completeCalled.current = false
    }
  }, [active])

  // Fire onComplete once when transitioning to complete
  useEffect(() => {
    if (status === "complete" && !completeCalled.current) {
      completeCalled.current = true
      onComplete?.()
    }
  }, [status, onComplete])

  // Auto-advance steps + timer while generating
  useEffect(() => {
    if (!active) return

    const interval = setInterval(() => {
      const elapsedMs = Date.now() - startTime.current
      setElapsed(Math.floor(elapsedMs / 1000))
      setCurrentStep(
        Math.min(Math.floor(elapsedMs / STEP_DURATION_MS), moduleSteps.length - 2)
      )
    }, 500)

    return () => clearInterval(interval)
  }, [active, moduleSteps.length])

  const progress = status === "complete"
    ? 100
    : status === "error"
    ? 100
    : Math.min(((currentStep + 1) / moduleSteps.length) * 95, 95)

  const eta = Math.max(0, Math.ceil((moduleSteps.length - currentStep - 1) * (STEP_DURATION_MS / 1000)))

  return (
    <div
      style={{
        background: C.bg,
        border: `1px solid ${C.border}`,
        borderRadius: 12,
        padding: 20,
        marginBottom: 20,
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Shimmer effect while generating */}
      {status === "generating" && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 3,
            background: `linear-gradient(90deg, transparent, ${C.accent}, transparent)`,
            animation: "shimmer 2s ease-in-out infinite",
          }}
        />
      )}

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {status === "generating" ? (
            <div style={{ width: 36, height: 36, borderRadius: 10, background: `linear-gradient(135deg, ${C.accent}, #e06d00)`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Sparkles size={18} color="#fff" style={{ animation: "pulse 2s ease-in-out infinite" }} />
            </div>
          ) : status === "complete" ? (
            <div style={{ width: 36, height: 36, borderRadius: 10, background: "rgba(34, 197, 94, 0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <CheckCircle2 size={18} color={C.green} />
            </div>
          ) : (
            <div style={{ width: 36, height: 36, borderRadius: 10, background: "rgba(239, 68, 68, 0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <XCircle size={18} color={C.red} />
            </div>
          )}
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>
              {status === "generating" ? `Generating ${moduleName.replace(/-/g, " ")}...` : status === "complete" ? "Generation complete" : "Generation failed"}
            </div>
            <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
              {status === "generating"
                ? `Step ${currentStep + 1} of ${moduleSteps.length}`
                : status === "complete"
                ? `Completed in ${elapsed}s`
                : error ?? "An error occurred. Try again."}
            </div>
          </div>
        </div>

        {status === "generating" && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4, color: C.muted }}>
              <Clock size={13} />
              <span style={{ fontVariantNumeric: "tabular-nums" }}>{elapsed}s</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 4, color: C.accent }}>
              <Zap size={13} />
              <span style={{ fontVariantNumeric: "tabular-nums" }}>~{eta}s left</span>
            </div>
          </div>
        )}
      </div>

      {/* Progress bar */}
      <div style={{ height: 6, borderRadius: 3, background: "rgba(255,255,255,0.06)", marginBottom: 16, overflow: "hidden" }}>
        <div
          style={{
            height: "100%",
            borderRadius: 3,
            width: `${progress}%`,
            background: status === "error" ? C.red : status === "complete" ? C.green : `linear-gradient(90deg, ${C.accent}, #ffaa44)`,
            transition: "width 0.5s ease-out",
          }}
        />
      </div>

      {/* Steps list */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {moduleSteps.map((step, i) => {
          const isActive = status === "generating" && i === currentStep
          const isDone = status === "complete" || i < currentStep
          const isFuture = i > currentStep && status === "generating"

          return (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12,
                padding: "4px 0",
                color: isActive ? C.accent : isDone ? C.green : isFuture ? C.muted : C.text,
                fontWeight: isActive ? 600 : 400,
                transition: "all 0.3s",
              }}
            >
              {isDone ? (
                <CheckCircle2 size={14} color={C.green} />
              ) : isActive ? (
                <Loader2 size={14} color={C.accent} style={{ animation: "spin 1s linear infinite" }} />
              ) : (
                <div style={{ width: 14, height: 14, borderRadius: "50%", border: `1.5px solid ${C.muted}`, flexShrink: 0 }} />
              )}
              {step}
            </div>
          )
        })}
      </div>

      <style>{`
        @keyframes shimmer {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  )
}
