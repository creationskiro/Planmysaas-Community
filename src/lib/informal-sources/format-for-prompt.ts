// Renders the project's informalSources array into a prompt-friendly
// block that AI generators inject into their context. Mirrors the
// pattern of upgrade-mode's formatExistingAppForPrompt — same shape,
// same load-bearing directive line that turns a recipe-style greenfield
// prompt into one that respects what the user already has.

import { INFORMAL_SOURCE_META, type InformalSource } from "./types"

export function formatInformalSourcesForPrompt(
  sources: InformalSource[] | null | undefined,
): string {
  if (!sources || sources.length === 0) return ""

  const lines: string[] = [
    ``,
    `── PRIOR INFORMAL WORK (provided by founder) ────────────────`,
  ]

  for (const s of sources) {
    const meta = INFORMAL_SOURCE_META[s.kind]
    if (!meta) continue
    const head = `${meta.label}:`
    if (s.url) {
      lines.push(`${head} ${s.url}${s.note ? ` — ${s.note}` : ""}`)
    } else if (s.content) {
      // Cap inline content at ~600 chars per source so the prompt
      // doesn't bloat. AI gets the gist; full content stays in DB.
      const trimmed = s.content.length > 600
        ? `${s.content.slice(0, 600)}…  (truncated, ${s.content.length} chars total)`
        : s.content
      lines.push(`${head}`)
      lines.push(trimmed.split("\n").map(l => `  ${l}`).join("\n"))
      if (s.note) lines.push(`  Note: ${s.note}`)
    }
  }

  lines.push(``,
    `INFORMAL-SOURCE DIRECTIVE:`,
    `The founder has done prior work in the tools above. For every output:`,
    `  · ${INFORMAL_SOURCE_META.figma.promptVerb} any Figma file listed`,
    `  · ${INFORMAL_SOURCE_META.sheets.promptVerb} any Sheets/Airtable schema listed`,
    `  · ${INFORMAL_SOURCE_META.n8n.promptVerb} any n8n / Zapier export listed`,
    `  · Reference Notion docs by URL when proposing planning artifacts`,
    `  · Treat customer-interview quotes as primary evidence (more weight than`,
    `    hypotheticals) when scoring problem severity`,
    `  · Never propose features the founder has already explicitly said in their`,
    `    Loom / social post they DON'T want — go look at the framing first`,
  )

  return lines.join("\n")
}
