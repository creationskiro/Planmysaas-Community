"use client"

/**
 * Idea Validation — shared design primitives.
 * ───────────────────────────────────────────────────────────────────────────
 * Mirrors the design language used by `/admin/manager/chat` (gold standard
 * per CLAUDE.md) and `/app/projects/[id]/architecture` (premium project
 * page). Brand orange #FF7A00, transparent-outline pill buttons, var(--card)
 * cards with 14px radius + 20-22px padding, soft radial-glow accents,
 * 10px/700 uppercase eyebrow labels with 0.09em letter-spacing.
 *
 * Use these everywhere in idea-validation so the section views, the report
 * page header, the sidebar, and the generic fallback all read as one
 * consistent surface — not a patchwork.
 */

import * as React from "react"
import { useState } from "react"

// ── Design tokens ─────────────────────────────────────────────────────────

/**
 * Format a model-generated number for display.
 *
 * Section content comes from a language model, so any single field can be
 * absent, null, or a string on any given run — and a bare
 * `value.toLocaleString()` on one of those throws, which in a client component
 * takes the entire report down rather than degrading one figure. That is not
 * hypothetical: it killed a customer's public shared report in production on
 * 4 Sep 2026 because one summary field the v2 generator used to emit was no
 * longer produced by v3.
 *
 * Returns `fallback` for anything that is not a finite number, so a missing
 * field costs one dash instead of the page.
 */
export function fmtNum(value: unknown, fallback = "—"): string {
  if (typeof value === "number" && Number.isFinite(value)) return value.toLocaleString()
  const parsed = typeof value === "string" ? Number(value) : NaN
  return Number.isFinite(parsed) ? parsed.toLocaleString() : fallback
}

export const ACCENT = "#FF7A00"

// Restraint palette — premium dark UIs (Linear / Vercel / Notion-dark) lean
// heavily on monochrome + a single accent, with semantic colors used ONLY
// when the signal is real (a genuine error, a confirmed success). Bright
// rainbow palettes look juvenile in dark mode and reduce perceived quality.
//
// These values are MUTED on purpose — desaturated so they sit alongside
// neutrals without screaming. Where we used to map 5+ categories to 5+ hues,
// we now use ACCENT for the primary signal and `subtle` for everything else,
// relying on icon + typography + position for differentiation.
export const IV = {
  text:    "var(--fg)",
  sub:     "var(--muted-fg)",
  muted:   "var(--muted-fg)",
  border:  "var(--border)",
  card:    "var(--card)",
  bg:      "var(--bg)",
  accent:  ACCENT,
  // Muted semantic palette — used sparingly + only on real signals.
  success: "#5bb87a",  // was #22c55e (too neon)
  warning: "#d8a64a",  // was #f59e0b (too neon)
  error:   "#e07a7a",  // was #ef4444 (too neon)
  danger:  "#cd5e5e",  // was #dc2626 (too saturated)
  // Info / accent-2 — used only when ACCENT alone doesn't carry the meaning.
  // Default for "neutral signal" contexts.
  subtle:  "var(--muted-fg)",
} as const

// ── Card primitive ────────────────────────────────────────────────────────

/**
 * Style helper that produces the canonical card surface used across the
 * project pages. Spread into an inline style with optional overrides.
 *
 *   <div style={card({ padding: "16px 18px" })}>...</div>
 *
 * Premium feel comes from:
 *   • Tight 1px border in var(--border)
 *   • Soft layered shadow (subtle elevation, not dramatic)
 *   • Inset top highlight (1px hairline at low opacity — the "lit from
 *     above" trick used by Linear, Vercel, GitHub dark)
 *   • Generous corner radius (16) but not bubbly
 *   • Adequate padding + transition for hover lift
 */
export function card(extra?: React.CSSProperties): React.CSSProperties {
  return {
    backgroundColor: IV.card,
    border:          `1px solid ${IV.border}`,
    borderRadius:    16,
    padding:         "20px 22px",
    position:        "relative",
    overflow:        "hidden",
    // Layered shadow: outer (lift) + inset top (the hairline highlight).
    boxShadow:       "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)",
    transition:      "transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease",
    ...extra,
  }
}

