"use client"

import { motion } from "motion/react"
import { useEffect, useState } from "react"
import { Sparkles } from "lucide-react"

/**
 * ScoreRing — animated SVG progress ring for the verdict hero card.
 *
 * Inspired by the admin-panel KPI rings + Apple Watch activity rings.
 * On mount, the ring sweeps from 0 → score over 1.2s with an ease-out
 * curve; the number counts up in sync so the two motions feel like
 * one continuous gesture.
 *
 * Color derives from the verdict (passed as `tone`), NOT the raw
 * score — so an 82-pt BUILD_NOW and an 82-pt DO_NOT_BUILD are
 * visually distinct.
 */

export type RingTone = "build" | "pivot" | "reconsider" | "dont" | "neutral"

const TONE_TO_COLOR: Record<RingTone, string> = {
  build:      "#16a34a", // green-600
  pivot:      "#f59e0b", // amber-500
  reconsider: "#ea580c", // orange-600
  dont:       "#dc2626", // red-600
  neutral:    "#64748b", // slate-500 (for pending / pre-run)
}

interface Props {
  /** 0-100. Out-of-range values are clamped. Null = pending state. */
  score: number | null
  /** Drives ring colour. Use "neutral" for pending. */
  tone: RingTone
  /** Total px diameter of the SVG. Default 160. */
  size?: number
  /** Stroke thickness. Default 12. */
  stroke?: number
  /** Show a "/100" suffix under the number. Default true. */
  showSuffix?: boolean
  /** Optional label under the score (e.g. "BUILD NOW"). */
  label?: string
}

export function ScoreRing({
  score,
  tone,
  size = 160,
  stroke = 12,
  showSuffix = true,
  label,
}: Props) {
  const pending = score == null
  const clamped = pending ? 0 : Math.max(0, Math.min(100, score))
  const radius = (size - stroke) / 2
  const circ = 2 * Math.PI * radius
  // 0..100 → 0..circ length of dash. Higher score = more arc filled.
  const dashLen = (clamped / 100) * circ
  const color = TONE_TO_COLOR[tone]

  // Animate the displayed number 0 → score so it feels like one motion
  // with the SVG sweep. Pure useState — no extra deps.
  const [display, setDisplay] = useState(0)
  useEffect(() => {
    if (pending) { setDisplay(0); return }
    const target = Math.round(clamped)
    if (target === 0) { setDisplay(0); return }
    const duration = 1200
    const start = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration)
      // ease-out cubic
      const eased = 1 - Math.pow(1 - p, 3)
      setDisplay(Math.round(target * eased))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [clamped, pending])

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden
      >
        {/* track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.08}
          strokeWidth={stroke}
        />
        {/* progress arc — animated stroke-dasharray sweep */}
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={pending ? "currentColor" : color}
          strokeOpacity={pending ? 0.3 : 1}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: circ - dashLen }}
          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {pending ? (
          // No score yet — render a brand-orange Sparkles icon over a
          // muted ring so the hero doesn't look like a 404. Used during
          // pre-run AND when the run finished without a final verdict
          // (some sections failed → no synthesis output). Icon size
          // scales to ~38% of the ring diameter so it visually fills
          // the ring at any container size the hero hands us.
          <>
            <Sparkles
              style={{
                width:  size * 0.38,
                height: size * 0.38,
                color:  "var(--accent)",
                opacity: 0.85,
              }}
            />
            {label && (
              <span
                className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground"
              >
                {label}
              </span>
            )}
          </>
        ) : (
          <>
            <div className="flex items-baseline">
              <span
                className="text-5xl font-bold tabular-nums tracking-tight"
                style={{ color, lineHeight: 1 }}
              >
                {display}
              </span>
              {showSuffix && (
                <span
                  className="ml-1 text-sm font-medium tabular-nums opacity-60"
                  style={{ color }}
                >
                  /100
                </span>
              )}
            </div>
            {label && (
              <span
                className="mt-1 text-[10px] font-bold uppercase tracking-[0.12em]"
                style={{ color, opacity: 0.85 }}
              >
                {label}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  )
}
