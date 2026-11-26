"use client"

/**
 * Competitive landscape map (premium upgrade 2026-04-25, refined 2026-04-25).
 *
 * SVG bubble chart — no external chart library so it stays light + themable.
 *   - X axis: tier (direct → adjacent → substitute → manual)
 *   - Y axis: strength (0-100, bottom→top)
 *   - Bubble radius: scales with strength (bigger = stronger)
 *   - Bubble color: position taxonomy (Leader / Challenger / Niche / Emerging)
 *   - Hover: React-managed tooltip with full signal breakdown (was broken
 *     <title> SVG element — only top bubble fired, lag was awful)
 *   - Layout: simple collision avoidance pass shifts overlapping bubbles
 *     so dense columns don't stack into one blob
 */

import { useMemo, useState } from "react"
import { POSITION_COLOR, POSITION_LABEL, type CompetitorPosition } from "@/lib/competitor-research/scoring"

export interface LandscapeCompetitor {
  id:                  string
  name:                string
  url?:                string | null
  tier?:               string | null
  strength?:           number | null
  position?:           string | null
  foundedYear?:        number | null
  fundingStage?:       string | null
  estimatedEmployees?: number | null
  estimatedTraffic?:   number | null
  parentCompetitorId?: string | null
  discoveredVia?:      string | null
}

const TIER_ORDER = ["direct", "adjacent", "substitute", "manual"] as const
const TIER_LABEL: Record<string, string> = {
  direct:     "Direct",
  adjacent:   "Adjacent",
  substitute: "Substitute",
  manual:     "Manual / DIY",
}

const W = 920
const H = 520
const PAD = { top: 30, right: 30, bottom: 60, left: 60 }
const PLOT_W = W - PAD.left - PAD.right
const PLOT_H = H - PAD.top - PAD.bottom
const COL_W  = PLOT_W / TIER_ORDER.length

interface PlacedBubble {
  c:    LandscapeCompetitor
  cx:   number
  cy:   number
  r:    number
  pos:  CompetitorPosition
  tier: string
  isExpanded: boolean
}

