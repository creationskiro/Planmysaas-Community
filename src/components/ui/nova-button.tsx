"use client"

// ────────────────────────────────────────────────────────────────────────────
// <NovaButton> — premium primitive for dashboard CTAs.
//
// Visual language matches the Nova chat quick-action chips
// (`src/components/layout/ai-command-panel.tsx`):
//   - Pill shape (border-radius 999)
//   - Brand-orange tint, transparent or gradient fill
//   - Single leading icon (NEVER two — enforced by the API: only `icon` prop)
//   - Subtle lift + shadow on hover, reset on active
//   - Loading state swaps the icon for a spinner — keeping the layout stable
//
// Three variants:
//   - "outline"  — transparent bg, 1px brand border, brand text. Default for
//                  secondary actions (Run research, Generate architecture, …).
//   - "solid"    — gradient brand fill, white text. Primary CTAs only
//                  (New Project, Run full pipeline).
//   - "ghost"    — no border, brand text reveals on hover. Tertiary actions.
//
// Three sizes:
//   - "sm" 28px / 11px / 12px-x      (chip — matches the Nova reference exactly)
//   - "md" 36px / 13px / 16px-x      (default for dashboard rows)
//   - "lg" 44px / 14.5px / 22px-x    (hero CTAs — empty states, modals)
//
// Polymorphism:
//   Pass `href` to render as a Next.js <Link> for client-side nav. Otherwise
//   renders a <button>. `onClick` works on both.
//
// Anti-pattern guard:
//   The component intentionally does NOT accept a `trailingIcon` prop. If
//   you find yourself wanting one, the answer is almost always "the leading
//   icon already says what it needs to". Decorative icons (Sparkles next
//   to Zap) make the button feel cluttered — premium design picks one icon
//   that carries weight.
// ────────────────────────────────────────────────────────────────────────────

import React from "react"
import Link from "next/link"
import { Loader2, type LucideIcon } from "lucide-react"

// ── Variant + size tokens ──────────────────────────────────────────────────

type Variant = "outline" | "solid" | "ghost"
type Size    = "sm" | "md" | "lg"

interface SizeTokens {
  height:     number
  fontSize:   number
  paddingX:   number
  iconSize:   number
  gap:        number
}

const SIZE: Record<Size, SizeTokens> = {
  sm: { height: 28, fontSize: 11,   paddingX: 12, iconSize: 11, gap: 6 },
  md: { height: 36, fontSize: 13,   paddingX: 16, iconSize: 14, gap: 7 },
  lg: { height: 44, fontSize: 14.5, paddingX: 22, iconSize: 16, gap: 8 },
}

interface VariantTokens {
  background:    string
  backgroundHov: string
  backgroundAct: string
  border:        string
  borderHov:     string
  color:         string
  shadowHov:     string
}

// Brand-orange palette mirrors the Nova chip colours so this primitive feels
// like one extension of the same design system, not a different button.
const BRAND_HEX = "#FF7A00"
const VARIANT: Record<Variant, VariantTokens> = {
  outline: {
    background:    "transparent",
    backgroundHov: "rgba(255,122,0,0.12)",
    backgroundAct: "rgba(255,122,0,0.20)",
    border:        "1px solid rgba(255,122,0,0.32)",
    borderHov:     "1px solid rgba(255,122,0,0.55)",
    color:         BRAND_HEX,
    shadowHov:     "none",
  },
  solid: {
    background:    "transparent",
    backgroundHov: "rgba(255,122,0,0.12)",
    backgroundAct: "rgba(255,122,0,0.20)",
    border:        "1px solid rgba(255,122,0,0.32)",
    borderHov:     "1px solid rgba(255,122,0,0.55)",
    color:         BRAND_HEX,
    shadowHov:     "none",
  },
  ghost: {
    background:    "transparent",
    backgroundHov: "rgba(255,122,0,0.08)",
    backgroundAct: "rgba(255,122,0,0.14)",
    border:        "1px solid transparent",
    borderHov:     "1px solid transparent",
    color:         "var(--muted-fg, #71717a)",
    shadowHov:     "none",
  },
}

// ── Props ──────────────────────────────────────────────────────────────────

type CommonProps = {
  /** Single leading icon. NEVER pair this with another icon — pick the one
   *  that carries the most semantic weight. */
  icon?:     LucideIcon
  /** Replaces the icon with a spinner; the underlying control is also disabled. */
  loading?:  boolean
  /** Override the tooltip-style button text shown while loading. */
  loadingLabel?: string
  variant?:  Variant
  size?:     Size
  /** Stretch to fill the parent flex/grid track. */
  block?:    boolean
  /** Pass-through className so callers can compose minor overrides without
   *  reaching into inline style. */
  className?: string
  /** Inline-style escape hatch — kept for one-off tweaks (margin, alignSelf,
   *  positioning). Avoid using it for visual properties already covered by
   *  variant/size — that's how design drift starts. */
  style?:    React.CSSProperties
  children:  React.ReactNode
}

type ButtonAsButton = CommonProps & {
  href?: never
  onClick?: React.MouseEventHandler<HTMLButtonElement>
  disabled?: boolean
  type?: "button" | "submit" | "reset"
  /** Forwarded HTML attributes. Kept narrow to avoid prop pollution; pass
   *  what you need on a per-call basis. */
  ariaLabel?: string
  title?: string
}