/**
 * Premium card with optional corner glow + interactive hover lift. Title is
 * an eyebrow label. Mirrors PremiumCard from architecture page.
 */
export function IVCard({
  title,
  color,
  hoverable = true,
  children,
  padding,
}: {
  title?: string
  color?: string
  hoverable?: boolean
  children: React.ReactNode
  padding?: string
}) {
  return (
    <div
      style={card({
        padding: padding ?? "20px 22px",
      })}
      onMouseEnter={
        hoverable
          ? (e) => {
              e.currentTarget.style.borderColor = `${ACCENT}33`
              e.currentTarget.style.transform = "translateY(-1px)"
              e.currentTarget.style.boxShadow =
                "0 6px 18px -6px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.05)"
            }
          : undefined
      }
      onMouseLeave={
        hoverable
          ? (e) => {
              e.currentTarget.style.borderColor = IV.border
              e.currentTarget.style.transform = "none"
              e.currentTarget.style.boxShadow =
                "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)"
            }
          : undefined
      }
    >
      {title && (
        <p
          style={{
            ...eyebrowStyle,
            color:        color ?? IV.muted,
            marginBottom: 14,
            position:     "relative",
          }}
        >
          {title}
        </p>
      )}
      <div style={{ position: "relative" }}>{children}</div>
    </div>
  )
}

// ── Eyebrow label ────────────────────────────────────────────────────────

export const eyebrowStyle: React.CSSProperties = {
  fontSize:       10,
  fontWeight:     700,
  color:          IV.muted,
  textTransform:  "uppercase",
  letterSpacing:  "0.09em",
  margin:         0,
}

export function Eyebrow({
  children,
  color,
  style,
}: {
  children: React.ReactNode
  color?: string
  style?: React.CSSProperties
}) {
  return (
    <div style={{ ...eyebrowStyle, color: color ?? IV.muted, ...style }}>
      {children}
    </div>
  )
}

// ── KPI / Stat card ──────────────────────────────────────────────────────

/**
 * KPI / Stat card — mirrors `/admin/DashboardClient.tsx` KPICard exactly so
 * the idea-validation page reads as the same surface as admin (the user's
 * gold standard). Key visual marks:
 *   • 18-20px padding · 14 radius · 1px border
 *   • Hover: border tints accent, lifts -2px, layered shadow appears
 *   • Top-right 90px radial-gradient glow (opacity 0.6 → 1 on hover)
 *   • Icon container 36×36, radius 10, bg color@18% — bg darkens on hover
 *   • Value 30px / weight 800 / -0.03em letter-spacing
 *   • Label 11px / muted color
 *   • Sub 10px / disabled color
 *   • Optional delta indicator with ↑/↓ arrow + percent
 */
