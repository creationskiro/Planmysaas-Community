/**
 * Tolerant zod parsing — fills in safe defaults for missing fields the AI
 * forgot to emit, so a single dropped field doesn't fail the whole section.
 * ───────────────────────────────────────────────────────────────────────────
 * Phase A.2c (2026-05-18). Solves the recurring "Invalid input: expected
 * array, received undefined" failures that cascade through dependencies:
 * AI emits 95% of a structure correctly but skips one nested array → zod
 * fails the entire section → downstream deps block.
 *
 * Strategy:
 *   1. Try the schema's safeParse as normal.
 *   2. On failure, walk the zod issues. For every "invalid_type" issue with
 *      received === "undefined", inject a type-appropriate default at that
 *      path (`[]` for array, `""` for string, `0` for number, `{}` for object).
 *   3. Retry the parse. Up to 3 passes — handles deeply-nested cases where
 *      filling one default exposes a child that also needs filling.
 *   4. If still failing after 3 passes (or fails for a non-"missing" reason),
 *      throw the original error — that's a real bug (cap overflow, enum
 *      violation, type mismatch) that needs the prompt or schema fixed.
 *
 * Logging: every defaulted path is collected into `warnings` and returned
 * to the orchestrator, which writes them to IdeaSection.criticNotes so we
 * can see WHICH fields the AI keeps omitting across runs.
 */

import type { ZodType, ZodError, ZodIssue } from "zod"

const MAX_PATCH_PASSES = 3

export interface TolerantParseResult<T> {
  data:     T
  warnings: string[]
}

/**
 * Parse `raw` against `schema`, auto-defaulting missing fields. Returns
 * the parsed value + the list of paths that were filled. Throws if the
 * schema can't be satisfied within MAX_PATCH_PASSES (real validation error).
 */
export function tolerantParse<T>(schema: ZodType<T>, raw: unknown): TolerantParseResult<T> {
  let working = raw
  const warnings: string[] = []

  for (let pass = 0; pass <= MAX_PATCH_PASSES; pass++) {
    const result = schema.safeParse(working)
    if (result.success) return { data: result.data, warnings }

    if (pass === MAX_PATCH_PASSES) {
      // Final attempt failed — re-throw zod's error for the orchestrator.
      throw zodErrorToError(result.error)
    }

    const patched = applyDefaultsFromIssues(working, result.error, warnings)
    if (patched === working) {
      // No issue we know how to patch — give up + throw real error.
      throw zodErrorToError(result.error)
    }
    working = patched
  }
  // Unreachable
  throw new Error("tolerantParse: invariant violation — exhausted passes without resolution")
}

/**
 * Walk zod issues, return a NEW patched copy of `raw` with defaults
 * injected at each "received: undefined" path. Returns `raw` unchanged
 * if nothing was patched (caller treats that as a hard failure).
 */
