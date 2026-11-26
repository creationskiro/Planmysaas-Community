"use client"

// ────────────────────────────────────────────────────────────────────────────
// Button primitives — the product's one button standard.
//
// Every action renders the "Generate All" outline pill: transparent fill, 1px
// brand border, brand text, soft tint + 1px lift on hover. The look lives in
// global CSS (`.btn-std` and its modifiers in src/app/globals.css), so a raw
// element can opt in with className="btn-std" and these components are thin
// wrappers over it — one definition, not one per file.
//
// Wiring: pass `href` for anything that navigates. It renders a Next <Link>
// (prefetch, middle-click, open-in-new-tab all work) instead of a button that
// calls router.push. Pass `type="submit"` inside forms.
//
// History: 2026-04-30 moved every primitive to the outline language; on
// 2026-10-01 the look moved to global CSS and `npm run check:frontend` began
// failing any solid-filled button, after the owner kept finding filled
// buttons page by page.
// ────────────────────────────────────────────────────────────────────────────

import Link from "next/link"
import { Loader2 } from "lucide-react"

type Variant = "primary" | "secondary" | "ghost" | "danger"

interface Props {
  onClick?: () => void
  /** Navigates — renders a <Link> instead of a <button>. */
  href?: string
  /** Open `href` in a new tab (external links, downloads). */
  newTab?: boolean
  type?: "button" | "submit" | "reset"
  disabled?: boolean
  loading?: boolean
  loadingText?: string
  children: React.ReactNode
  /** Override the brand colour for text + border. Rare — e.g. a paywall in red. */
  color?: string
  size?: "sm" | "md"
  fullWidth?: boolean
  className?: string
  title?: string
  "aria-label"?: string
}

const VARIANT_CLASS: Record<Variant, string> = {
  primary:   "",
  secondary: " btn-secondary",
  ghost:     " btn-ghost",
  danger:    " btn-danger",
}

function StdButton({
  variant, onClick, href, newTab, type = "button", disabled, loading, loadingText = "Working…",
  children, color, size = "sm", fullWidth, className, title, ...rest
}: Props & { variant: Variant }) {
  const cls =
    "btn-std" + VARIANT_CLASS[variant] +
    (size === "md" ? " btn-md" : "") +
    (fullWidth ? " btn-block" : "") +
    (className ? ` ${className}` : "")
  const style = color ? { color, borderColor: `${color}55` } : undefined
  const inactive = disabled || loading
  const content = loading ? (
    <>
      <Loader2 style={{ width: 13, height: 13, animation: "btn-std-spin 0.9s linear infinite" }} />
      {loadingText}
    </>
  ) : children

  if (href) {
    return (
      <Link
        href={href}
        className={cls}
        style={style}
        title={title}
        aria-label={rest["aria-label"]}
        aria-disabled={inactive || undefined}
        tabIndex={inactive ? -1 : undefined}
        onClick={inactive ? (e) => e.preventDefault() : onClick}
        {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {content}
      </Link>
    )
  }
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={inactive}
      aria-busy={loading || undefined}
      className={cls}
      style={style}
      title={title}
      aria-label={rest["aria-label"]}
    >
      {content}
    </button>
  )
}

/** The default action — brand outline pill ("Generate All"). */
export function PrimaryButton(props: Props) {
  return <StdButton variant="primary" {...props} />
}

/** Neutral outline; reveals brand on hover. Back / View / Edit / Filter. */
export function SecondaryButton(props: Props) {
  return <StdButton variant="secondary" {...props} />
}

/** Borderless, for Cancel and other quiet actions. */
export function GhostButton(props: Props) {
  return <StdButton variant="ghost" {...props} />
}

/** Red outline — Delete / Remove / Opt out. */
export function DangerButton(props: Props) {
  return <StdButton variant="danger" loadingText="Deleting…" {...props} />
}
