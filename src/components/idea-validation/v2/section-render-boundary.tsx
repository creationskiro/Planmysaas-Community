"use client"

import React from "react"
import { AlertTriangle, ChevronDown } from "lucide-react"

/**
 * Keeps one malformed section from taking down the whole report page.
 *
 * Every section view casts `content` from `unknown` to its own shape. That cast
 * is a promise about what the generator wrote, and generators sometimes omit an
 * optional array — at which point `c.something.length` threw and the user got a
 * server error instead of a page. Found on a completed section of a real idea:
 * distribution-channels had no `sequencing`, and the whole page 500'd.
 *
 * The individual view still gets fixed when that happens. This boundary is the
 * floor under all of them: the section that cannot render says so, the rest of
 * the page keeps working, and the raw content stays available so nothing the
 * user paid for is hidden.
 */
interface Props {
  children:     React.ReactNode
  sectionKey:   string
  sectionTitle: string
  content:      unknown
}

interface State { error: Error | null }

export class SectionRenderBoundary extends React.Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    // Surfaced in the browser console and the server log during dev; the
    // section key is what makes it actionable.
    console.error(`[section-render] ${this.props.sectionKey} failed to render`, error)
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/[0.06] p-5">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
          <div className="min-w-0 flex-1">
            <h3 className="text-[13.5px] font-bold text-foreground">
              This section could not be displayed
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
              The research for <span className="font-semibold text-foreground">{this.props.sectionTitle}</span> was
              generated and saved, but part of it is missing a field this view needs, so it cannot be laid out.
              Nothing has been lost. Re-running this section usually produces a complete result.
            </p>
            <p className="mt-2 text-[12px] text-muted-foreground">
              Reference: <span className="font-mono">{this.props.sectionKey}</span> — {this.state.error.message}
            </p>

            <details className="group mt-3">
              <summary className="flex w-fit cursor-pointer items-center gap-1 text-[12px] font-semibold text-muted-foreground hover:text-foreground">
                <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                Show the raw research
              </summary>
              <pre className="mt-2 max-h-80 overflow-auto rounded-md border border-border bg-card p-3 text-[11.5px] leading-relaxed">
                {safeStringify(this.props.content)}
              </pre>
            </details>
          </div>
        </div>
      </div>
    )
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? "No content stored."
  } catch {
    return "Content could not be displayed as text."
  }
}