export function LandscapeMap({ competitors }: { competitors: LandscapeCompetitor[] }) {
  // Hovered bubble id — drives the React tooltip (stable across re-renders).
  const [hoverId, setHoverId] = useState<string | null>(null)

  // Layout pass — strict + collision-aware. useMemo so SVG doesn't recompute
  // every hover state change (would jitter the layout each tooltip).
  const placed: PlacedBubble[] = useMemo(() => {
    if (competitors.length === 0) return []

    // First pass: assign initial position by tier + strength.
    const raw: PlacedBubble[] = competitors.map(c => {
      const tier = (c.tier && TIER_ORDER.includes(c.tier as typeof TIER_ORDER[number]))
        ? c.tier as string
        : "direct"
      const tierIdx = TIER_ORDER.indexOf(tier as typeof TIER_ORDER[number])
      const strength = clamp(c.strength ?? 0, 0, 100)

      // Hash-based jitter inside column so bubbles don't all start at center.
      const jitter = (hashCode(c.id) % 100) / 100  // 0..1 stable per id
      const cx = PAD.left + COL_W * tierIdx + COL_W * (0.20 + 0.60 * jitter)
      const cy = PAD.top + PLOT_H - (PLOT_H * (strength / 100))
      const r  = 10 + (strength / 100) * 24
      const pos: CompetitorPosition = (c.position && ["leader", "challenger", "niche", "emerging"].includes(c.position))
        ? c.position as CompetitorPosition
        : "emerging"

      return { c, cx, cy, r, pos, tier, isExpanded: !!c.parentCompetitorId }
    })

    // Sort by radius DESC so big bubbles claim space first; small ones nudge.
    raw.sort((a, b) => b.r - a.r)

    // Collision-avoidance: for each bubble, if it overlaps an already-placed
    // one, nudge it horizontally (within its column) then vertically until
    // no overlap or N attempts exhausted. O(n²) but n ≤ 20.
    const placedSoFar: PlacedBubble[] = []
    for (const bubble of raw) {
      const tierIdx = TIER_ORDER.indexOf(bubble.tier as typeof TIER_ORDER[number])
      const colMinX = PAD.left + COL_W * tierIdx + bubble.r + 4
      const colMaxX = PAD.left + COL_W * (tierIdx + 1) - bubble.r - 4

      let { cx, cy, r } = bubble
      let attempts = 0
      const MAX_ATTEMPTS = 20

      while (attempts < MAX_ATTEMPTS) {
        const collision = placedSoFar.find(p => {
          const dx = p.cx - cx
          const dy = p.cy - cy
          const dist = Math.sqrt(dx * dx + dy * dy)
          return dist < (p.r + r + 4)  // 4px breathing room
        })
        if (!collision) break

        // Push away from the colliding bubble; clamp x to stay in column.
        const dx = cx - collision.cx
        const dy = cy - collision.cy
        const dist = Math.max(Math.sqrt(dx * dx + dy * dy), 0.001)
        const needed = collision.r + r + 4 - dist + 1
        cx = clamp(cx + (dx / dist) * needed, colMinX, colMaxX)
        cy = clamp(
          cy + (dy / dist) * needed,
          PAD.top  + r,
          PAD.top  + PLOT_H - r,
        )
        attempts++
      }

      placedSoFar.push({ ...bubble, cx, cy, r })
    }
    return placedSoFar
  }, [competitors])

  if (competitors.length === 0) {
    return (
      <div style={{ padding: 48, textAlign: "center", color: "var(--muted-fg)", fontSize: 13 }}>
        No competitors to plot yet. Run research first.
      </div>
    )
  }

  const hovered = placed.find(p => p.c.id === hoverId)

  return (
    <div style={{ position: "relative", overflowX: "auto" }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={H}
        style={{ display: "block", maxWidth: "100%" }}
        onMouseLeave={() => setHoverId(null)}
      >
        {/* ── Axes ── */}
        {[0, 25, 50, 75, 100].map(v => {
          const y = PAD.top + PLOT_H - (PLOT_H * (v / 100))
          return (
            <g key={v}>
              <line
                x1={PAD.left} x2={PAD.left + PLOT_W} y1={y} y2={y}
                stroke="var(--border)"
                strokeDasharray={v === 0 || v === 100 ? "0" : "3 4"}
                strokeWidth={v === 0 || v === 100 ? 1 : 0.5}
                opacity={0.6}
              />
              <text x={PAD.left - 8} y={y + 3} fontSize={10} fill="var(--muted-fg)" textAnchor="end" fontFamily="ui-monospace, monospace">
                {v}
              </text>
            </g>
          )
        })}

        {/* Vertical column dividers + tier labels */}
        {TIER_ORDER.map((tier, i) => {
          const x = PAD.left + COL_W * i
          return (
            <g key={tier}>
              {i > 0 && (
                <line x1={x} x2={x} y1={PAD.top} y2={PAD.top + PLOT_H} stroke="var(--border)" opacity={0.4} />
              )}
              <text x={x + COL_W / 2} y={PAD.top + PLOT_H + 22} fontSize={11} fontWeight={600} fill="var(--fg)" textAnchor="middle">
                {TIER_LABEL[tier]}
              </text>
            </g>
          )
        })}

        {/* Y-axis title */}
        <text x={-(PAD.top + PLOT_H / 2)} y={18} fontSize={10} fontWeight={700} fill="var(--muted-fg)" textAnchor="middle" transform="rotate(-90)" letterSpacing="0.08em">
          STRENGTH
        </text>

        {/* X-axis title */}
        <text x={PAD.left + PLOT_W / 2} y={H - 12} fontSize={10} fontWeight={700} fill="var(--muted-fg)" textAnchor="middle" letterSpacing="0.08em">
          TIER vs YOUR PROJECT
        </text>

        {/* ── Bubbles ── */}
        {placed.map(({ c, cx, cy, r, pos, isExpanded }) => {
          const fill   = POSITION_COLOR[pos]
          const isHover = hoverId === c.id
          return (
            <g
              key={c.id}
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHoverId(c.id)}
              onClick={() => {
                // Click → open competitor's website in new tab if URL exists.
                if (c.url) {
                  const u = c.url.startsWith("http") ? c.url : `https://${c.url}`
                  window.open(u, "_blank", "noopener,noreferrer")
                }
              }}
            >
              {/* Halo for expanded competitors */}
              {isExpanded && (
                <circle cx={cx} cy={cy} r={r + 3} fill="none" stroke={fill} strokeWidth={1} strokeDasharray="2 2" opacity={0.5} />
              )}
              <circle
                cx={cx} cy={cy} r={r}
                fill={fill}
                fillOpacity={isHover ? 0.4 : 0.18}
                stroke={fill}
                strokeWidth={isHover ? 3 : 2}
                style={{ transition: "fill-opacity 0.15s, stroke-width 0.15s" }}
              />
              {/* Always render label — was hidden on small bubbles before, made
                  the chart unreadable. Truncate aggressively. Center-aligned
                  below bubble, slightly larger text on hover. */}
              <text
                x={cx}
                y={cy + r + 12}
                fontSize={isHover ? 11 : 10}
                fontWeight={isHover ? 700 : 600}
                fill={isHover ? fill : "var(--fg)"}
                textAnchor="middle"
                pointerEvents="none"
                style={{ transition: "font-size 0.15s, font-weight 0.15s, fill 0.15s" }}
              >
                {c.name.length > 16 ? c.name.slice(0, 15) + "…" : c.name}
              </text>
            </g>
          )
        })}
      </svg>

      {/* React-managed tooltip — positioned absolutely over the SVG */}
      {hovered && (
        <BubbleTooltip
          c={hovered.c}
          pos={hovered.pos}
          // Anchor near the bubble; clamp to viewport
          left={(hovered.cx / W) * 100}
          top={(hovered.cy / H) * 100}
        />
      )}

      {/* Legend */}
      <div style={{
        marginTop: 12, display: "flex", gap: 16, flexWrap: "wrap",
        fontSize: 11, color: "var(--muted-fg)", padding: "0 8px",
      }}>
        {(["leader", "challenger", "niche", "emerging"] as CompetitorPosition[]).map(p => (
          <div key={p} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{
              width: 12, height: 12, borderRadius: "50%",
              backgroundColor: POSITION_COLOR[p], opacity: 0.4,
              border: `2px solid ${POSITION_COLOR[p]}`,
            }} />
            <span>{POSITION_LABEL[p]}</span>
          </div>
        ))}
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: 12 }}>
          <span style={{ width: 14, height: 14, borderRadius: "50%", border: "1px dashed var(--muted-fg)" }} />
          <span>Discovered via expansion</span>
        </div>
        <div style={{ marginLeft: "auto" }}>
          {competitors.length} competitors · click bubble to visit site · hover for details
        </div>
      </div>
    </div>
  )
}

