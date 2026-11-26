"use client"

/**
 * SvgScatter — dependency-free 2-axis scatter / bubble plot.
 * ───────────────────────────────────────────────────────────────────────────
 * Replaces recharts <ScatterChart> in the idea-validation section views.
 * recharts' ResponsiveContainer collapses the chart wrapper to 0 width in
 * this app's flex/grid section layout, so the scatter rendered blank (all
 * symbols positioned outside a 0-width SVG viewport). A plain inline SVG with
 * a fixed `viewBox` + `width:100%` is inherently responsive with ZERO runtime
 * measurement, so it can never mis-size or overflow.
 *
 * Used by: upgrade-opportunity (Effort×Impact), risk-register
 * (Probability×Impact), competitive-landscape (positioning).
 */

export interface ScatterPoint {
  x: number
  y: number
  color: string
  /** Bubble radius in viewBox units. Default 6. */
  r?: number
  label?: string
}

interface SvgScatterProps {
  points: ScatterPoint[]
  xDomain: [number, number]
  yDomain: [number, number]
  xTicks: Array<{ value: number; label: string }>
  yTicks: Array<{ value: number; label: string }>
  xLabel: string
  yLabel: string
  /** Optional 2×2 quadrant tints [topLeft, topRight, bottomLeft, bottomRight]. */
  quadrants?: [string, string, string, string]
  height?: number
}

const VB_W = 480
const M = { top: 12, right: 16, bottom: 30, left: 40 }

export function SvgScatter({
  points,
  xDomain,
  yDomain,
  xTicks,
  yTicks,
  xLabel,
  yLabel,
  quadrants,
  height = 240,
}: SvgScatterProps) {
  const VB_H = Math.round((height / 480) * VB_W) // keep aspect stable to the viewBox
  const plotW = VB_W - M.left - M.right
  const plotH = VB_H - M.top - M.bottom
  const [xMin, xMax] = xDomain
  const [yMin, yMax] = yDomain

  const px = (x: number) => M.left + ((x - xMin) / (xMax - xMin || 1)) * plotW
  const py = (y: number) => M.top + plotH - ((y - yMin) / (yMax - yMin || 1)) * plotH

  const midX = M.left + plotW / 2
  const midY = M.top + plotH / 2

  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      width="100%"
      style={{ display: "block", height: "auto", maxWidth: "100%" }}
      role="img"
      aria-label={`${xLabel} versus ${yLabel} scatter plot`}
    >
      {/* Quadrant tints */}
      {quadrants && (
        <>
          <rect x={M.left} y={M.top} width={plotW / 2} height={plotH / 2} fill={quadrants[0]} />
          <rect x={midX} y={M.top} width={plotW / 2} height={plotH / 2} fill={quadrants[1]} />
          <rect x={M.left} y={midY} width={plotW / 2} height={plotH / 2} fill={quadrants[2]} />
          <rect x={midX} y={midY} width={plotW / 2} height={plotH / 2} fill={quadrants[3]} />
        </>
      )}

      {/* Grid lines at ticks */}
      {xTicks.map((t) => (
        <line
          key={`gx-${t.value}`}
          x1={px(t.value)} y1={M.top} x2={px(t.value)} y2={M.top + plotH}
          stroke="var(--border)" strokeOpacity={0.5} strokeWidth={1}
        />
      ))}
      {yTicks.map((t) => (
        <line
          key={`gy-${t.value}`}
          x1={M.left} y1={py(t.value)} x2={M.left + plotW} y2={py(t.value)}
          stroke="var(--border)" strokeOpacity={0.5} strokeWidth={1}
        />
      ))}

      {/* Axis frame */}
      <line x1={M.left} y1={M.top} x2={M.left} y2={M.top + plotH} stroke="var(--border)" strokeWidth={1} />
      <line x1={M.left} y1={M.top + plotH} x2={M.left + plotW} y2={M.top + plotH} stroke="var(--border)" strokeWidth={1} />

      {/* X tick labels */}
      {xTicks.map((t) => (
        <text
          key={`xl-${t.value}`}
          x={px(t.value)} y={M.top + plotH + 14}
          textAnchor="middle" fontSize={10} fill="var(--muted-fg)"
        >
          {t.label}
        </text>
      ))}
      {/* Y tick labels */}
      {yTicks.map((t) => (
        <text
          key={`yl-${t.value}`}
          x={M.left - 6} y={py(t.value) + 3}
          textAnchor="end" fontSize={10} fill="var(--muted-fg)"
        >
          {t.label}
        </text>
      ))}

      {/* Axis titles */}
      <text x={M.left + plotW / 2} y={VB_H - 4} textAnchor="middle" fontSize={10} fontWeight={700} fill="var(--muted-fg)">
        {xLabel}
      </text>
      <text
        x={-(M.top + plotH / 2)} y={12}
        transform="rotate(-90)" textAnchor="middle" fontSize={10} fontWeight={700} fill="var(--muted-fg)"
      >
        {yLabel}
      </text>

      {/* Points — clamp centres to [edge+r] so bubbles at a domain extreme
          (e.g. all-max values) never clip against the plot frame. */}
      {points.map((p, i) => {
        const r = p.r ?? 6
        const cx = Math.min(M.left + plotW - r, Math.max(M.left + r, px(p.x)))
        const cy = Math.min(M.top + plotH - r, Math.max(M.top + r, py(p.y)))
        return (
          <circle
            key={i}
            cx={cx} cy={cy} r={r}
            fill={p.color} fillOpacity={0.55} stroke={p.color} strokeWidth={1.5}
          >
            {p.label && <title>{p.label}</title>}
          </circle>
        )
      })}
    </svg>
  )
}