type ButtonAsLink = CommonProps & {
  href:    string
  onClick?: React.MouseEventHandler<HTMLAnchorElement>
  /** When set, the link opens in a new tab + carries the safe rel. */
  external?: boolean
  /** Disabled-link UX renders as a button-shaped span (Link can't be disabled). */
  disabled?: boolean
  ariaLabel?: string
  title?: string
}

type Props = ButtonAsButton | ButtonAsLink

// ── Component ──────────────────────────────────────────────────────────────

export function NovaButton(props: Props) {
  const {
    icon: Icon,
    loading = false,
    loadingLabel,
    variant = "outline",
    size = "md",
    block = false,
    className,
    style,
    children,
    disabled = false,
    ariaLabel,
    title,
  } = props

  const sz = SIZE[size]
  const v  = VARIANT[variant]
  const isDisabled = disabled || loading

  // Stable className — used to scope the hover/active CSS without leaking
  // into other components. Suffixed with size+variant so multiple buttons
  // on the same page can have independent styling without specificity wars.
  const scopedClass = `nova-btn nova-btn-${variant} nova-btn-${size}${className ? ` ${className}` : ""}`

  const baseStyle: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    gap: sz.gap,
    height: sz.height,
    paddingLeft:  sz.paddingX,
    paddingRight: sz.paddingX,
    borderRadius: 999,
    background:   v.background,
    border:       v.border,
    color:        v.color,
    fontSize:     sz.fontSize,
    fontWeight:   variant === "solid" ? 700 : 600,
    fontFamily:   "inherit",
    letterSpacing: "-0.005em",
    cursor:       isDisabled ? "not-allowed" : "pointer",
    opacity:      isDisabled ? 0.55 : 1,
    textDecoration: "none",
    whiteSpace:   "nowrap",
    transition:   "background 0.18s ease, border-color 0.18s ease, transform 0.12s ease, box-shadow 0.18s ease, color 0.18s ease",
    width:        block ? "100%" : undefined,
    boxSizing:    "border-box",
    userSelect:   "none",
    ...style,
  }

  const inner = (
    <>
      {loading ? (
        <Loader2
          aria-hidden="true"
          style={{
            width: sz.iconSize, height: sz.iconSize,
            flexShrink: 0,
            animation: "nova-btn-spin 0.9s linear infinite",
          }}
        />
      ) : Icon ? (
        <Icon
          aria-hidden="true"
          style={{ width: sz.iconSize, height: sz.iconSize, flexShrink: 0 }}
        />
      ) : null}
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
        {loading && loadingLabel ? loadingLabel : children}
      </span>
    </>
  )

  // CSS injected once per button mount — scoped via the variant+size
  // suffix so switching variants doesn't leak hover state across siblings.
  // Inline <style> (vs a global stylesheet) keeps this primitive
  // self-contained: drop the file in, no app-level setup needed.
  const css = (
    <style>{`
      @keyframes nova-btn-spin { from { transform: rotate(0); } to { transform: rotate(360deg); } }
      .nova-btn-${variant}-${size}-hover:hover:not([data-disabled="true"]) {
        background: ${v.backgroundHov} !important;
        border:     ${v.borderHov}     !important;
        color:      ${variant === "ghost" ? BRAND_HEX : v.color} !important;
        transform:  translateY(-1px);
        box-shadow: none;
      }
      .nova-btn-${variant}-${size}-hover:active:not([data-disabled="true"]) {
        background: ${v.backgroundAct} !important;
        transform:  translateY(0);
        box-shadow: none;
      }
      .nova-btn-${variant}-${size}-hover:focus-visible {
        outline: 2px solid rgba(255,122,0,0.55);
        outline-offset: 2px;
      }
    `}</style>
  )

  // ── Link branch ─────────────────────────────────────────────────────────
  if ("href" in props && props.href !== undefined) {
    // Disabled links render as a span — Next's <Link> doesn't honour aria-disabled
    // for click-prevention and we don't want broken navigation.
    if (isDisabled) {
      return (
        <>
          {css}
          <span
            role="link"
            aria-disabled="true"
            data-disabled="true"
            className={scopedClass}
            style={baseStyle}
            title={title ?? ariaLabel}
          >
            {inner}
          </span>
        </>
      )
    }
    return (
      <>
        {css}
        <Link
          href={props.href}
          onClick={props.onClick as any}
          target={props.external ? "_blank" : undefined}
          rel={props.external ? "noopener noreferrer" : undefined}
          aria-label={ariaLabel}
          title={title}
          className={`${scopedClass} nova-btn-${variant}-${size}-hover`}
          style={baseStyle}
        >
          {inner}
        </Link>
      </>
    )
  }

  // ── Button branch ──────────────────────────────────────────────────────
  const btnProps = props as ButtonAsButton
  return (
    <>
      {css}
      <button
        type={btnProps.type ?? "button"}
        onClick={btnProps.onClick}
        disabled={isDisabled}
        data-disabled={isDisabled || undefined}
        aria-label={ariaLabel}
        aria-busy={loading || undefined}
        title={title}
        className={`${scopedClass} nova-btn-${variant}-${size}-hover`}
        style={baseStyle}
      >
        {inner}
      </button>
    </>
  )
}

// Re-export the LucideIcon type so consumers can typecheck the icon prop
// without a separate import.
export type { LucideIcon }