export function KPIStat({
  label,
  value,
  icon: Icon,
  color = ACCENT,
  sub,
  delta,
}: {
  label: string
  value: string | number
  icon?: React.ElementType
  color?: string
  sub?: string
  /** Signed percentage. Positive renders as green ↑; negative red ↓. */
  delta?: number
}) {
  return (
    <div
      style={{
        ...card({ padding: "18px 20px", cursor: "default" }),
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = `${color}50`
        e.currentTarget.style.transform = "translateY(-2px)"
        e.currentTarget.style.boxShadow =
          `0 8px 24px -8px ${color}30, inset 0 1px 0 rgba(255,255,255,0.05)`
        const glow = e.currentTarget.querySelector<HTMLDivElement>("[data-glow]")
        if (glow) glow.style.opacity = "1"
        const iconBg = e.currentTarget.querySelector<HTMLDivElement>("[data-icon-bg]")
        if (iconBg) iconBg.style.background = `${color}30`
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = IV.border
        e.currentTarget.style.transform = "none"
        e.currentTarget.style.boxShadow =
          "0 1px 3px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.04)"
        const glow = e.currentTarget.querySelector<HTMLDivElement>("[data-glow]")
        if (glow) glow.style.opacity = "0.6"
        const iconBg = e.currentTarget.querySelector<HTMLDivElement>("[data-icon-bg]")
        if (iconBg) iconBg.style.background = `${color}18`
      }}
    >
      <div
        data-glow
        style={{
          position:      "absolute",
          top:           -24,
          right:         -24,
          width:         90,
          height:        90,
          borderRadius:  "50%",
          background:    `radial-gradient(circle, ${color}15, transparent 70%)`,
          pointerEvents: "none",
          opacity:       0.6,
          transition:    "opacity 0.2s ease",
        }}
      />
      <div
        style={{
          display:        "flex",
          justifyContent: "space-between",
          alignItems:     "flex-start",
          marginBottom:   14,
          position:       "relative",
        }}
      >
        {Icon && (
          <div
            data-icon-bg
            style={{
              width:           36,
              height:          36,
              borderRadius:    10,
              background:      `${color}18`,
              display:         "flex",
              alignItems:      "center",
              justifyContent:  "center",
              transition:      "background 0.2s ease",
            }}
          >
            <Icon size={16} style={{ color }} />
          </div>
        )}
        {delta !== undefined && (
          <span
            style={{
              display:            "inline-flex",
              alignItems:         "center",
              gap:                2,
              fontSize:           11,
              fontWeight:         700,
              color:              delta >= 0 ? IV.success : IV.danger,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {delta >= 0 ? "↑" : "↓"}
            {Math.abs(delta)}%
          </span>
        )}
      </div>
      <div
        style={{
          fontSize:           30,
          fontWeight:         800,
          color:              IV.text,
          letterSpacing:      "-0.03em",
          lineHeight:         1,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: 11, color: IV.muted, marginTop: 6 }}>{label}</div>
      {sub && <div style={{ fontSize: 10, color: IV.muted, marginTop: 2, opacity: 0.7 }}>{sub}</div>}
    </div>
  )
}

// ── Status pill ──────────────────────────────────────────────────────────

/**
 * StatusPill — restrained chip language.
 *
 * Default = outline-only (transparent bg + neutral border + neutral text)
 * to match the PrimaryButton "transparent outline" pattern used everywhere
 * in /shared/buttons. Semantic tones add a faint background tint + colored
 * border + colored text — but only when the tone carries REAL signal.
 *
 * Why this matters: a page with 10 brightly-tinted pills reads cluttered.
 * Outline-default + semantic-when-needed lets the eye find the real signal.
 */
export function StatusPill({
  tone,
  children,
  size = "md",
}: {
  tone: "success" | "warning" | "error" | "info" | "neutral" | "accent"
  children: React.ReactNode
  size?: "sm" | "md"
}) {
  // Outline-default everywhere; tints only on success / warning / error / accent
  // for cases where the founder MUST notice the chip's tone. info + neutral
  // stay transparent — they don't add value as colored chips.
  const colors: Record<typeof tone, { fg: string; bg: string; border: string }> = {
    success: { fg: IV.success, bg: "rgba(91,184,122,0.08)", border: "rgba(91,184,122,0.32)" },
    warning: { fg: IV.warning, bg: "rgba(216,166,74,0.08)", border: "rgba(216,166,74,0.32)" },
    error:   { fg: IV.error,   bg: "rgba(224,122,122,0.08)", border: "rgba(224,122,122,0.34)" },
    info:    { fg: IV.muted,   bg: "transparent",            border: IV.border },
    neutral: { fg: IV.muted,   bg: "transparent",            border: IV.border },
    accent:  { fg: ACCENT,     bg: "rgba(255,122,0,0.08)",   border: "rgba(255,122,0,0.32)" },
  }
  const c = colors[tone]
  const sizeStyles = size === "sm"
    ? { padding: "2px 8px",  fontSize: 10,   letterSpacing: "0.04em" }
    : { padding: "3px 10px", fontSize: 10.5, letterSpacing: "0.05em" }
  return (
    <span
      style={{
        display:        "inline-flex",
        alignItems:     "center",
        gap:            4,
        borderRadius:   999,
        background:     c.bg,
        color:          c.fg,
        border:         `1px solid ${c.border}`,
        fontWeight:     700,
        textTransform:  "uppercase",
        ...sizeStyles,
      }}
    >
      {children}
    </span>
  )
}

// ── 0-100 ring score (SVG) ───────────────────────────────────────────────

export function RingScore({
  score,
  max = 100,
  size = 72,
  color = ACCENT,
  label,
  big = false,
}: {
  score: number
  max?: number
  size?: number
  color?: string
  label?: string
  big?: boolean
}) {
  const s = Math.max(0, Math.min(max, score))
  const r = (size - 10) / 2
  const circ = 2 * Math.PI * r
  const dash = (s / max) * circ
  const fontSize = big
    ? Math.max(20, size * 0.32)
    : size < 60 ? 12 : size < 80 ? 16 : 22
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={IV.border} strokeWidth={8} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={8}
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 6px ${color}60)`, transition: "stroke-dasharray 0.5s ease" }}
        />
      </svg>
      <div
        style={{
          position:       "absolute",
          inset:          0,
          display:        "flex",
          flexDirection:  "column",
          alignItems:     "center",
          justifyContent: "center",
        }}
      >
        <span
          style={{
            fontSize,
            fontWeight:    800,
            color:         IV.text,
            lineHeight:    1,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {s}
        </span>
        {label && (
          <span
            style={{
              fontSize:      9,
              color:         IV.muted,
              textAlign:     "center",
              marginTop:     2,
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              fontWeight:    700,
            }}
          >
            {label}
          </span>
        )}
      </div>
    </div>
  )
}

// ── Horizontal bar (0-100 percentage) ────────────────────────────────────

export function PercentBar({
  value,
  max = 100,
  color = ACCENT,
  height = 6,
  showValue = false,
}: {
  value: number
  max?: number
  color?: string
  height?: number
  showValue?: boolean
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, width: "100%" }}>
      <div
        style={{
          flex:         1,
          height,
          background:   IV.bg,
          border:       `1px solid ${IV.border}`,
          borderRadius: 99,
          overflow:     "hidden",
        }}
      >
        <div
          style={{
            height:     "100%",
            width:      `${pct}%`,
            background: color,
            transition: "width 0.4s ease",
          }}
        />
      </div>
      {showValue && (
        <span
          style={{
            fontSize:           11,
            fontWeight:         700,
            color:              IV.text,
            fontVariantNumeric: "tabular-nums",
            minWidth:           40,
            textAlign:          "right",
          }}
        >
          {value.toFixed(value % 1 === 0 ? 0 : 1)}
        </span>
      )}
    </div>
  )
}

// ── Stat list (key: value rows) ──────────────────────────────────────────

export function StatList({
  items,
}: {
  items: Array<{ label: string; value: React.ReactNode; tone?: "default" | "accent" | "muted" }>
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
      {items.map((it, idx) => (
        <div
          key={idx}
          style={{
            display:        "flex",
            justifyContent: "space-between",
            alignItems:     "center",
            padding:        "8px 0",
            borderBottom:   idx === items.length - 1 ? "none" : `1px dashed ${IV.border}`,
            gap:            16,
          }}
        >
          <span style={{ fontSize: 12, color: IV.sub, lineHeight: 1.5 }}>{it.label}</span>
          <span
            style={{
              fontSize:           13,
              fontWeight:         it.tone === "accent" ? 700 : 600,
              color:              it.tone === "accent" ? ACCENT : it.tone === "muted" ? IV.muted : IV.text,
              textAlign:          "right",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {it.value}
          </span>
        </div>
      ))}
    </div>
  )
}

// ── Chip list (tags / categories) ────────────────────────────────────────

export function ChipList({
  items,
  color = ACCENT,
  variant = "outline",
}: {
  items: string[]
  color?: string
  variant?: "outline" | "solid"
}) {
  // Sections hand this sentences as well as tags. A sentence in a 999px pill
  // turns into a stretched oval with its corners cut through the text on a
  // phone (2026-10-02), so a list holding any sentence renders as rows.
  if (items.some(it => it.length > 48)) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {items.map((it, idx) => (
          <div
            key={idx}
            style={{
              padding:      "8px 12px",
              borderRadius: 8,
              fontSize:     12.5,
              lineHeight:   1.5,
              color:        "var(--fg)",
              background:   `${color}0d`,
              borderLeft:   `2px solid ${color}`,
            }}
          >
            {it}
          </div>
        ))}
      </div>
    )
  }
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {items.map((it, idx) => (
        <span
          key={idx}
          style={{
            display:      "inline-flex",
            alignItems:   "center",
            padding:      "4px 10px",
            borderRadius: 999,
            fontSize:     11.5,
            fontWeight:   500,
            color:        variant === "solid" ? "#fff" : color,
            background:   variant === "solid" ? color : `${color}12`,
            border:       variant === "solid" ? "none" : `1px solid ${color}40`,
            lineHeight:   1.4,
          }}
        >
          {it}
        </span>
      ))}
    </div>
  )
}

// ── Callout (info/success/warning/error inset block) ─────────────────────

export function Callout({
  tone,
  title,
  children,
  icon: Icon,
}: {
  tone: "info" | "success" | "warning" | "error" | "accent" | "neutral"
  title?: string
  children: React.ReactNode
  icon?: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
}) {
  // Restrained palette — neutral surface for non-critical callouts, faint
  // tints reserved for actual signal (success / warning / error / accent).
  const palette: Record<typeof tone, { fg: string; bg: string; border: string }> = {
    info:    { fg: IV.muted,   bg: IV.bg,                   border: IV.border },
    success: { fg: IV.success, bg: "rgba(91,184,122,0.06)", border: "rgba(91,184,122,0.22)" },
    warning: { fg: IV.warning, bg: "rgba(216,166,74,0.06)", border: "rgba(216,166,74,0.22)" },
    error:   { fg: IV.error,   bg: "rgba(224,122,122,0.06)",border: "rgba(224,122,122,0.24)" },
    accent:  { fg: ACCENT,     bg: "rgba(255,122,0,0.06)",  border: "rgba(255,122,0,0.22)" },
    neutral: { fg: IV.muted,   bg: IV.bg,                   border: IV.border },
  }
  const c = palette[tone]
  return (
    <div
      style={{
        padding:      "12px 16px",
        background:   c.bg,
        border:       `1px solid ${c.border}`,
        borderRadius: 10,
      }}
    >
      {(title || Icon) && (
        <div
          style={{
            display:      "flex",
            alignItems:   "center",
            gap:          8,
            marginBottom: 6,
          }}
        >
          {Icon && <Icon size={13} style={{ color: c.fg }} />}
          {title && (
            <Eyebrow color={c.fg}>{title}</Eyebrow>
          )}
        </div>
      )}
      <div style={{ fontSize: 13, color: IV.text, lineHeight: 1.6 }}>
        {children}
      </div>
    </div>
  )
}

// ── Section heading with optional icon + meta ────────────────────────────

export function SectionHeading({
  icon: Icon,
  title,
  meta,
  color = ACCENT,
}: {
  icon?: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
  title: string
  meta?: React.ReactNode
  color?: string
}) {
  return (
    <div
      style={{
        display:        "flex",
        alignItems:     "center",
        justifyContent: "space-between",
        gap:            10,
        marginBottom:   12,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {Icon && <Icon size={14} style={{ color }} />}
        <h3
          style={{
            margin:        0,
            fontSize:      14,
            fontWeight:    700,
            color:         IV.text,
            letterSpacing: "-0.01em",
          }}
        >
          {title}
        </h3>
      </div>
      {meta && (
        <div style={{ fontSize: 11, color: IV.sub, fontWeight: 500 }}>{meta}</div>
      )}
    </div>
  )
}

// ── Collapsible block ────────────────────────────────────────────────────

export function Collapsible({
  title,
  defaultOpen = false,
  children,
}: {
  title: React.ReactNode
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div
      style={{
        border:       `1px solid ${IV.border}`,
        background:   IV.card,
        borderRadius: 10,
        overflow:     "hidden",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{
          width:          "100%",
          padding:        "12px 16px",
          background:     "transparent",
          border:         "none",
          cursor:         "pointer",
          textAlign:      "left",
          display:        "flex",
          alignItems:     "center",
          justifyContent: "space-between",
          gap:            10,
          fontFamily:     "inherit",
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 600, color: IV.text }}>{title}</span>
        <span style={{ fontSize: 11, color: IV.muted, fontWeight: 600 }}>
          {open ? "−" : "+"}
        </span>
      </button>
      {open && (
        <div style={{ padding: "0 16px 14px", borderTop: `1px solid ${IV.border}`, paddingTop: 14 }}>
          {children}
        </div>
      )}
    </div>
  )
}

// ── Common: text paragraph + label-value row helpers ─────────────────────

export function Paragraph({ children }: { children: React.ReactNode }) {
  return (
    <p
      style={{
        margin:     0,
        fontSize:   13,
        color:      IV.text,
        lineHeight: 1.7,
      }}
    >
      {children}
    </p>
  )
}

export function MutedParagraph({ children }: { children: React.ReactNode }) {
  return (
    <p
      style={{
        margin:     0,
        fontSize:   12.5,
        color:      IV.sub,
        lineHeight: 1.65,
      }}
    >
      {children}
    </p>
  )
}

// ── Chart primitives (SVG, no library) ────────────────────────────────────
//
// Premium dark UIs need quick-scan visuals. These primitives stay lightweight
// (no recharts / no nivo / no chart.js) so they ship with zero added bundle
// cost. Use them inside section views to turn structured data into shapes.

/**
 * Radar chart — N-axis polygon for comparing related scores at a glance.
 * Used by Porter's 5 Forces (5 axes × 1-10 scale).
 *
 * Renders as a hex/penta/etc. lattice with the score polygon overlaid in
 * brand accent. Labels orbit the outside. Single accent color — restraint.
 */
export function RadarChart({
  axes,
  max = 10,
  size = 280,
  rings = 4,
  color = ACCENT,
}: {
  axes: Array<{ label: string; score: number }>
  max?: number
  size?: number
  rings?: number
  color?: string
}) {
  const cx = size / 2
  const cy = size / 2
  const r  = size / 2 - 36  // leave room for outer labels
  const n  = axes.length
  // Each axis angle, starting at top (12 o'clock) and going clockwise.
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n
  const pointAt = (i: number, ratio: number) => ({
    x: cx + Math.cos(angle(i)) * r * ratio,
    y: cy + Math.sin(angle(i)) * r * ratio,
  })

  // Lattice ring polygons
  const ringPolys: string[] = []
  for (let ring = 1; ring <= rings; ring++) {
    const ratio = ring / rings
    const pts = axes.map((_, i) => {
      const p = pointAt(i, ratio)
      return `${p.x},${p.y}`
    }).join(" ")
    ringPolys.push(pts)
  }

  // Score polygon
  const scorePts = axes.map((a, i) => {
    const ratio = Math.max(0, Math.min(1, a.score / max))
    const p = pointAt(i, ratio)
    return `${p.x},${p.y}`
  }).join(" ")

  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ overflow: "visible" }}>
        {/* Concentric rings */}
        {ringPolys.map((pts, idx) => (
          <polygon
            key={idx}
            points={pts}
            fill="none"
            stroke={IV.border}
            strokeWidth={1}
            opacity={0.6}
          />
        ))}
        {/* Axes lines */}
        {axes.map((_, i) => {
          const p = pointAt(i, 1)
          return (
            <line
              key={i}
              x1={cx}
              y1={cy}
              x2={p.x}
              y2={p.y}
              stroke={IV.border}
              strokeWidth={1}
              opacity={0.4}
            />
          )
        })}
        {/* Score polygon — semi-transparent fill + bold stroke */}
        <polygon
          points={scorePts}
          fill={color}
          fillOpacity={0.14}
          stroke={color}
          strokeWidth={2}
          strokeLinejoin="round"
          style={{ filter: `drop-shadow(0 0 8px ${color}40)` }}
        />
        {/* Score dots */}
        {axes.map((a, i) => {
          const ratio = Math.max(0, Math.min(1, a.score / max))
          const p = pointAt(i, ratio)
          return (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={3.5}
              fill={color}
              stroke={IV.card}
              strokeWidth={1.5}
            />
          )
        })}
      </svg>
      {/* Axis labels positioned around the outside */}
      {axes.map((a, i) => {
        const p = pointAt(i, 1.18)
        const isTop    = i === 0
        const isBottom = Math.abs(p.y - cy) < 8 && p.y > cy
        const isLeft   = p.x < cx - 8
        const isRight  = p.x > cx + 8
        return (
          <div
            key={i}
            style={{
              position:      "absolute",
              left:          p.x,
              top:           p.y,
              transform:     `translate(${isLeft ? "-100%" : isRight ? "0" : "-50%"}, ${isTop ? "-100%" : isBottom ? "0" : "-50%"})`,
              padding:       "2px 6px",
              borderRadius:  6,
              fontSize:      10,
              fontWeight:    700,
              color:         IV.text,
              textAlign:     "center",
              whiteSpace:    "nowrap",
              lineHeight:    1.2,
            }}
          >
            <div style={{ color: IV.muted, fontSize: 9, letterSpacing: "0.04em", textTransform: "uppercase" }}>
              {a.label}
            </div>
            <div style={{ color: IV.text, fontSize: 13, fontWeight: 800, fontVariantNumeric: "tabular-nums", marginTop: 1 }}>
              {a.score}
              <span style={{ color: IV.muted, fontSize: 9, fontWeight: 600 }}>/{max}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Horizontal bar row — one labeled bar per item, sorted desc. Use for
 * "scores across categories" displays where a radar would feel too dense.
 * Example: PMF sub-dimensions, distribution-channel ranking.
 */
export function HorizontalBars({
  items,
  max = 100,
  color = ACCENT,
  showValue = true,
  sort = "desc",
}: {
  items: Array<{ label: string; value: number; sublabel?: string }>
  max?: number
  color?: string
  showValue?: boolean
  sort?: "desc" | "asc" | "none"
}) {
  const sorted = sort === "none"
    ? items
    : [...items].sort((a, b) => (sort === "desc" ? b.value - a.value : a.value - b.value))

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {sorted.map((it, idx) => {
        const pct = Math.max(0, Math.min(100, (it.value / max) * 100))
        return (
          <div key={idx} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div
              style={{
                display:        "flex",
                alignItems:     "baseline",
                justifyContent: "space-between",
                gap:            10,
              }}
            >
              <span style={{ fontSize: 12.5, fontWeight: 600, color: IV.text }}>{it.label}</span>
              {showValue && (
                <span
                  style={{
                    fontSize:           12,
                    fontWeight:         700,
                    color:              IV.text,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {it.value}
                  <span style={{ color: IV.muted, marginLeft: 2 }}>/{max}</span>
                </span>
              )}
            </div>
            <div
              style={{
                height:       6,
                background:   IV.bg,
                border:       `1px solid ${IV.border}`,
                borderRadius: 99,
                overflow:     "hidden",
              }}
            >
              <div
                style={{
                  height:     "100%",
                  width:      `${pct}%`,
                  background: color,
                  transition: "width 0.4s ease",
                }}
              />
            </div>
            {it.sublabel && (
              <div style={{ fontSize: 11, color: IV.muted, marginTop: 2, lineHeight: 1.5 }}>
                {it.sublabel}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Matrix grid — for likelihood × impact / cost × value / etc. 2D risk
 * matrices. Renders an N×N grid with items plotted into cells.
 */
export function MatrixGrid({
  xAxis,
  yAxis,
  items,
  size = 320,
}: {
  xAxis: { label: string; ticks: string[] }
  yAxis: { label: string; ticks: string[] }
  items: Array<{ x: number; y: number; label: string; severity?: "low" | "medium" | "high" | "extreme" | "critical" }>
  size?: number
}) {
  const cols = xAxis.ticks.length
  const rows = yAxis.ticks.length
  const cellSize = (size - 48) / Math.max(cols, rows)

  // Severity → color mapping using muted palette
  const sevColor = (s?: string) => {
    if (s === "extreme" || s === "critical" || s === "high") return IV.error
    if (s === "medium") return IV.warning
    return IV.muted
  }

  return (
    <div style={{ display: "flex", gap: 8 }}>
      {/* Y-axis label + ticks */}
      <div style={{ display: "flex", flexDirection: "column", paddingTop: 8 }}>
        <div
          style={{
            transform:      "rotate(-90deg)",
            transformOrigin:"center",
            fontSize:       9,
            fontWeight:     700,
            color:          IV.muted,
            textTransform:  "uppercase",
            letterSpacing:  "0.08em",
            whiteSpace:     "nowrap",
            marginTop:      (rows * cellSize) / 2 - 8,
          }}
        >
          {yAxis.label}
        </div>
      </div>
      <div>
        {/* Grid + plotted items */}
        <div
          style={{
            position:            "relative",
            display:             "grid",
            gridTemplateColumns: `repeat(${cols}, ${cellSize}px)`,
            gridTemplateRows:    `repeat(${rows}, ${cellSize}px)`,
            border:              `1px solid ${IV.border}`,
            background:          IV.card,
            borderRadius:        8,
            overflow:            "visible",
          }}
        >
          {Array.from({ length: rows * cols }).map((_, idx) => (
            <div
              key={idx}
              style={{
                border:    `1px solid ${IV.border}`,
                background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.01)",
              }}
            />
          ))}
          {/* Plotted items as dots */}
          {items.map((it, idx) => {
            // Y is inverted in matrix display (top = high impact)
            const left = it.x * cellSize + cellSize / 2
            const top  = (rows - 1 - it.y) * cellSize + cellSize / 2
            return (
              <div
                key={idx}
                title={it.label}
                style={{
                  position:     "absolute",
                  left,
                  top,
                  transform:    "translate(-50%, -50%)",
                  width:        Math.max(12, cellSize * 0.35),
                  height:       Math.max(12, cellSize * 0.35),
                  borderRadius: "50%",
                  background:   sevColor(it.severity),
                  border:       `2px solid ${IV.card}`,
                  boxShadow:    `0 0 0 1px ${sevColor(it.severity)}66, 0 0 12px ${sevColor(it.severity)}33`,
                  display:      "flex",
                  alignItems:   "center",
                  justifyContent:"center",
                  fontSize:     10,
                  fontWeight:   800,
                  color:        IV.card,
                  cursor:       "default",
                }}
              >
                {idx + 1}
              </div>
            )
          })}
        </div>
        {/* X-axis ticks */}
        <div
          style={{
            display:             "grid",
            gridTemplateColumns: `repeat(${cols}, ${cellSize}px)`,
            marginTop:           4,
          }}
        >
          {xAxis.ticks.map((t, i) => (
            <div
              key={i}
              style={{
                fontSize:      9,
                fontWeight:    700,
                color:         IV.muted,
                textAlign:     "center",
                textTransform: "uppercase",
                letterSpacing: "0.06em",
              }}
            >
              {t}
            </div>
          ))}
        </div>
        <div
          style={{
            fontSize:      9,
            fontWeight:    700,
            color:         IV.muted,
            textAlign:     "center",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            marginTop:     6,
          }}
        >
          {xAxis.label}
        </div>
      </div>
    </div>
  )
}

/**
 * Stacked funnel — for TAM/SAM/SOM. Three (or N) layers stacked with width
 * proportional to size. Each layer labeled with its size + label.
 */
export function FunnelChart({
  layers,
  formatValue = (v) => v.toLocaleString(),
}: {
  layers: Array<{ label: string; value: number; sublabel?: string }>
  formatValue?: (v: number) => string
}) {
  const max = Math.max(...layers.map((l) => l.value))
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      {layers.map((l, idx) => {
        const widthPct = Math.max(20, (l.value / max) * 100)
        return (
          <div
            key={idx}
            style={{
              width:        `${widthPct}%`,
              padding:      "10px 14px",
              background:   "rgba(255,122,0,0.06)",
              border:       `1px solid rgba(255,122,0,${0.45 - idx * 0.1})`,
              borderRadius: 8,
              textAlign:    "center",
              transition:   "all 0.3s ease",
            }}
          >
            <div
              style={{
                fontSize:           9,
                fontWeight:         700,
                color:              IV.muted,
                textTransform:      "uppercase",
                letterSpacing:      "0.08em",
              }}
            >
              {l.label}
            </div>
            <div
              style={{
                fontSize:           20,
                fontWeight:         800,
                color:              IV.text,
                letterSpacing:      "-0.02em",
                fontVariantNumeric: "tabular-nums",
                marginTop:          2,
              }}
            >
              {formatValue(l.value)}
            </div>
            {l.sublabel && (
              <div style={{ fontSize: 10.5, color: IV.muted, marginTop: 2 }}>
                {l.sublabel}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
