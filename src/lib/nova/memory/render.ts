/**
 * src/lib/nova/memory/render.ts — server-only
 * ─────────────────────────────────────────────────────────────────────────────
 * Prompt-injection formatter for retrieved memories.
 *
 * Goal: turn an array of MemoryHit rows into a compact, LLM-friendly
 * markdown block that the existing system-prompt builder can splice in
 * just like renderLessonBlock does for lessons.
 *
 * Design choices:
 *   - Group by kind so the model can weigh "validated examples" higher
 *     than "user notes" without us hard-coding priorities.
 *   - Cap each hit at 280 chars for prompt budget — Cursor's "small
 *     focused brief" insight; long quotes don't help.
 *   - Tag every hit with its similarity (rounded) so the model can
 *     reason about confidence ("0.81 similar pattern" vs "0.42 weak hit").
 *   - Show source label in metadata.source if present (e.g. "patterns:
 *     agentic-saas") for traceability without leaking raw IDs.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { MemoryHit } from "./search"

const MAX_HIT_CHARS = 280

const KIND_LABEL: Record<string, string> = {
  pattern:       "Validated pattern",
  exemplar:      "Real example (validated 80+ blueprint)",
  anti_pattern:  "Failure cause (avoid this trap)",
  case_success:  "Success case study",
  fact:          "Known fact",
  preference:    "User preference",
  decision:      "Past decision",
  founder_note:  "Founder note",
  summary:       "Past session summary",
  lesson:        "Lesson learned",
}

// Order patterns + exemplars first because they're the highest-signal
// for generation tasks. Lessons + summaries last as supplementary nudges.
const KIND_PRIORITY: string[] = [
  "pattern",
  "exemplar",
  "case_success",
  "anti_pattern",
  "decision",
  "preference",
  "fact",
  "founder_note",
  "lesson",
  "summary",
]

export function renderMemoryBlock(hits: MemoryHit[], opts?: {
  /** Optional header — defaults to a generic frame. */
  heading?: string
  /** Cap on total hits rendered. Default 8 — most callers pass 5-10. */
  maxHits?: number
}): string {
  if (hits.length === 0) return ""

  const max = Math.min(hits.length, opts?.maxHits ?? 8)
  const heading = opts?.heading ?? "RELEVANT CONTEXT (validated examples + prior knowledge from our corpus):"

  // Group → sort within group by similarity DESC.
  const byKind = new Map<string, MemoryHit[]>()
  for (const h of hits) {
    const arr = byKind.get(h.kind) ?? []
    arr.push(h)
    byKind.set(h.kind, arr)
  }
  for (const arr of byKind.values()) {
    arr.sort((a, b) => b.similarity - a.similarity)
  }

  const lines: string[] = ["", heading]
  let rendered = 0
  for (const kind of KIND_PRIORITY) {
    const arr = byKind.get(kind)
    if (!arr || arr.length === 0) continue
    const label = KIND_LABEL[kind] ?? kind
    for (const hit of arr) {
      if (rendered >= max) break
      const sim = `${hit.similarity.toFixed(2)}`
      const source =
        typeof hit.metadata?.source === "string"
          ? ` [${hit.metadata.source}]`
          : ""
      const content = truncate(hit.content)
      lines.push(`- (${sim}) [${label}]${source} ${content}`)
      rendered++
    }
    if (rendered >= max) break
  }

  // Fallback: any kind we didn't list explicitly.
  if (rendered < max) {
    for (const [kind, arr] of byKind) {
      if (KIND_PRIORITY.includes(kind)) continue
      for (const hit of arr) {
        if (rendered >= max) break
        lines.push(`- (${hit.similarity.toFixed(2)}) [${kind}] ${truncate(hit.content)}`)
        rendered++
      }
      if (rendered >= max) break
    }
  }

  return lines.join("\n") + "\n"
}

function truncate(text: string): string {
  if (text.length <= MAX_HIT_CHARS) return text
  return text.slice(0, MAX_HIT_CHARS).trimEnd() + "…"
}

// ── Recent-context renderer ────────────────────────────────────────────────
//
// Different shape from semantic hits: rows here come from a recency-sorted
// findMany (no similarity score, no source provenance — just kind + content).
// This is the "user said this recently in past sessions" signal — orthogonal
// to the corpus-retrieval signal that renderMemoryBlock formats.
//
// Used by the Atlas Dock chat-panel system prompt where we want both:
//   1. "Here are the founder's recent decisions / preferences / notes"
//      (this renderer)
//   2. "Here are validated patterns/exemplars relevant to this project"
//      (renderMemoryBlock above)

export interface RecentMemoryRow {
  kind:    string
  content: string
}

export function renderRecentMemoryBlock(rows: RecentMemoryRow[]): string {
  if (rows.length === 0) return ""
  const lines = [
    "",
    "DURABLE MEMORY (notes from past sessions — respect these unless contradicted):",
  ]
  for (const r of rows) {
    const label = KIND_LABEL[r.kind] ?? r.kind
    lines.push(`- [${label}] ${truncate(r.content)}`)
  }
  return lines.join("\n") + "\n"
}
