/**
 * Tolerant JSON extraction for AI section outputs
 * ───────────────────────────────────────────────────────────────────────────
 * Haiku (and even Sonnet on rare occasions) sometimes returns:
 *   • Prose preface: "Now I have analyzed the idea... here's the JSON: { ... }"
 *   • Markdown fences: ```json\n{ ... }\n```
 *   • Trailing commentary: "{ ... } That's my analysis."
 *   • Extra text after the JSON object (parse fails at position N)
 *
 * The previous "strip fences then JSON.parse" approach was too narrow.
 * This extractor walks the text to find a balanced top-level {..} or [..]
 * block and parses just that — ignoring whatever the model added before/after.
 *
 * If extraction fails, throws a clean error the caller can catch and either
 * retry via the AI router's safeParseJSON repair pass OR fail the section.
 */

/**
 * Strips markdown code fences. Idempotent — safe on text without fences.
 */
function stripFences(s: string): string {
  return s
    .replace(/^```(?:json|javascript|typescript|text)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim()
}

/**
 * Find the first balanced JSON object or array in `text` and return its
 * substring. Walks one character at a time tracking string state, escape
 * state, and brace depth. Returns null if no balanced block is found.
 */
function extractFirstJsonBlock(text: string): string | null {
  // Find first { or [
  let start = -1
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === "{" || c === "[") {
      start = i
      break
    }
  }
  if (start === -1) return null

  const opener = text[start]
  const closer = opener === "{" ? "}" : "]"
  let depth = 0
  let inString = false
  let escaped = false

  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (escaped) {
      escaped = false
      continue
    }
    if (c === "\\") {
      escaped = true
      continue
    }
    if (c === '"' && !escaped) {
      inString = !inString
      continue
    }
    if (inString) continue
    if (c === opener) depth++
    else if (c === closer) {
      depth--
      if (depth === 0) {
        return text.slice(start, i + 1)
      }
    }
  }
  return null
}

/**
 * Parse a section's raw text response into a JSON object/array. Returns
 * the parsed value. Throws with a descriptive message if no parseable JSON
 * is found — caller can then run the AI router's safeParseJSON repair.
 *
 * Use this instead of bare `JSON.parse(stripFences(text))` in section
 * `parse()` callbacks. Forgiving of model variation; strict when text is
 * actually broken.
 */
export function parseAiJson<T = unknown>(text: string): T {
  const cleaned = stripFences(text)

  // Fast path — if cleaned text is already valid JSON, parse it.
  try {
    return JSON.parse(cleaned) as T
  } catch {
    /* fall through */
  }

  // Slow path — find the first balanced JSON block (handles prose around).
  const block = extractFirstJsonBlock(cleaned)
  if (!block) {
    throw new Error(
      `parseAiJson: no JSON object/array found in text. Preview: ${cleaned.slice(0, 200)}`,
    )
  }

  try {
    return JSON.parse(block) as T
  } catch (e) {
    throw new Error(
      `parseAiJson: extracted block failed to parse: ${(e as Error).message}. Block preview: ${block.slice(0, 200)}`,
    )
  }
}
