/**
 * Founder-notes injection — analogous to Claude Code's CLAUDE.md.
 *
 * Every Nova AI route prepends this block to its system prompt so that
 * per-project preferences ("I build for Indian SMBs, never suggest Python,
 * prefer Svelte, keep it minimal") stay in every call without requiring
 * the user to re-type them.
 *
 * Reads from Project.founderNotes (long text). Returns empty string when
 * notes are blank — caller can safely `systemPrompt + founderContextBlock(...)`
 * without conditional gymnastics.
 */

import { db } from "@/lib/db"

const MAX_NOTES_CHARS = 4000 // trims runaway notes so they can't dominate
                              // the prompt budget on long-form entries

export async function founderContextBlock(projectId: string): Promise<string> {
  const p = await db.project.findUnique({
    where:  { id: projectId },
    select: { founderNotes: true },
  }).catch(() => null)
  const raw = p?.founderNotes?.trim()
  if (!raw) return ""
  const notes = raw.length > MAX_NOTES_CHARS ? raw.slice(0, MAX_NOTES_CHARS) + "…" : raw
  return `FOUNDER NOTES (always respect these — these are durable preferences the founder has set for this project; weight them over generic research norms):\n${notes}\n\n`
}
