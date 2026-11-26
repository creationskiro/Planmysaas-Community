import type { ReactNode } from "react"

/**
 * Renders inline markdown — handles **bold** only.
 * AI section content often contains **word** markers; without this they
 * show as literal asterisks in the UI.
 */
export function renderMd(text: string): ReactNode {
  if (!text) return null
  const parts = text.split(/(\*\*[^*]+\*\*)/)
  return parts.map((part, i) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={i} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>
      : part
  )
}
