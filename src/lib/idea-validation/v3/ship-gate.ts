/**
 * The ship gate's emptiness check — shared by the app's own section runner
 * (run-section.ts) and the own-AI step runner (byo/steps.ts), so a section the
 * founder's AI wrote is held to the same bar as one ours wrote.
 */

/** Reject when this share of a section's fields came back empty. */
export const MAX_EMPTY_RATIO = Number(process.env.IDEA_SECTION_MAX_EMPTY ?? 0.5)

/** How much of a section's content is blank. `tolerantParse` fills fields the
 *  model skipped with "" / [] / {} so the schema still passes, which makes an
 *  abandoned draft look structurally valid — this counts what it filled. */
export function emptyFieldRatio(content: unknown): { empty: number; total: number } {
  if (!content || typeof content !== "object" || Array.isArray(content)) return { empty: 0, total: 0 }
  let empty = 0
  let total = 0
  for (const [key, value] of Object.entries(content as Record<string, unknown>)) {
    if (key === "_v3_meta") continue
    total++
    const isBlank =
      value === "" || value === null || value === undefined ||
      (Array.isArray(value) && value.length === 0) ||
      (typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length === 0)
    if (isBlank) empty++
  }
  return { empty, total }
}