// ─── Tooltip ──────────────────────────────────────────────────────────

function BubbleTooltip({
  c, pos, left, top,
}: {
  c:    LandscapeCompetitor
  pos:  CompetitorPosition
  left: number  // % of container width
  top:  number  // % of container height
}) {
  // Position the tooltip so it never overflows. Default: above-right of
  // the bubble; if too close to the right edge, flip left; if too close
  // to the top, flip below.
  const flipHoriz = left > 65
  const flipVert  = top  < 25

  return (
    <div
      role="tooltip"
      style={{
        position: "absolute",
        // SVG renders at full container width preserving aspect, so the
        // % values map cleanly onto the rendered chart.
        left: `${left}%`,
        top:  `${top}%`,
        transform: `translate(${flipHoriz ? "-105%" : "5%"}, ${flipVert ? "5%" : "-105%"})`,
        backgroundColor: "var(--card)",
        border: `2px solid ${POSITION_COLOR[pos]}`,
        borderRadius: 8,
        padding: "10px 12px",
        boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
        minWidth: 220,
        maxWidth: 280,
        pointerEvents: "none",
        zIndex: 10,
        fontSize: 12,
        color: "var(--fg)",
        lineHeight: 1.5,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
        <span style={{ width: 10, height: 10, borderRadius: "50%", backgroundColor: POSITION_COLOR[pos] }} />
        <b style={{ fontSize: 13 }}>{c.name}</b>
      </div>
      {c.url && (
        <p style={{ margin: "0 0 6px 0", fontSize: 10, fontFamily: "ui-monospace, monospace", color: "var(--muted-fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {c.url.replace(/^https?:\/\//, "")}
        </p>
      )}
      <table style={{ width: "100%", fontSize: 11 }}>
        <tbody>
          <Row k="Strength"  v={`${c.strength ?? 0}/100`} />
          <Row k="Position"  v={POSITION_LABEL[pos]} />
          {c.tier            && <Row k="Tier"      v={c.tier} />}
          {c.fundingStage    && <Row k="Funding"   v={c.fundingStage} />}
          {c.foundedYear     && <Row k="Founded"   v={`${c.foundedYear}`} />}
          {c.estimatedEmployees != null  && <Row k="Employees" v={`~${c.estimatedEmployees.toLocaleString()}`} />}
          {c.estimatedTraffic   != null  && <Row k="Traffic"   v={`~${c.estimatedTraffic.toLocaleString()}/mo`} />}
        </tbody>
      </table>
      {c.parentCompetitorId && (
        <p style={{ margin: "6px 0 0 0", fontSize: 10, color: "var(--muted-fg)", fontStyle: "italic" }}>
          Found via expansion
        </p>
      )}
      {c.url && (
        <p style={{ margin: "6px 0 0 0", fontSize: 10, color: "var(--muted-fg)" }}>
          Click bubble to visit →
        </p>
      )}
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <td style={{ padding: "1px 0", color: "var(--muted-fg)", fontWeight: 600, width: 70 }}>{k}</td>
      <td style={{ padding: "1px 0" }}>{v}</td>
    </tr>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n))
}

function hashCode(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h) + s.charCodeAt(i)
    h |= 0
  }
  return Math.abs(h)
}
