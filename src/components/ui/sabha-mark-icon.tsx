/**
 * <SabhaMarkIcon /> — drop-in replacement for a Lucide icon component.
 *
 * Flat full-glyph स — no background, uses currentColor so it inherits
 * the sidebar's text/hover/active state colors. Matches Lucide stroke
 * aesthetic next to it.
 *
 * The full स-in-gradient-box mark (SabhaMark component) remains the
 * brand logo for the dashboard hero where the brand needs to assert.
 * Sidebar gets the simple flat glyph.
 */
import type { CSSProperties } from "react"

interface SabhaMarkIconProps {
  style?: CSSProperties
  className?: string
}

export function SabhaMarkIcon({ style, className }: SabhaMarkIconProps) {
  // Resolve size from passed style (Lucide pattern: parent passes width/height).
  const w =
    typeof style?.width === "number" ? style.width : style?.width ? parseFloat(String(style.width)) : 16
  const h =
    typeof style?.height === "number"
      ? style.height
      : style?.height
        ? parseFloat(String(style.height))
        : w

  // Glyph fills ~110% of the box for visual weight similar to a Lucide icon
  // at 16×16 (Lucide strokes feel ~14px optical inside a 16px frame).
  const glyphSize = Math.round(Math.min(w, h) * 1.1)

  return (
    <span
      aria-hidden
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        width: w,
        height: h,
        color: "currentColor",
        fontSize: glyphSize,
        fontWeight: 600,
        lineHeight: 1,
        // Devanagari descenders sit slightly below baseline; nudge up a hair
        // for optical centering inside the icon box.
        paddingTop: 1,
        ...style,
      }}
    >
      स
    </span>
  )
}