function applyDefaultsFromIssues(raw: unknown, error: ZodError, warnings: string[]): unknown {
  // structuredClone preserves nested objects/arrays cleanly.
  let next = structuredClone(raw) as unknown
  let patchedAny = false

  for (const issue of error.issues) {
    // zod's path is PropertyKey[] (could include symbols); we only know how
    // to set string/number keys. Filter out symbols defensively.
    const path = issue.path.filter(
      (p): p is string | number => typeof p === "string" || typeof p === "number",
    )
    if (path.length !== issue.path.length) continue  // had a symbol — skip

    if (issue.code === "invalid_type") {
      // Case 1 — field is missing (undefined OR null). Default to a
      // type-appropriate empty value.
      // 2026-05-25: null-as-missing added. AI sometimes emits `"field": null`
      // for explicitly-no-data fields where the schema expects a value;
      // treating null like undefined keeps the section shipping.
      //
      // 2026-10-07: decided from the value itself. Zod 4 no longer puts
      // `received` on the issue, so the old `received === "undefined"` test
      // never matched and nothing was ever defaulted — a validation died on
      // "primaryPersona: expected string, received undefined" (prod 09-19),
      // and every section it fed was blocked.
      const current = readDeep(next, path)
      if (current !== undefined && current !== null) continue
      const expected = (issue as ZodIssue & { expected?: unknown }).expected
      const def = defaultFor(expected)
      if (def === SKIP) continue  // unknown type — skip
      next = setDeep(next, path, def)
      warnings.push(`auto-defaulted ${path.join(".") || "(root)"} → ${JSON.stringify(def)}`)
      patchedAny = true
    } else if (issue.code === "too_small") {
      // Case 2 — string shorter than .min(N). Pad with a placeholder so the
      // section still ships. The AI's short output is preserved + visible;
      // we just append "[short — verify]" to clear the min check. This
      // surfaces in the UI so the founder knows the section was thin.
      const cur = readDeep(next, path)
      if (typeof cur !== "string") continue
      const minimum = Number((issue as ZodIssue & { minimum?: unknown }).minimum)
      if (!Number.isFinite(minimum) || minimum <= cur.length) continue
      const padded = cur + (cur ? " " : "") + "[short — AI did not elaborate]"
      next = setDeep(next, path, padded.padEnd(minimum, " "))
      warnings.push(`padded short string at ${path.join(".") || "(root)"} (was ${cur.length} chars, needed ${minimum})`)
      patchedAny = true
    } else if (issue.code === "too_big") {
      // Case 3 — array longer than .max(N) OR string longer than .max(N).
      // 2026-05-25: added because schema-cap-too-tight was the SECOND most
      // common failure mode (after missing fields). Examples in this
      // codebase: customer-interview-plan.recruiting.screenerQuestions
      // max 5 vs AI returns 6-10; demand-signals.whereDemandShops max 5
      // vs AI returns 6-8. Auto-truncate so the section ships with the AI's
      // first N items — a real bug surface only if the truncation hides
      // critical info, which 5+ items rarely does (top items first wins).
      const cur = readDeep(next, path)
      const maximum = Number((issue as ZodIssue & { maximum?: unknown }).maximum)
      if (!Number.isFinite(maximum)) continue
      if (Array.isArray(cur)) {
        if (cur.length <= maximum) continue
        next = setDeep(next, path, cur.slice(0, maximum))
        warnings.push(`truncated array at ${path.join(".") || "(root)"} (was ${cur.length} items, max ${maximum})`)
        patchedAny = true
      } else if (typeof cur === "string") {
        if (cur.length <= maximum) continue
        const truncated = cur.slice(0, Math.max(0, maximum - 3)) + "..."
        next = setDeep(next, path, truncated)
        warnings.push(`truncated string at ${path.join(".") || "(root)"} (was ${cur.length} chars, max ${maximum})`)
        patchedAny = true
      } else if (typeof cur === "number") {
        if (cur <= maximum) continue
        next = setDeep(next, path, maximum)
        warnings.push(`clamped number at ${path.join(".") || "(root)"} (was ${cur}, max ${maximum})`)
        patchedAny = true
      }
    }
  }

  return patchedAny ? next : raw
}

const SKIP = Symbol("skip")

function defaultFor(expected: unknown): unknown {
  switch (expected) {
    case "array":   return []
    case "string":  return ""
    case "number":  return 0
    case "boolean": return false
    case "object":  return {}
    // For enums, bigint, date, etc. — skip. Those need real values.
    default:        return SKIP
  }
}

/**
 * Immutably set a nested value at `path` in `obj`. Path is zod's
 * (string | number)[] form. Returns a NEW object — original untouched.
 * Auto-creates intermediate objects/arrays based on the next key's type
 * (numeric → array, string → object).
 */
function setDeep(obj: unknown, path: readonly (string | number)[], value: unknown): unknown {
  if (path.length === 0) return value

  const [head, ...rest] = path
  const isNumeric = typeof head === "number"

  // Determine container. If `obj` isn't object/array, replace it.
  let container: Record<string, unknown> | unknown[]
  if (isNumeric) {
    container = Array.isArray(obj) ? [...obj] : []
  } else {
    container = (obj && typeof obj === "object" && !Array.isArray(obj))
      ? { ...(obj as Record<string, unknown>) }
      : {}
  }

  // Recurse into the head key.
  if (isNumeric) {
    const arr = container as unknown[]
    const idx = head
    while (arr.length <= idx) arr.push(undefined)
    arr[idx] = setDeep(arr[idx], rest, value)
  } else {
    const rec = container as Record<string, unknown>
    rec[head] = setDeep(rec[head], rest, value)
  }
  return container
}

/** Read a nested value at `path` from `obj`. Returns undefined if any
 *  intermediate node is missing/wrong type. */
function readDeep(obj: unknown, path: readonly (string | number)[]): unknown {
  let cur: unknown = obj
  for (const key of path) {
    if (cur === null || cur === undefined) return undefined
    if (typeof key === "number") {
      if (!Array.isArray(cur)) return undefined
      cur = cur[key]
    } else {
      if (typeof cur !== "object" || Array.isArray(cur)) return undefined
      cur = (cur as Record<string, unknown>)[key]
    }
  }
  return cur
}

/** Format a ZodError into the same shape section parse functions throw. */
function zodErrorToError(error: ZodError): Error {
  const summary = error.issues
    .slice(0, 3)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ")
  return new Error(`parse failed: ${summary}`)
}
